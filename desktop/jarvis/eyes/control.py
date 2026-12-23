"""Opt-in mouse and keyboard control. Off by default. Every single action is shown in a window and waits for the user's approval ("Approve once" or "Deny", no "always"),
runs as the user (never root; refuses if started as root), and is written to a log (what, when, decision; typed text is logged by length only).
Typed command grammar (only when Control is on):  do: click 400,300 | do: double click 400,300 | do: right click 400,300 | do: move 400,300 | do: type hello | do: press ctrl+s | do: scroll down 3"""
import hashlib, hmac, json, os, re, secrets, shutil, subprocess, sys, time, uuid
from . import data_dir

MAX_TYPE = 500; MAX_SCROLL = 20
KEY = re.compile(r'^(?:(?:ctrl|control|alt|shift|super|meta)\+)*(?:[A-Za-z0-9]|F\d{1,2}|Return|Enter|Escape|Esc|Tab|space|BackSpace|Delete|Home|End|Up|Down|Left|Right|Page_Up|Page_Down|Prior|Next)$', re.I)
CONTROL_CHARS = re.compile(r'[\x00-\x1f\x7f\x85\u2028\u2029]')
PREFIX = re.compile(r'^\s*(?:/do\b\s*:?|do\s*:|control\s*:)\s*', re.I)


def log_path(): return os.path.join(data_dir(), 'control.log')


def log(entry):
    entry = dict(entry, ts=time.strftime('%Y-%m-%d %H:%M:%S ') + (time.strftime('%Z') or time.strftime('%z') or 'local'))
    fd = os.open(log_path(), os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o600)
    with os.fdopen(fd, 'a') as f: f.write(json.dumps(entry) + '\n')


def parse(text):
    """Text -> action dict, or None when it is not a control command, or ('error', why)."""
    m = PREFIX.match(text)
    if not m: return None
    s = text[m.end():].strip(); low = s.lower()
    n = re.match(r'^(double[- ]click|right[- ]click|click|move(?: the)?(?: mouse)?(?: to)?)\s*(?:at|to)?\s*\(?\s*(\d{1,5})\s*[, ]\s*(\d{1,5})\s*\)?$', low)
    if n:
        v = n.group(1); kind = 'double' if v.startswith('double') else 'right' if v.startswith('right') else 'click' if v == 'click' else 'move'
        return {'do': kind, 'x': int(n.group(2)), 'y': int(n.group(3))}
    n = re.match(r'^type\s*:?\s*(.+)$', s, re.I | re.S)
    if n:
        if len(n.group(1)) > MAX_TYPE: return ('error', f'that is too long to type in one go (limit {MAX_TYPE} characters)')
        # A new line is typed as Enter, which would run whatever came before it. Enter is its own action: do: press Enter
        if CONTROL_CHARS.search(n.group(1)): return ('error', 'I only type one line at a time, with no tabs or control characters. To press Enter, use: do: press Enter')
        return {'do': 'type', 'text': n.group(1)}
    n = re.match(r'^press\s+(\S+)$', s, re.I)
    if n: return {'do': 'key', 'combo': n.group(1)} if KEY.match(n.group(1)) else ('error', f'I do not know the key "{n.group(1)}"')
    n = re.match(r'^scroll\s+(up|down)(?:\s+(\d+))?$', low)
    if n: return {'do': 'scroll', 'dir': n.group(1), 'n': min(MAX_SCROLL, int(n.group(2) or 3))}
    return ('error', 'I did not understand that control command. Try: do: click 400,300 · do: type hello · do: press ctrl+s · do: scroll down 3')


def log_action(a):
    """Log line. Typed text is length only, including when the action is denied."""
    if a.get('do') == 'type': return f'type {len(a.get("text") or "")} chars'
    return describe(a)


def visible(text):
    """The text as it will be typed, all of it, with anything that is not a plain character spelled out."""
    return CONTROL_CHARS.sub(lambda m: {'\n': '⏎', '\r': '⏎', '\t': '⇥'}.get(m.group(0), '\\x%02x' % ord(m.group(0))), text)


