"""List and gently close the user's own apps to make room for a model.

Only the GUI calls this. The agent cannot. Commands are a fixed allowlist:
ps, and kill -TERM of a PID that this same user owns. Never a force kill,
never a privilege command, never another user's process.
"""
from __future__ import annotations
import os, subprocess, sys, time

IS_WIN = sys.platform == 'win32'
# 3.1.0 Windows: tasklist (this user's processes only) and a polite taskkill without /F (the app may ask to save first).
SYS32 = os.path.join(os.environ.get('SystemRoot', r'C:\Windows'), 'System32')
WIN_SKIP = {'explorer.exe', 'dwm.exe', 'csrss.exe', 'winlogon.exe', 'sihost.exe', 'svchost.exe', 'ctfmon.exe', 'taskhostw.exe', 'runtimebroker.exe',
            'searchhost.exe', 'startmenuexperiencehost.exe', 'shellexperiencehost.exe', 'textinputhost.exe', 'conhost.exe', 'fontdrvhost.exe',
            'securityhealthsystray.exe', 'node.exe', 'pythonw.exe', 'python.exe', 'aime.exe', 'qtwebengineprocess.exe', 'lsass.exe', 'smss.exe', 'services.exe',
            'wininit.exe', 'dllhost.exe', 'applicationframehost.exe', 'systemsettings.exe', 'lockapp.exe', 'widgets.exe', 'msedgewebview2.exe'}


def _win_list():
    user = os.environ.get('USERDOMAIN', '') + '\\' + os.environ.get('USERNAME', '')
    p = subprocess.run([os.path.join(SYS32, 'tasklist.exe'), '/FO', 'CSV', '/NH', '/FI', 'USERNAME eq ' + user], capture_output=True, text=True, timeout=15, creationflags=0x08000000)
    import csv, io
    apps = {}
    for row in csv.reader(io.StringIO(p.stdout or '')):
        if len(row) < 5 or not row[1].isdigit(): continue
        name = row[0]; low = name.lower()
        if low in WIN_SKIP: continue
        kb = int(''.join(ch for ch in row[4] if ch.isdigit()) or 0)
        b = apps.setdefault(name, {'name': name, 'rss': 0, 'pids': []}); b['rss'] += kb * 1024; b['pids'].append(int(row[1]))
    return sorted(apps.values(), key=lambda a: a['rss'], reverse=True)


def _win_alive(pid):
    import ctypes
    h = ctypes.windll.kernel32.OpenProcess(0x1000 | 0x00100000, False, int(pid))   # QUERY_LIMITED_INFORMATION | SYNCHRONIZE
    if not h: return False
    try: return ctypes.windll.kernel32.WaitForSingleObject(h, 0) == 0x102   # WAIT_TIMEOUT: still running
    finally: ctypes.windll.kernel32.CloseHandle(h)

HEADROOM_BYTES = 2 * 1024 ** 3
PS_ARGV = ['ps', '-eo', 'pid,uid,rss,comm,args', '--no-headers']
SKIP = {
    'plasmashell', 'kwin', 'kwin_wayland', 'kwin_x11', 'gnome-shell', 'mutter', 'xfwm4',
    'sway', 'hyprland', 'weston', 'wayfire', 'labwc', 'marco', 'xfwm',
    'systemd', 'systemd-journal', 'systemd-logind', 'systemd-udevd', 'dbus-daemon', 'dbus-broker',
    'dbus-broker-launch', 'pipewire', 'wireplumber', 'pipewire-pulse', 'pulseaudio',
    'sddm', 'sddm-helper', 'gdm', 'gdm-session-worker', 'lightdm', 'greetd',
    'konsole', 'gnome-terminal', 'gnome-terminal-server', 'kitty', 'alacritty', 'xterm',
    'wezterm', 'wezterm-gui', 'foot', 'ptyxis', 'tilix', 'terminator', 'kgx', 'xfce4-terminal',
    'qterminal', 'yakuake', 'aime', 'aime-launch',
}


def in_flatpak():
    return os.environ.get('AIME_FLATPAK') == '1' or os.path.exists('/.flatpak-info')


def allow_argv(argv):
    """True only for the two host commands the GUI may run."""
    if list(argv) == PS_ARGV:
        return True
    return len(argv) == 3 and argv[0] == 'kill' and argv[1] == '-TERM' and str(argv[2]).isdigit()


