#!/usr/bin/env python3
"""Regression tests for AIME 3.2.1: Flatpak install-scope fix and auto-restart after update."""
import os
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'desktop'))
import updatecheck as uc  # noqa: E402

APP = uc.APP_ID


class R:
    def __init__(self, code=0, out='', err=''):
        self.returncode, self.stdout, self.stderr = code, out, err


class FakeHost:
    """Pretend host: records commands, simulates flatpak scopes and desktop files."""

    def __init__(self, listing, files=None, system_ok=True):
        self.listing = listing
        self.files = dict(files or {})
        self.system_ok = system_ok
        self.calls = []

    def __call__(self, argv, **kw):
        argv = uc.strip_flatpak_spawn(argv)
        self.calls.append(list(argv))
        if argv[:2] == ['flatpak', 'list']:
            return R(0, self.listing)
        if argv[:1] == ['pkexec']:
            if self.system_ok:
                return R(0, 'system installed')
            return R(1, '', 'Error: Flatpak system operation InstallBundle not allowed for user')
        if argv[:2] == ['flatpak', 'install']:
            return R(0, 'installed')
        if argv[:2] == ['flatpak', 'uninstall']:
            return R(0, 'removed')
        if argv[0] == 'cat':
            if argv[1] in self.files:
                return R(0, self.files[argv[1]])
            return R(1, '', 'missing')
        if argv[0] == 'cp':
            with open(argv[1], encoding='utf-8') as fh:
                self.files[argv[2]] = fh.read()
            return R(0)
        if argv[0] == 'rm':
            self.files.pop(argv[-1], None)
            return R(0)
        return R(0)

    def flatpak_calls(self):
        return [c for c in self.calls if c[0] in ('flatpak', 'pkexec')]


home = '/home/tester'
paths = uc.desktop_override_paths(home)
stage = tempfile.mkdtemp(prefix='aime321-')
bundle = os.path.join(stage, 'current.flatpak')
open(bundle, 'wb').write(b'x')
plan = {'bundle': bundle}

# --- scope detection ---
assert uc.parse_installations('%s\tsystem\n' % APP) == {'system'}
assert uc.parse_installations('%s\tuser\n' % APP) == {'user'}
assert uc.parse_installations('%s\tsystem\n%s\tuser\norg.other.App\tuser\n' % (APP, APP)) == {'system', 'user'}
assert uc.parse_installations('') == set()
assert uc.target_scope({'system'}) == 'system'
assert uc.target_scope({'system', 'user'}) == 'system'
assert uc.target_scope({'user'}) == 'user'
assert uc.target_scope(set()) == 'user'
print('PASS scope detection: system only, user only, both')

# --- system only, pkexec succeeds ---
h = FakeHost('%s\tsystem\n' % APP)
res = uc.install_scoped(plan, stage, run=h, scopes=None, home=home)
assert res['ok'] and res['scope'] == 'system' and not res['fallback'], res
assert ['pkexec', 'flatpak', 'install', '--system', '--noninteractive', '--reinstall', '-y', bundle] in h.calls
assert not any(c[:3] == ['flatpak', 'install', '--user'] for c in h.calls)
assert not any(c[:3] == ['flatpak', 'uninstall', '--user'] for c in h.calls)
print('PASS system only: updated with pkexec --system')

# --- both system + user: update system, remove user duplicate ---
h = FakeHost('%s\tsystem\n%s\tuser\n' % (APP, APP))
res = uc.install_scoped(plan, stage, run=h, home=home)
assert res['ok'] and res['scope'] == 'system' and res['removed_user_duplicate'], res
assert ['flatpak', 'uninstall', '--user', '--noninteractive', '-y', APP] in h.calls
print('PASS both: system updated and stale user duplicate removed')

# --- system refused (non-root, no polkit / cancelled): fall back to user and point launchers at --user ---
exported = ('[Desktop Entry]\nName=AIME\nExec=/usr/bin/flatpak run --branch=stable --arch=x86_64 --command=aime-launch %s\n'
            '\n[Desktop Action ask]\nExec=/usr/bin/flatpak run --branch=stable --command=aime-launch %s --ask\n' % (APP, APP))
h = FakeHost('%s\tsystem\n' % APP, files={paths['desktop']: exported}, system_ok=False)
res = uc.install_scoped(plan, stage, run=h, home=home)
assert res['ok'] and res['scope'] == 'user' and res['fallback'], res
assert ['flatpak', 'install', '--user', '--noninteractive', '--reinstall', '-y', bundle] in h.calls
menu = h.files[paths['menu']]
assert 'flatpak run --user' in menu and uc.SCOPE_MARK in menu, menu
desk = h.files[paths['desktop']]
assert desk.count('flatpak run --user') == 2 and '--system' not in desk, desk
assert paths['menu'] in res['launchers'] and paths['desktop'] in res['launchers']
print('PASS system refused: user fallback and launchers forced to --user')

# --- user only: user install, no pkexec, launchers untouched ---
h = FakeHost('%s\tuser\n' % APP)
res = uc.install_scoped(plan, stage, run=h, home=home)
assert res['ok'] and res['scope'] == 'user' and not res['fallback'], res
assert not any(c[0] == 'pkexec' for c in h.calls)
assert paths['menu'] not in h.files
print('PASS user only: --user install')