def describe(a):
    d = a['do']
    if d in ('click', 'double', 'right'): return f'{ {"click": "Click", "double": "Double-click", "right": "Right-click"}[d] } at ({a["x"]}, {a["y"]})'
    if d == 'move': return f'Move the mouse to ({a["x"]}, {a["y"]})'
    if d == 'type': return f'Type {len(a["text"])} characters: “{visible(a["text"])}”'
    if d == 'key': return f'Press {a["combo"]}'
    if d == 'scroll': return f'Scroll {a["dir"]} {a["n"]} step(s)'
    return str(a)


def ydotool_socket():
    """The user service socket under $XDG_RUNTIME_DIR, and only if this user owns it."""
    run = os.environ.get('XDG_RUNTIME_DIR')
    if not run:
        return None
    p = os.environ.get('YDOTOOL_SOCKET') or os.path.join(run, '.ydotool_socket')
    if not p.startswith(run + os.sep) and p != os.path.join(run, '.ydotool_socket'):
        return None
    try:
        st = os.stat(p)
    except OSError:
        return None
    if st.st_uid != os.getuid() or not os.access(p, os.W_OK):
        return None
    return p


def in_flatpak():
    return os.environ.get('AIME_FLATPAK') == '1' or os.path.exists('/.flatpak-info')

def host_which(name):
    """Find a tool on the host. The Flatpak sandbox does not see /usr/bin/xdotool."""
    if name not in ('xdotool', 'ydotool'): return ''
    if not in_flatpak(): return shutil.which(name) or ''
    try:
        p = subprocess.run(host_argv(['sh', '-c', 'command -v ' + name]), capture_output=True, text=True, timeout=4)
    except (OSError, subprocess.TimeoutExpired):
        return ''
    if p.returncode != 0: return ''
    lines = [ln.strip() for ln in (p.stdout or '').splitlines() if ln.strip()]
    return lines[-1] if lines else ''

def host_argv(argv):
    if in_flatpak():
        spawn = shutil.which('flatpak-spawn') or '/usr/bin/flatpak-spawn'
        # Clear the sandbox library path so a host tool loads the host's libraries.
        return [spawn, '--host', '--env=LD_LIBRARY_PATH=', '--env=LD_PRELOAD=', '--', *argv]
    return list(argv)

def backend():
    """(name, note). AIME_CONTROL_FAKE=<file> records actions instead of performing them (tests)."""
    if os.environ.get('AIME_CONTROL_FAKE'): return 'test-recorder', 'records actions to a file'
    if sys.platform == 'win32':   # 3.1.0 Windows: SendInput, refused when AIME itself runs as administrator
        from . import wininput
        if wininput.elevated(): return '', 'refused: AIME never controls the computer as administrator'
        return 'windows', 'works in every normal window (Windows blocks input into apps running as administrator)'
    if os.geteuid() == 0: return '', 'refused: AIME never controls the computer as root'
    if host_which('ydotool') and ydotool_socket(): return 'ydotool', 'works in every window, Wayland included (typing, keys, clicks, scrolling)'
    if host_which('xdotool') and os.environ.get('DISPLAY'):
        return 'xdotool', 'X11 and XWayland apps only: native Wayland windows cannot be controlled this way (scripts/setup-wayland-control.sh adds ydotool for that)'
    return '', 'no input tool available (install xdotool for X11, or run scripts/setup-wayland-control.sh for Wayland)'


KEYCODES = {**{c: n for c, n in zip('qwertyuiop', range(16, 26))}, **{c: n for c, n in zip('asdfghjkl', range(30, 39))}, **{c: n for c, n in zip('zxcvbnm', range(44, 51))},
            **{str(d): (d + 1 if d else 11) for d in range(10)}, **{f'f{i}': (58 + i if i <= 10 else 76 + i) for i in range(1, 13)},
            'return': 28, 'enter': 28, 'escape': 1, 'esc': 1, 'tab': 15, 'space': 57, 'backspace': 14, 'delete': 111, 'home': 102, 'end': 107, 'up': 103, 'down': 108, 'left': 105, 'right': 106,
            'page_up': 104, 'prior': 104, 'page_down': 109, 'next': 109}
MODS = {'ctrl': 29, 'control': 29, 'shift': 42, 'alt': 56, 'super': 125, 'meta': 125}


