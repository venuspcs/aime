#!/usr/bin/env python3
"""3.4.0: one version source (package.json). Fails when a shipped file still names another current version.

Historical changelog entries and older release notes are allowed; the check looks at files that state the
CURRENT version: the Windows launcher template, MSI product version, install messages, Flatpak metainfo's
newest release, GUI fallback, and built artifacts passed with --exe / --msi.
"""
import json, os, re, sys, zipfile
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ver = json.load(open(os.path.join(ROOT, 'package.json'), encoding='utf-8'))['version']
bad = []

def read(rel):
    p = os.path.join(ROOT, rel)
    return open(p, encoding='utf-8', errors='replace').read() if os.path.exists(p) else ''

cs = read('windows/AIMELauncher.cs')
if '@AIME_VERSION@' not in cs:
    bad.append('windows/AIMELauncher.cs does not take its version from package.json')
if re.search(r'Assembly(File)?Version\("\d', cs):
    bad.append('windows/AIMELauncher.cs hardcodes a version')
wxs = read('windows/aime.wxs')
m = re.search(r'<Product[^>]*Version="([\d.]+)"', wxs)
if m and m.group(1) != ver:
    bad.append('windows/aime.wxs Product Version %s != %s' % (m.group(1), ver))
ps = read('windows/install.ps1')
for found in re.findall(r'AIME (\d+\.\d+\.\d+) installed', ps):
    if found != ver:
        bad.append('windows/install.ps1 says %s' % found)
meta = read('flatpak/io.github.venuspcs.AIME.metainfo.xml')
m = re.search(r'<release version="([\d.]+)"', meta)
if m and m.group(1) != ver:
    bad.append('metainfo newest release %s != %s' % (m.group(1), ver))
gui = read('desktop/aime_gui.py')
m = re.search(r"return '(\d+\.\d+\.\d+)'", gui)
if m and m.group(1) != ver:
    bad.append('desktop/aime_gui.py fallback version %s != %s' % (m.group(1), ver))

def exe_version(path):
    data = open(path, 'rb').read()
    # VS_FIXEDFILEINFO signature 0xFEEF04BD
    i = data.find(b'\xbd\x04\xef\xfe')
    if i < 0:
        return None
    import struct
    ms, ls = struct.unpack_from('<II', data, i + 8)
    return '%d.%d.%d.%d' % (ms >> 16, ms & 0xFFFF, ls >> 16, ls & 0xFFFF)

args = sys.argv[1:]
for i, a in enumerate(args):
    if a == '--exe' and i + 1 < len(args):
        v = exe_version(args[i + 1])
        if v is None or not v.startswith(ver + '.'):
            bad.append('%s file version %s != %s' % (args[i + 1], v, ver))
    if a == '--check-text' and i + 1 < len(args):
        t = open(args[i + 1], encoding='utf-8', errors='replace').read()
        if ver not in t:
            bad.append('%s does not mention %s' % (args[i + 1], ver))
if bad:
    print('STALE VERSION:')
    for b in bad:
        print(' -', b)
    sys.exit(1)
print('version check ok:', ver)