# --- later system success clears our --user launcher override ---
h = FakeHost('%s\tsystem\n' % APP, files={paths['menu']: uc.DEFAULT_USER_DESKTOP})
res = uc.install_scoped(plan, stage, run=h, home=home)
assert res['scope'] == 'system' and paths['menu'] not in h.files, h.files
print('PASS system success removes the --user launcher override')

# --- command guard ---
assert uc.command_is_scoped_install(uc.system_bundle_argv(bundle))
assert uc.command_is_scoped_install(uc.user_bundle_argv(bundle))
assert not uc.command_is_scoped_install(['sudo', 'flatpak', 'install', '--system', bundle])
assert not uc.command_is_scoped_install(['pkexec', 'sh', '-c', 'rm -rf /'])
assert not uc.command_is_scoped_install(['pkexec', 'flatpak', 'uninstall', '--system', APP])
print('PASS command guard: pkexec only for a system flatpak install; sudo refused')

# --- Linux restart command generation & stop ---
for scope, flag in (('system', '--system'), ('user', '--user')):
    argv = uc.restart_host_argv(scope)
    assert argv[:3] == ['setsid', '-f', 'sh'] and argv[3] == '-c', argv
    assert 'flatpak run %s %s' % (flag, APP) in argv[4], argv
assert uc.kill_all_argv() == ['flatpak', 'kill', APP]
assert uc.run_scope_argv('system') == ['flatpak', 'run', '--system', APP]
spawned = []
uc.schedule_linux_restart('user', popen=lambda argv, **kw: spawned.append((argv, kw)))
assert spawned and spawned[0][1].get('start_new_session') is True
stopped = []
uc.request_daemon_shutdown = lambda *a, **k: stopped.append('shutdown') or True
uc.stop_linux_instances(run=lambda argv, **kw: stopped.append(uc.strip_flatpak_spawn(argv)))
assert stopped[0] == 'shutdown' and stopped[1] == ['flatpak', 'kill', APP], stopped
ui = open(os.path.join(ROOT, 'desktop', 'update_ui.py'), encoding='utf-8').read()
assert 'schedule_linux_restart(scope)' in ui and 'stop_linux_instances()' in ui
assert ui.index('schedule_linux_restart(scope)') < ui.index('stop_linux_instances()')
assert 'restarting into the new version' in ui
print('PASS Linux auto-restart: detached scoped relaunch scheduled before stopping old instances')

# --- Windows restart helper ---
os.environ['LOCALAPPDATA'] = 'C:\\Users\\tester\\AppData\\Local'
wstage = tempfile.mkdtemp(prefix='aime321w-')
msi = os.path.join(wstage, 'current.msi')
argv = uc.prepare_windows_restart(wstage, msi, 4242)
assert argv[0].lower().endswith('powershell.exe') and '-File' in argv
assert argv[argv.index('-Msi') + 1] == msi and argv[argv.index('-WaitPid') + 1] == '4242'
assert argv[argv.index('-AppExe') + 1].endswith(os.path.join('AIME', 'AIME.exe'))
script = open(os.path.join(wstage, 'updates', 'restart-after-update.ps1'), encoding='utf-8-sig').read()
assert 'Wait-Process -Id $WaitPid' in script
assert "'--stop'" in script
assert "'/i'" in script and '-Wait -PassThru' in script
assert script.index('msiexec') < script.rindex('Start-Process -FilePath $AppExe')
assert "_install_windows" in ui and 'prepare_windows_restart(data_dir(), msi, os.getpid())' in ui
assert "subprocess.Popen(plan['argv']" not in ui
print('PASS Windows auto-restart: helper waits for AIME + msiexec, stops old daemon, relaunches AIME')

# --- user-level guard from earlier releases still refuses plain system installs ---
assert not uc.command_is_user_level(['flatpak', 'install', '--system', bundle])

# --- version consistency across package.json, aime_gui.py, server.mjs, aime.wxs, metainfo.xml ---
import json, re as _re
pkg_ver = json.load(open(os.path.join(ROOT, 'package.json'), encoding='utf-8'))['version']
assert pkg_ver == '3.2.1', pkg_ver
import aime_gui
assert aime_gui.APP_VERSION == pkg_ver, aime_gui.APP_VERSION
gui_src = open(os.path.join(ROOT, 'desktop', 'aime_gui.py'), encoding='utf-8').read()
assert "'Version 3.1.0'" not in gui_src and "UpdatePanel('3.1.0'" not in gui_src
assert "QLabel('Version ' + APP_VERSION" in gui_src and 'UpdatePanel(APP_VERSION, w)' in gui_src
srv_src = open(os.path.join(ROOT, 'src', 'server.mjs'), encoding='utf-8').read()
assert "version: '3.0.2'" not in srv_src and "version: '3.1.0'" not in srv_src and "version: '3.2.0'" not in srv_src
assert 'version: APP_VERSION' in srv_src
wxs_src = open(os.path.join(ROOT, 'windows', 'aime.wxs'), encoding='utf-8').read()
assert f'Version="{pkg_ver}"' in wxs_src
meta_src = open(os.path.join(ROOT, 'flatpak', 'io.github.venuspcs.AIME.metainfo.xml'), encoding='utf-8').read()
assert f'<release version="{pkg_ver}"' in meta_src
print(f'PASS version sync: package.json, aime_gui.py, server.mjs, aime.wxs, metainfo.xml all report {pkg_ver}')
print('ALL PYTHON 3.2.1 TESTS PASSED')