def ydotool_keys(combo):
    """'ctrl+shift+s' -> ['29:1', '42:1', '31:1', '31:0', '42:0', '29:0'] (press modifiers, tap key, release in reverse)."""
    parts = combo.lower().split('+'); mods = [MODS[m] for m in parts[:-1]]; k = KEYCODES.get(parts[-1])
    if k is None: return None
    return [f'{c}:1' for c in mods] + [f'{k}:1', f'{k}:0'] + [f'{c}:0' for c in reversed(mods)]


def _argv(a, b):
    d = a['do']
    if b == 'xdotool':
        if d in ('click', 'double', 'right', 'move'): return ['xdotool', 'mousemove', str(a['x']), str(a['y'])] + ([] if d == 'move' else ['click'] + (['--repeat', '2', '--delay', '80', '1'] if d == 'double' else ['3' if d == 'right' else '1']))
        if d == 'type': return ['xdotool', 'type', '--delay', '25', '--', a['text']]
        if d == 'key': return ['xdotool', 'key', '--', a['combo'].replace('Enter', 'Return').replace('control+', 'ctrl+')]
        if d == 'scroll': return ['xdotool', 'click', '--repeat', str(a['n']), '--delay', '40', '4' if a['dir'] == 'up' else '5']
    if b == 'ydotool':
        if d in ('click', 'double', 'right', 'move'): return ['ydotool', 'mousemove', '--absolute', '-x', str(a['x']), '-y', str(a['y'])] + ([] if d == 'move' else ['click'] + (['--repeat', '2', '--next-delay', '80'] if d == 'double' else []) + ['0xC1' if d == 'right' else '0xC0'])
        if d == 'type': return ['ydotool', 'type', '--key-delay', '12', '--', a['text']]
        if d == 'key':
            ks = ydotool_keys(a['combo']); return ['ydotool', 'key'] + ks if ks else None
        if d == 'scroll': return ['ydotool', 'mousemove', '--wheel', '-x', '0', '-y', str(-a['n'] if a['dir'] == 'up' else a['n'])]
    return None


def perform(a):
    """Run one already-approved action. Returns (ok, message). Never called without approval (see ControlGate)."""
    b, note = backend()
    if not b: return False, note
    if a.get('do') == 'type' and (len(a.get('text') or '') > MAX_TYPE or CONTROL_CHARS.search(a.get('text') or '')): return False, 'refused: text is too long or has a line break'
    if b == 'test-recorder':
        with open(os.environ['AIME_CONTROL_FAKE'], 'a') as f: f.write(json.dumps(a) + '\n')
        return True, 'recorded'
    if b == 'windows':
        from . import wininput
        try: return wininput.perform(a)
        except Exception as e: return False, str(e)[:200]
    argv = _argv(a, b)
    if not argv: return False, f'{b} cannot do that action'
    try:
        env = dict(os.environ); sock = ydotool_socket() if b == 'ydotool' else None
        if sock: env['YDOTOOL_SOCKET'] = sock
        r = subprocess.run(host_argv(argv), capture_output=True, text=True, timeout=20, env=env)
        return r.returncode == 0, (r.stderr.strip() or 'done')[:200]
    except Exception as e: return False, str(e)[:200]


_OBS_VERSION = 0


def _active_window_id():
    """Best-effort active window identity for Control 2 (Observation-Bound Actions)."""
    if 'AIME_CONTROL_OBS_WINDOW' in os.environ:
        return os.environ.get('AIME_CONTROL_OBS_WINDOW') or ''
    if os.environ.get('AIME_CONTROL_FAKE'):
        return 'test-window'
    if sys.platform == 'win32':
        try:
            import ctypes
            u32 = ctypes.windll.user32
            hwnd = u32.GetForegroundWindow()
            if not hwnd:
                return ''
            buf = ctypes.create_unicode_buffer(256)
            u32.GetWindowTextW(hwnd, buf, 256)
            return f'{hwnd}:{buf.value}'
        except Exception:
            return ''
    if host_which('xdotool') and os.environ.get('DISPLAY'):
        try:
            p = subprocess.run(host_argv(['xdotool', 'getactivewindow', 'getwindowname']), capture_output=True, text=True, timeout=2)
            if p.returncode == 0:
                return (p.stdout or '').strip()[:200]
        except Exception:
            pass
    return ''


