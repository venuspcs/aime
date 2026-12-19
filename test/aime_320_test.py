#!/usr/bin/env python3
"""Regression tests for AIME 3.2.0 (#67, #66, #36, #33)."""
import os
import pathlib
import sys
import tempfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'desktop'))

# --- #67: Ollama drop-in quoting for spaces & %, newline rejection ---
from local_ai import storage as st

body, dropin = st._env_text('/run/media/me/My Drive 100%/aime')
assert 'Environment="OLLAMA_MODELS=/run/media/me/My Drive 100%%/aime/ollama/models"' in dropin, dropin
assert 'Environment="HF_HOME=/run/media/me/My Drive 100%%/aime/huggingface"' in dropin, dropin
assert 'OLLAMA_MODELS="/run/media/me/My Drive 100%/aime/ollama/models"' in body, body
bad = st.validate('/tmp/bad\npath')
assert not bad['ok'] and 'line break' in bad['error'].lower(), bad
bad2 = st.validate('/tmp/bad\rpath')
assert not bad2['ok'], bad2
print('PASS #67: storage drop-in quoting & newline rejection')

# --- #66: Chat and Bots link confirmation & http/https allowlist ---
import linkguard

assert linkguard.is_allowed_link('https://example.com/docs')[0] is True
assert linkguard.is_allowed_link('http://127.0.0.1:8765/')[0] is True
for bad_url in ('file:///etc/passwd', 'javascript:alert(1)', 'mailto:user@example.com', 'smb://host/share', ''):
    assert linkguard.is_allowed_link(bad_url)[0] is False, bad_url

opened = []
assert linkguard.confirm_and_open_link(None, 'https://example.com', ask=lambda u: False, opener=lambda u: opened.append(u) or True) is False
assert opened == []
assert linkguard.confirm_and_open_link(None, 'https://example.com/ok', ask=lambda u: 'example.com/ok' in u, opener=lambda u: opened.append(u) or True) is True
assert opened == ['https://example.com/ok']
assert linkguard.confirm_and_open_link(None, 'file:///etc/passwd', ask=lambda u: True, opener=lambda u: opened.append(u) or True) is False
assert opened == ['https://example.com/ok']

gui_src = (ROOT / 'desktop/aime_gui.py').read_text()
bots_src = (ROOT / 'desktop/botspage.py').read_text()
assert 'setOpenExternalLinks(True)' not in gui_src, 'aime_gui.py still enables external links'
assert 'setOpenExternalLinks(True)' not in bots_src, 'botspage.py still enables external links'
print('PASS #66: chat and bots link confirmation guard')

# --- #36: Local AI and voice digest/version pinning ---
from jarvis.voice import deps as vdeps
from local_ai import catalog as lcat, install as linst

for pkg in vdeps.PIP:
    assert '==' in pkg, f'unpinned voice pip package: {pkg}'
for name, info in vdeps.STT.items():
    assert 'sha256' in info and len(info['sha256']) == 64, f'STT {name} missing sha256'
    assert 'sha1' not in info, f'STT {name} still uses sha1'
    assert '/resolve/main/' not in info['url'], f'STT {name} still uses resolve/main'
for name, info in vdeps.VOICE_CATALOG.items():
    assert '/resolve/main/' not in info['base'], f'Piper voice {name} still uses resolve/main'
    assert len(info.get('onnx_sha256') or '') == 64, f'Piper {name} missing onnx_sha256'
    assert len(info.get('json_sha256') or '') == 64, f'Piper {name} missing json_sha256'

assert '@' in linst.CLINE_EXTENSION_PINNED and linst.CLINE_EXTENSION_PINNED.startswith('saoudrizwan.claude-dev@')
tools = lcat._tools()
qwen8 = next(t for t in tools if t['id'] == 'ollama-qwen3-8b')
assert qwen8.get('manifest_digest', '').startswith('sha256:')
assert lcat.is_pinned(qwen8) is True
assert lcat.pin_label(qwen8) == 'Pinned'
print('PASS #36: Local AI and voice digest/version pins')

# --- #33: Release bundle Ed25519 signature + rollback sha256 verification ---
import updatecheck as uc

pub = uc.release_public_key()
assert b'BEGIN PUBLIC KEY' in pub, 'assets/aime-release.pub missing'
assert uc.bundle_matches_tag('AIME-3.2.0-x86_64.flatpak', '3.2.0') is True
assert uc.bundle_matches_tag('AIME-3.1.0-x86_64.flatpak', '3.2.0') is False

with tempfile.TemporaryDirectory() as td:
    b1 = os.path.join(td, 'v1.flatpak')
    b2 = os.path.join(td, 'v2.flatpak')
    open(b1, 'wb').write(b'bundle-one-bytes')
    open(b2, 'wb').write(b'bundle-two-bytes')
    uc.stage_bundle(td, b1)
    cur, prev = uc.stage_bundle(td, b2)
    assert prev and os.path.isfile(prev + '.sha256')
    ok, _ = uc.verify_previous_bundle(prev)
    assert ok is True
    # Tamper previous bundle and verify rollback refuses it
    open(prev, 'wb').write(b'tampered-bytes!!')
    ok2, msg2 = uc.verify_previous_bundle(prev)
    assert ok2 is False and 'did not match' in msg2.lower(), msg2
print('PASS #33: release signing key, tag match, and rollback sha256 verification')
print('ALL PYTHON 3.2.0 TESTS PASSED')