def host_argv(argv):
    if not allow_argv(argv):
        raise RuntimeError('that command is not allowed')
    if in_flatpak():
        spawn = __import__('shutil').which('flatpak-spawn') or '/usr/bin/flatpak-spawn'
        return [spawn, '--host', '--env=LD_LIBRARY_PATH=', '--env=LD_PRELOAD=', '--', *argv]
    return list(argv)


def run_host(argv, run=None):
    if not allow_argv(argv):
        raise RuntimeError('that command is not allowed')
    if run:
        return run(argv)
    proc = subprocess.run(host_argv(argv), capture_output=True, text=True, timeout=8)
    return proc.returncode, proc.stdout or '', proc.stderr or ''


def parse_ps(text, uid):
    """Sum RSS per application for this user. rss is KB from ps."""
    apps = {}
    for line in (text or '').splitlines():
        parts = line.split(None, 4)
        if len(parts) < 4:
            continue
        pid, owner, rss, comm = parts[:4]
        args = parts[4] if len(parts) > 4 else ''
        if not pid.isdigit() or not owner.isdigit() or not rss.isdigit():
            continue
        if int(owner) != int(uid) or int(owner) == 0:
            continue
        name = os.path.basename(comm.strip())
        if not name or name in SKIP or name.startswith('systemd'):
            continue
        if 'aime_gui' in args or 'server.mjs' in args or 'aime-launch' in args:
            continue
        bucket = apps.setdefault(name, {'name': name, 'rss': 0, 'pids': []})
        bucket['rss'] += int(rss) * 1024
        bucket['pids'].append(int(pid))
    return sorted(apps.values(), key=lambda a: a['rss'], reverse=True)


def list_apps(uid=None, run=None):
    if IS_WIN and run is None:
        try: return _win_list()
        except Exception: return []
    uid = os.getuid() if uid is None else uid
    code, out, _err = run_host(PS_ARGV, run)
    if code != 0:
        return []
    return parse_ps(out, uid)


def mem_available_bytes():
    if IS_WIN:
        import ctypes
        class MS(ctypes.Structure):
            _fields_ = [('dwLength', ctypes.c_ulong), ('dwMemoryLoad', ctypes.c_ulong), ('ullTotalPhys', ctypes.c_ulonglong), ('ullAvailPhys', ctypes.c_ulonglong),
                        ('ullTotalPageFile', ctypes.c_ulonglong), ('ullAvailPageFile', ctypes.c_ulonglong), ('ullTotalVirtual', ctypes.c_ulonglong),
                        ('ullAvailVirtual', ctypes.c_ulonglong), ('ullAvailExtendedVirtual', ctypes.c_ulonglong)]
        m = MS(); m.dwLength = ctypes.sizeof(MS)
        return int(m.ullAvailPhys) if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m)) else 0
    try:
        for line in open('/proc/meminfo', encoding='utf-8'):
            if line.startswith('MemAvailable:'):
                return int(line.split()[1]) * 1024
    except OSError:
        return 0
    return 0


def plan(apps, need_bytes, have_bytes, headroom=HEADROOM_BYTES):
    """Apps to close, largest first, until need + headroom fits. Each entry says how much it frees."""
    gap = max(0, int(need_bytes) + int(headroom) - int(have_bytes))
    picked = []
    freed = 0
    for app in apps:
        if freed >= gap:
            break
        picked.append({**app, 'frees': app['rss']})
        freed += app['rss']
    return {'gap': gap, 'frees': freed, 'enough': freed >= gap and gap > 0 or gap == 0, 'apps': picked}


def process_alive(pid):
    if IS_WIN: return _win_alive(pid)
    return os.path.exists(f'/proc/{int(pid)}')


def close_apps(apps, uid=None, run=None, wait=None, alive=None, clock=None):
    """SIGTERM only. Wait up to 10 seconds. Never SIGKILL. pids already belong to this user."""
    pause = wait or time.sleep
    check = process_alive if alive is None else alive
    now = clock or time.monotonic
    closed = []
    for app in apps:
        mine = [int(pid) for pid in app.get('pids') or []]
        if not mine:
            continue
        for pid in mine:
            if IS_WIN and run is None:
                subprocess.run([os.path.join(SYS32, 'taskkill.exe'), '/PID', str(int(pid))], capture_output=True, timeout=10, creationflags=0x08000000)
            else:
                run_host(['kill', '-TERM', str(pid)], run)
        deadline = now() + 10
        left = list(mine)
        while left and now() < deadline:
            pause(0.2)
            left = [pid for pid in left if check(pid)]
        closed.append({'name': app['name'], 'frees': app.get('frees') or app.get('rss') or 0, 'stopped': len(mine) - len(left)})
    return closed