def capture_observation(ttl_s=60.0, screen_hash=None):
    """3.3.0 Control 2: capture a versioned observation snapshot before proposing or approving an action."""
    global _OBS_VERSION
    _OBS_VERSION += 1
    sh = screen_hash if screen_hash is not None else os.environ.get('AIME_CONTROL_OBS_HASH', '')
    return {
        'obs_id': uuid.uuid4().hex[:12],
        'version': _OBS_VERSION,
        'active_window': _active_window_id(),
        'screen_hash': str(sh or ''),
        'captured_at': time.time(),
        'ttl_s': float(ttl_s),
    }


def preflight_check(expected_obs, current_obs, now=None):
    """3.3.0 Control 2: verify the desktop state has not changed since observation/approval (TOCTOU guard)."""
    if not expected_obs:
        return True, 'ok'
    t = time.time() if now is None else float(now)
    age = t - float(expected_obs.get('captured_at') or 0)
    ttl = float(expected_obs.get('ttl_s') or 60.0)
    if age > ttl:
        return False, f'observation expired ({age:.1f}s > {ttl:.0f}s)'
    exp_win = expected_obs.get('active_window') or ''
    cur_win = (current_obs or {}).get('active_window') or ''
    if exp_win and cur_win and exp_win != cur_win:
        return False, f'active window changed ("{exp_win}" -> "{cur_win}")'
    exp_hash = expected_obs.get('screen_hash') or ''
    cur_hash = (current_obs or {}).get('screen_hash') or ''
    if exp_hash and cur_hash and exp_hash != cur_hash:
        return False, 'screen contents changed since observation'
    return True, 'ok'


def call_digest(a, obs=None):
    """3.3.0 Control 4: canonical SHA-256 digest binding exact action arguments and observation state."""
    payload = {
        'action': {k: a[k] for k in sorted(a.keys()) if k not in ('call_id', 'observation')},
        'obs_id': (obs or {}).get('obs_id', ''),
        'active_window': (obs or {}).get('active_window', ''),
        'screen_hash': (obs or {}).get('screen_hash', ''),
    }
    raw = json.dumps(payload, sort_keys=True, separators=(',', ':')).encode('utf-8')
    return hashlib.sha256(raw).hexdigest()


class ExactCallApprovalStore:
    """3.3.0 Control 4: single-use, HMAC-signed approval grants bound to exact action + observation state."""
    def __init__(self, secret=None):
        self._secret = secret if isinstance(secret, (bytes, bytearray)) else secrets.token_bytes(32)
        self._grants = {}

    def _sign(self, body):
        return hmac.new(self._secret, body.encode('utf-8'), hashlib.sha256).hexdigest()

    def issue(self, a, obs=None, ttl_s=60.0):
        digest = call_digest(a, obs)
        nonce = secrets.token_hex(16)
        exp = time.time() + max(1.0, float(ttl_s))
        exp_ms = int(exp * 1000)
        body = f'{nonce}.{digest}.{exp_ms}'
        sig = self._sign(body)
        self._grants[nonce] = {'digest': digest, 'expires_at': exp, 'used': False}
        return f'{body}.{sig}', digest

    def consume(self, token, a, obs=None):
        parts = str(token or '').split('.')
        if len(parts) != 4:
            return False, 'invalid approval token'
        nonce, tok_digest, exp_s, sig = parts
        expected_sig = self._sign(f'{nonce}.{tok_digest}.{exp_s}')
        if not hmac.compare_digest(sig, expected_sig):
            return False, 'approval signature mismatch'
        grant = self._grants.get(nonce)
        if not grant:
            return False, 'approval unknown or invalidated'
        if grant['used']:
            return False, 'approval already used (single-use)'
        if time.time() > grant['expires_at']:
            self._grants.pop(nonce, None)
            return False, 'approval expired'
        actual = call_digest(a, obs)
        if actual != grant['digest'] or actual != tok_digest:
            return False, 'approval does not match exact action or observation'
        grant['used'] = True
        return True, actual


