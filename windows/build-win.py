#!/usr/bin/env python3
"""AIME for Windows x64: build the distributable zip from this repo (run on Linux or Windows).

  python3 windows/build-win.py --node-dir node-v24.22.3-win-x64 --python-embed python-3.14.11-embed-amd64.zip \
      --wheels wheels/ --launcher-exe AIME.exe --out ../releases-3.1.0-win

The desktop app is the same PyQt6 app as on Linux (desktop/), run by a portable Python 3.14 (python.org embeddable
build) with PyQt6 + PyQt6-WebEngine wheels from PyPI. --wheels must hold exactly the pinned wheels (see
windows/requirements-win.txt); pip checked their hashes when it downloaded them.

The zip is reproducible: sorted entries, fixed timestamps, fixed permissions, no symlinks.
AIME.exe is built on Windows from windows/AIMELauncher.cs (see the header of that file).
The Windows server imports no npm packages; dsh/rea (node_modules) only run agent jobs, which need the Linux
sandbox, so they are left out on purpose.
"""
import argparse, hashlib, io, json, os, re, shutil, subprocess, sys, tempfile, zipfile
from PIL import Image

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP_DIRS = ['src', 'gui', 'assets', 'desktop']
APP_FILES = ['package.json', 'LICENSE', 'LICENSE-docs', 'README.md', 'SECURITY.md', 'CHANGELOG.md']
WIN_APP = ['aime-launcher.mjs', 'AIMELauncher.cs', 'build-win.py', 'requirements-win.txt']
WIN_TOP = ['install.ps1', 'uninstall.ps1', 'Install-AIME.cmd', 'README-WINDOWS.txt']
STAMP = (2026, 12, 17, 0, 0, 0)
# llama.cpp b13171 win-vulkan-x64, GitHub release asset digest
LLAMA_SHA256 = '71436f810fce3195ce5f90603184cc14da31f5401c60d1624ef8c723ff74a0cd'

def make_ico(dst):
    src = os.path.join(REPO, 'assets', 'io.github.venuspcs.AIME.png')
    im = Image.open(src).convert('RGBA')
    im.save(dst, format='ICO', sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])

def walk(base, rel):
    root = os.path.join(base, rel)
    for d, dirs, files in os.walk(root, followlinks=False):
        dirs[:] = sorted(x for x in dirs if x not in ('__pycache__', 'node_modules') and not os.path.islink(os.path.join(d, x)))
        for f in sorted(files):
            p = os.path.join(d, f)
            if os.path.islink(p) or f.endswith('.pyc'):
                continue
            yield p, os.path.relpath(p, base).replace(os.sep, '/')

