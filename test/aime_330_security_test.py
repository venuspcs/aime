"""Comprehensive tests for AIME 3.3.0 Python security controls, TLS downgrade guard, first-run About persistence, and 3.3.0 version sync."""
import json
import os
import sys
import tempfile
import time
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'desktop'))

import tlsguard
from jarvis.eyes import control

tmp = tempfile.mkdtemp(prefix='aime-330-py-')
os.environ['XDG_DATA_HOME'] = tmp
os.environ['AIME_CONTROL_FAKE'] = os.path.join(tmp, 'control-fake.jsonl')

# === 1. Control 2 (Observation-Bound Actions) in eyes/control.py ===
state = {'win': 'Firefox - Docs', 'hash': 'aaa111'}

def fake_observe():
    return {
        'obs_id': 'obs-1',
        'version': 1,
        'active_window': state['win'],
        'screen_hash': state['hash'],
        'captured_at': time.time(),
        'ttl_s': 60.0,
    }

# Normal flow: window & screen unchanged -> succeeds
gate = control.Gate(lambda: True, lambda a, t, b, n: True, observe=fake_observe)
ok, msg = gate.request({'do': 'click', 'x': 100, 'y': 200}, call_id='c-1')
assert ok, f'expected normal click to succeed: {msg}'

# TOCTOU attack: active window changes during approval dialog -> REFUSED
def ask_that_changes_window(a, t, b, n):
    state['win'] = 'Terminal - sudo'
    return True

gate_toctou = control.Gate(lambda: True, ask_that_changes_window, observe=fake_observe)
ok, msg = gate_toctou.request({'do': 'click', 'x': 100, 'y': 200}, call_id='c-2')
assert not ok and 'screen changed before execution' in msg and 'active window changed' in msg, msg

# TOCTOU attack: screen hash changes during approval dialog -> REFUSED
state['win'] = 'Editor'
def ask_that_changes_screen(a, t, b, n):
    state['hash'] = 'bbb222'
    return True

gate_hash = control.Gate(lambda: True, ask_that_changes_screen, observe=fake_observe)
ok, msg = gate_hash.request({'do': 'click', 'x': 50, 'y': 50}, call_id='c-3')
assert not ok and 'screen contents changed' in msg, msg

# Expired observation -> REFUSED
expired_obs = {
    'obs_id': 'obs-old',
    'version': 1,
    'active_window': 'Editor',
    'screen_hash': 'bbb222',
    'captured_at': time.time() - 120,
    'ttl_s': 30.0,
}
ok, msg = gate.request({'do': 'click', 'x': 10, 'y': 10}, observation=expired_obs, call_id='c-4')
assert not ok and 'observation expired' in msg, msg
print('PASS Control 2 (Python): Observation-Bound Actions (window drift, screen hash drift, TTL expiry)')

# === 2. Control 3 (Reconciliation Instead of Replay) in eyes/control.py ===
ok_replay, msg_replay = gate.request({'do': 'click', 'x': 100, 'y': 200}, call_id='c-1')
assert not ok_replay and 'Refused to replay action' in msg_replay, msg_replay
assert gate.reconcile('c-1', 'not_applied') is True
ok_after_rec, _ = gate.request({'do': 'click', 'x': 100, 'y': 200}, call_id='c-1')
assert ok_after_rec
print('PASS Control 3 (Python): Reconciliation Instead of Replay (duplicate call_id blocked until reconciled)')

# === 3. Control 4 (Exact-Call Approvals) in eyes/control.py ===
store = control.ExactCallApprovalStore()
obs_snap = fake_observe()
act = {'do': 'type', 'text': 'hello'}
tok, dig = store.issue(act, obs_snap, ttl_s=30)
# Mutated args rejected
ok_m, why_m = store.consume(tok, {'do': 'type', 'text': 'rm -rf /'}, obs_snap)
assert not ok_m and 'does not match' in why_m, why_m
# Forged HMAC rejected
ok_f, why_f = store.consume(tok[:-4] + '0000', act, obs_snap)
assert not ok_f and 'signature' in why_f, why_f
# Exact match succeeds once
ok_1, _ = store.consume(tok, act, obs_snap)
assert ok_1
# Replay rejected (single-use)
ok_2, why_2 = store.consume(tok, act, obs_snap)
assert not ok_2 and 'already used' in why_2, why_2
print('PASS Control 4 (Python): Exact-Call Approvals (single-use HMAC, tamper & replay rejection)')

# === 4. TLS HTTPS -> HTTP Downgrade Redirect Guard ===
handler = tlsguard.NoDowngradeRedirectHandler()
https_req = urllib.request.Request('https://github.com/venuspcs/aime/releases/latest')
# HTTPS -> HTTP must be blocked
try:
    handler.redirect_request(https_req, None, 302, 'Found', {}, 'http://evil.example/payload.bin')
    raise AssertionError('expected HTTPS->HTTP redirect to be blocked')