class Gate:
    """Everything that can move the mouse or press a key goes through here.
    3.3.0 enforces Observation-Bound Actions (Control 2), Write-Ahead Reconciliation (Control 3),
    and Exact-Call Single-Use Approvals (Control 4) outside the model."""
    def __init__(self, enabled, ask, observe=None):
        self.enabled = enabled
        self.ask = ask
        self.observe = observe or capture_observation
        self.approvals = ExactCallApprovalStore()
        self._call_states = {}   # call_id -> 'in_flight' | 'succeeded' | 'uncertain'

    def reconcile(self, call_id, status='not_applied'):
        """Resolve an uncertain call_id after inspecting desktop state (never auto-replayed)."""
        if call_id not in self._call_states:
            return False
        if status == 'succeeded':
            self._call_states[call_id] = 'succeeded'
        else:
            self._call_states.pop(call_id, None)
        return True

    def request(self, a, observation=None, call_id=None):
        if not self.enabled():
            log({'action': log_action(a), 'decision': 'refused: control is off'})
            return False, 'Mouse and keyboard control is off. Turn it on in Settings → Eyes and hands.'
        if (sys.platform != 'win32' and os.geteuid() == 0) or (sys.platform == 'win32' and __import__('jarvis.eyes.wininput', fromlist=['x']).elevated()):
            log({'action': log_action(a), 'decision': 'refused: root'})
            return False, 'AIME never controls the computer as root.'
        # Control 3: refuse blind replay of already-dispatched or uncertain call_id
        cid = call_id or a.get('call_id')
        if cid and cid in self._call_states:
            st = self._call_states[cid]
            log({'action': log_action(a), 'call_id': cid, 'decision': f'refused: replay blocked ({st})'})
            return False, f'Refused to replay action ({st}). Reconcile the screen state before trying again.'
        b, note = backend()
        if not b:
            log({'action': log_action(a), 'decision': 'refused: no backend'})
            return False, note
        # Control 2: bind action to observation captured before human approval
        obs = observation if observation is not None else a.get('observation')
        if obs is None:
            obs = self.observe()
        digest = call_digest(a, obs)
        if not self.ask(a, describe(a), b, note):
            log({'action': log_action(a), 'digest': digest[:16], 'decision': 'denied'})
            return False, 'You denied that action, so nothing was done.'
        # Control 4: issue & consume exact-call single-use HMAC grant bound to (action, obs)
        token, _ = self.approvals.issue(a, obs, ttl_s=float(obs.get('ttl_s') or 60.0))
        # Control 2 live preflight: re-observe right before execution to stop TOCTOU races
        live_obs = self.observe()
        ok_state, why_state = preflight_check(obs, live_obs)
        if not ok_state:
            log({'action': log_action(a), 'digest': digest[:16], 'decision': 'refused: stale observation', 'reason': why_state})
            return False, f'Refused (screen changed before execution): {why_state}. Observe again before retrying.'
        ok_tok, why_tok = self.approvals.consume(token, a, obs)
        if not ok_tok:
            log({'action': log_action(a), 'digest': digest[:16], 'decision': 'refused: invalid approval', 'reason': why_tok})
            return False, f'Refused: {why_tok}.'
        # Control 3: write-ahead in_flight record before dispatching input
        if cid:
            self._call_states[cid] = 'in_flight'
        log({'action': log_action(a), 'call_id': cid or '', 'digest': digest[:16], 'decision': 'in_flight', 'backend': b})
        try:
            ok, msg = perform(a)
        except Exception as exc:
            if cid:
                self._call_states[cid] = 'uncertain'
            log({'action': log_action(a), 'call_id': cid or '', 'digest': digest[:16], 'decision': 'uncertain', 'error': str(exc)[:200], 'backend': b})
            return False, f'Action outcome uncertain ({exc}); not replaying automatically.'
        if cid:
            self._call_states[cid] = 'succeeded' if ok else 'uncertain'
        log({'action': log_action(a), 'call_id': cid or '', 'digest': digest[:16], 'decision': 'approved', 'ok': ok, 'result': msg, 'backend': b})
        return ok, ('Done: ' + describe(a)) if ok else f'That did not work: {msg}'