def compile_launcher(ver, csc=None):
    """3.4.0: compile AIME.exe here, with the version from package.json. Never reuse a precompiled exe."""
    src = open(os.path.join(REPO, 'windows', 'AIMELauncher.cs'), encoding='utf-8').read().replace('@AIME_VERSION@', ver)
    if '@AIME_VERSION@' in src:
        sys.exit('version placeholder left in AIMELauncher.cs')
    tmp = tempfile.mkdtemp(prefix='aime-launcher-')
    cspath = os.path.join(tmp, 'AIMELauncher.cs')
    open(cspath, 'w', encoding='utf-8').write(src)
    ico = os.path.join(REPO, 'windows', 'AIME.ico')
    out = os.path.join(tmp, 'AIME.exe')
    csc = csc or os.environ.get('AIME_CSC') or ''
    if not csc:
        for cand in ('/usr/lib/mono/4.5/csc.exe',):
            if os.path.exists(cand):
                csc = cand
    cmd = None
    if csc and os.path.exists(csc):
        runner = [] if os.name == 'nt' else ['wine']
        cmd = runner + [csc, '/nologo', '/optimize+', '/target:winexe', '/platform:x64', '/r:System.Windows.Forms.dll', '/out:' + out, cspath]
        if os.path.exists(ico):
            cmd.insert(-2, '/win32icon:' + ico)
    elif shutil.which('mcs'):
        cmd = ['mcs', '-nologo', '-optimize+', '-target:winexe', '-r:System.Windows.Forms.dll', '-out:' + out, cspath]
    if not cmd:
        sys.exit('no C# compiler found: pass --csc or set AIME_CSC')
    subprocess.run(cmd, check=True)
    if not os.path.exists(out):
        sys.exit('AIME.exe was not produced')
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--node-dir', required=True)
    ap.add_argument('--launcher-exe', help='ignored unless --use-prebuilt-launcher is given; 3.4.0 compiles AIME.exe from windows/AIMELauncher.cs')
    ap.add_argument('--use-prebuilt-launcher', action='store_true', help='use --launcher-exe as is (still checked for a stale version)')
    ap.add_argument('--csc', help='path to csc.exe (run through wine on Linux)')
    ap.add_argument('--python-embed', required=True)
    ap.add_argument('--wheels', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--pip-pyz', required=True, help='bootstrap.pypa.io/pip/pip.pyz (voice libraries install with pip --target)')
    ap.add_argument('--llama-zip', required=True, help='llama.cpp llama-b13171-bin-win-vulkan-x64.zip (bundled engine, like the Flatpak)')
    a = ap.parse_args()
    ver = json.load(open(os.path.join(REPO, 'package.json')))['version']
    top = 'AIME-%s-win-x64' % ver
    ico = os.path.join(REPO, 'windows', 'AIME.ico')
    if not os.path.exists(ico):
        make_ico(ico)
    entries = []  # (arcname, source path)
    for d in APP_DIRS:
        for p, r in walk(REPO, d):
            entries.append((top + '/app/' + r, p))
    for f in APP_FILES:
        entries.append((top + '/app/' + f, os.path.join(REPO, f)))
    for f in WIN_APP:
        entries.append((top + '/app/windows/' + f, os.path.join(REPO, 'windows', f)))
    for f in WIN_TOP:
        entries.append((top + '/' + f, os.path.join(REPO, 'windows', f)))
    entries.append((top + '/AIME.ico', ico))
    launcher = a.launcher_exe if a.use_prebuilt_launcher else compile_launcher(ver, a.csc)
    if not launcher:
        sys.exit('--use-prebuilt-launcher needs --launcher-exe')
    chk = subprocess.run([sys.executable, os.path.join(REPO, 'scripts', 'check-version.py'), '--exe', launcher])
    if chk.returncode:
        sys.exit('stale AIME.exe version; refusing to package')
    entries.append((top + '/AIME.exe', launcher))
    entries.append((top + '/app/node/node.exe', os.path.join(a.node_dir, 'node.exe')))
    entries.append((top + '/app/node/LICENSE-node.txt', os.path.join(a.node_dir, 'LICENSE')))
    # Portable Python: the embeddable zip, then every wheel unpacked into Lib/site-packages.
    pyfiles = {}
    with zipfile.ZipFile(a.python_embed) as z:
        for n in z.namelist():
            if not n.endswith('/'):
                pyfiles['app/python/' + n] = z.read(n)
    pth = [n for n in pyfiles if re.match(r'app/python/python3\d+\._pth$', n)]
    assert len(pth) == 1, pth
    # Isolated path: the stdlib zip, this folder, site-packages and the desktop app. No user site, no current folder.
    pyfiles[pth[0]] = b'python314.zip\r\n.\r\nLib\\site-packages\r\n..\\desktop\r\n'.replace(b'python314', pth[0].split('/')[-1].split('.')[0].encode())
    for w in sorted(os.listdir(a.wheels)):
        if not w.endswith('.whl'):
            continue
        with zipfile.ZipFile(os.path.join(a.wheels, w)) as z:
            for n in z.namelist():
                if not n.endswith('/'):
                    pyfiles['app/python/Lib/site-packages/' + n] = z.read(n)
    pyfiles['app/python/pip.pyz'] = open(a.pip_pyz, 'rb').read()
    want = LLAMA_SHA256
    data = open(a.llama_zip, 'rb').read()
    assert hashlib.sha256(data).hexdigest() == want, 'llama.cpp zip does not match the pinned SHA-256'
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        for n in z.namelist():
            b = n.split('/')[-1]
            if b == 'llama-server.exe' or b.lower().endswith('.dll') or b.upper().startswith('LICENSE'):
                assert '..' not in n and not n.startswith('/')
                pyfiles['app/engine/' + b] = z.read(n)
    # Microsoft VC++ runtime, app-local (redistributable): PyQt6 ships msvcp140*, the embeddable Python ships vcruntime140*.
    # Windows has no copy until some app installs the redistributable, and llama-server.exe and the voice libraries need it.
    crt = {n.split('/')[-1]: n for n in pyfiles if re.search(r'/(msvcp140[^/]*|vcruntime140(_1)?)\.dll$', n, re.I) and ('/Qt6/bin/' in n or n.count('/') == 2)}
    assert {'msvcp140.dll', 'vcruntime140.dll', 'vcruntime140_1.dll'} <= set(crt), sorted(crt)
    for b, n in sorted(crt.items()):
        pyfiles['app/engine/' + b] = pyfiles[n]
        if b.lower().startswith('msvcp140'): pyfiles['app/python/' + b] = pyfiles[n]
    blobs = {}
    for n, data in pyfiles.items():
        entries.append((top + '/' + n, None))
        blobs[top + '/' + n] = data
    entries.sort()
    os.makedirs(a.out, exist_ok=True)
    zpath = os.path.join(a.out, top + '.zip')
    tmp = zpath + '.tmp'
    with zipfile.ZipFile(tmp, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for arc, src in entries:
            zi = zipfile.ZipInfo(arc, STAMP)
            zi.compress_type = zipfile.ZIP_DEFLATED
            zi.external_attr = (0o644 << 16)
            zi.create_system = 0
            if src is None:
                z.writestr(zi, blobs[arc], compresslevel=6)
            else:
                with open(src, 'rb') as fh:
                    z.writestr(zi, fh.read(), compresslevel=6)
    os.replace(tmp, zpath)
    h = hashlib.sha256(open(zpath, 'rb').read()).hexdigest()
    with open(os.path.join(a.out, 'SHA256SUMS.txt'), 'w') as f:
        f.write('%s  %s\n' % (h, os.path.basename(zpath)))
    print(zpath, os.path.getsize(zpath), h, len(entries), 'files')

if __name__ == '__main__':
    main()