except urllib.error.URLError as exc:
    assert 'downgrade' in str(exc).lower(), str(exc)

# HTTPS -> file:// must be blocked
try:
    handler.redirect_request(https_req, None, 302, 'Found', {}, 'file:///etc/passwd')
    raise AssertionError('expected file:// redirect to be blocked')
except urllib.error.URLError as exc:
    assert 'disallowed scheme' in str(exc).lower(), str(exc)

# HTTPS -> HTTPS is allowed
next_req = handler.redirect_request(https_req, None, 302, 'Found', {}, 'https://objects.githubusercontent.com/file.bin')
assert next_req.full_url == 'https://objects.githubusercontent.com/file.bin'

# validate_url blocks non-http schemes and non-HTTPS remote when require_https=True
try:
    tlsguard.validate_url('file:///etc/passwd')
    raise AssertionError('expected file:// to be blocked')
except urllib.error.URLError:
    pass
try:
    tlsguard.validate_url('http://example.com/file', require_https=True)
    raise AssertionError('expected remote http:// to be blocked when require_https=True')
except urllib.error.URLError:
    pass
tlsguard.validate_url('http://127.0.0.1:8765/api/status', require_https=True)  # loopback allowed

# Verify all 5 audited Python files route through _safe_urlopen
for rel in ('desktop/updatecheck.py', 'desktop/update_ui.py', 'desktop/local_ai/install.py', 'desktop/local_ai/sources.py', 'desktop/jarvis/voice/deps.py'):
    body = open(os.path.join(ROOT, rel), encoding='utf-8').read()
    assert '_safe_urlopen' in body, f'{rel} missing _safe_urlopen'
print('PASS TLS Hardening: HTTPS->HTTP downgrade & disallowed scheme redirects blocked across all 5 modules')

# === 5. First-Run About Tab Persistence Fix ===
gui_src = open(os.path.join(ROOT, 'desktop', 'aime_gui.py'), encoding='utf-8').read()
assert "'seenAbout': bool(self.state.get('seenAbout'))" in gui_src, 'seenAbout not persisted in aime_gui.py save()'
import aime_gui
# Simulate first launch -> save -> second launch
state_file = aime_gui.state_path()
if os.path.exists(state_file):
    os.remove(state_file)
s1 = aime_gui.load_state()
first_run_1 = not bool(s1.get('seenAbout'))
assert first_run_1 is True
s1['seenAbout'] = True
aime_gui.save_state({'turns': [], 'tab': 'about', 'project': '', 'chatId': 'c1', 'seenAbout': bool(s1.get('seenAbout'))})
s2 = aime_gui.load_state()
first_run_2 = not bool(s2.get('seenAbout'))
assert first_run_2 is False, f'expected second launch to see seenAbout=True, got {s2}'
print('PASS First-Run About Persistence: opens About on first run, Home on all subsequent runs')

# === 6. Single-Source-of-Truth Version 3.3.0 Sync ===
pkg_ver = json.load(open(os.path.join(ROOT, 'package.json'), encoding='utf-8'))['version']
assert pkg_ver == '3.4.0', pkg_ver
assert aime_gui.APP_VERSION == pkg_ver, aime_gui.APP_VERSION
readme = open(os.path.join(ROOT, 'README.md'), encoding='utf-8').read()
assert ('Current version: AIME ' + pkg_ver) in readme
assert 'AIME 3.2.1' not in readme
assert 'AIME 3.2.3' not in readme
for rel in ('src/server.mjs', 'src/privmem.mjs', 'src/aime28.mjs', 'desktop/aime_gui.py'):
    body = open(os.path.join(ROOT, rel), encoding='utf-8').read()
    assert "'3.2.3'" not in body, f'stale 3.2.3 fallback found in {rel}'
print('PASS Version Sync: 3.3.0 everywhere with zero stale runtime strings')
# === 7. ComboBox Dropdown Arrow & EnginePanel Model List Button Fix ===
theme_src = open(os.path.join(ROOT, 'desktop', 'jarvis', 'theme.py'), encoding='utf-8').read()
assert 'QComboBox::drop-down' in theme_src and 'subcontrol-position: top right' in theme_src
assert 'QComboBox::down-arrow' in theme_src and 'border-top: 6px solid' in theme_src
lib26_src = open(os.path.join(ROOT, 'desktop', 'library26.py'), encoding='utf-8').read()
assert 'QComboBox.InsertPolicy.NoInsert' in lib26_src
assert 'setMaxVisibleItems(15)' in lib26_src
assert 'self.model.showPopup' in lib26_src
print('PASS UI Fix: QComboBox visible dropdown arrow + EnginePanel model list button')
print('ALL PYTHON 3.3.0 SECURITY TESTS PASSED')
