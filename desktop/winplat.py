"""AIME 3.1.0 for Windows: the platform pieces the Linux desktop app gets from XDG folders, systemd,
xdg-open and the private Unix socket. Every caller checks IS_WIN first, so Linux never runs this code.

Security model (same promises as Linux):
  * The private control channel is this user's named pipe (see src/apitoken.mjs). Before AIME sends anything over
    it, the pipe server must answer an HMAC challenge with the key in this user's runtime folder, so a look-alike
    pipe made by another account is never trusted.
  * TCP 127.0.0.1 gets the session token only after the pipe-proven AIME reports its port and process id AND
    Windows says that same process owns the listening socket. A program that grabbed the port gets nothing.
  * Links open only for http, https and mailto. A file is shown in Explorer, never run.
"""
from __future__ import annotations
import hashlib, hmac, os, re, secrets, subprocess, sys, threading, time


def hide_consoles():
    # pythonw has no console, so every console child (ollama, git, powershell) would open a visible window.
    # Default CREATE_NO_WINDOW for every subprocess the GUI starts unless the caller asked for its own flags.
    if sys.platform != 'win32' or getattr(subprocess.Popen, '_aime_hidden', False): return
    orig = subprocess.Popen.__init__
    def init(self, *a, **kw):
        if not kw.get('creationflags'): kw['creationflags'] = 0x08000000
        kw.pop('start_new_session', None); kw.pop('preexec_fn', None)   # POSIX-only; refused on Windows
        orig(self, *a, **kw)
    subprocess.Popen.__init__ = init; subprocess.Popen._aime_hidden = True

IS_WIN = sys.platform == 'win32'
HERE = os.path.dirname(os.path.abspath(__file__))
PIPE_RE = re.compile(r'^\\\\\.\\pipe\\aime-api-[a-z0-9-]{1,32}-[0-9a-f]{32}$')


def local_appdata():
    return os.environ.get('LOCALAPPDATA') or os.path.join(os.path.expanduser('~'), 'AppData', 'Local')


def roaming_appdata():
    return os.environ.get('APPDATA') or os.path.join(os.path.expanduser('~'), 'AppData', 'Roaming')


def config_dir():
    return os.environ.get('AIME_CONFIG_DIR') or os.path.join(roaming_appdata(), 'AIME', 'config')


def data_dir():
    return os.environ.get('AIME_DATA_DIR') or os.path.join(roaming_appdata(), 'AIME', 'data')


def runtime_dir():
    return os.environ.get('AIME_RUNTIME_DIR') or os.path.join(local_appdata(), 'AIME', 'runtime')


def real_dir(path):
    """A real folder: not a symlink and not a junction (any reparse point)."""
    try:
        st = os.lstat(path)
    except OSError:
        return False
    import stat
    if not stat.S_ISDIR(st.st_mode) or stat.S_ISLNK(st.st_mode):
        return False
    return not (getattr(st, 'st_file_attributes', 0) & 0x400)   # FILE_ATTRIBUTE_REPARSE_POINT


def trusted_runtime():
    d = runtime_dir()
    return d if real_dir(d) else ''


def app_dir():
    """...\\AIME\\app (this file lives in app\\desktop)."""
    return os.path.dirname(HERE)


def node_exe():
    return os.path.join(app_dir(), 'node', 'node.exe')


def server_log():
    return os.path.join(runtime_dir(), 'aime-server.log')


def open_external(target):
    """Open a web link in the default browser or a folder in Explorer. Never runs a file."""
    s = str(target or '')
    if re.match(r'^(https?|mailto):', s, re.I):
        os.startfile(s)
    elif os.path.isdir(s):
        os.startfile(os.path.abspath(s))
    elif os.path.isfile(s):
        subprocess.Popen([os.path.join(os.environ.get('SystemRoot', r'C:\Windows'), 'explorer.exe'), '/select,', os.path.abspath(s)])


def _read(path):
    try:
        with open(path, encoding='utf-8') as fh:
            return fh.read().strip()
    except OSError:
        return ''


def pipe_name():
    d = trusted_runtime()
    name = _read(os.path.join(d, 'api-pipe')) if d else ''
    return name if PIPE_RE.match(name) else ''


def pipe_key():
    d = trusted_runtime()
    key = _read(os.path.join(d, 'pipe-key')) if d else ''
    return key if re.fullmatch(r'[0-9a-f]{64}', key) else ''


def proof(key, *parts):
    msg = 'aime-pipe-proof\0' + '\0'.join(str(p) for p in parts)
    return hmac.new(key.encode(), msg.encode(), hashlib.sha256).hexdigest()


def _cancel_io(fh):
    try:
        import ctypes, msvcrt
        ctypes.windll.kernel32.CancelIoEx(ctypes.c_void_p(msvcrt.get_osfhandle(fh.fileno())), None)
    except Exception:
        pass


def _dechunk(body):
    out, i = bytearray(), 0
    while True:
        j = body.find(b'\r\n', i)
        if j < 0:
            break
        size = int(body[i:j].split(b';')[0] or b'0', 16)
        if size == 0:
            break
        out += body[j + 2:j + 2 + size]
        i = j + 2 + size + 2
    return bytes(out)


def pipe_request(name, method, target, data=None, headers=None, timeout=5):
    """One HTTP/1.1 request over the named pipe. Returns (status, reason, body). Raises TimeoutError or OSError."""
    fh = None
    for _ in range(20):
        try:
            fh = open(name, 'r+b', buffering=0)
            break
        except OSError as e:
            if getattr(e, 'winerror', 0) != 231:   # ERROR_PIPE_BUSY: every instance is in use; try again shortly
                raise
            time.sleep(0.05)
    if fh is None:
        raise TimeoutError('the AIME control pipe is busy')
    timer = threading.Timer(max(0.5, float(timeout or 5)), _cancel_io, (fh,))
    timer.daemon = True
    timer.start()
    try:
        body = data or b''
        lines = ['%s %s HTTP/1.1' % (method, target), 'Host: localhost', 'Connection: close', 'Content-Length: %d' % len(body)]
        for k, v in (headers or {}).items():
            if k.lower() in ('host', 'connection', 'content-length') or '\r' in str(k) + str(v) or '\n' in str(k) + str(v):
                continue
            lines.append('%s: %s' % (k, v))
        fh.write(('\r\n'.join(lines) + '\r\n\r\n').encode('utf-8') + body)
        raw = bytearray()
        need = None
        while True:
            try:
                chunk = fh.read(65536)
            except OSError as e:
                if getattr(e, 'winerror', 0) == 995:
                    raise TimeoutError('timed out') from None
                if getattr(e, 'winerror', 0) in (109, 233) or isinstance(e, BrokenPipeError):
                    break   # the server closed the pipe: the reply is complete
                raise
            if not chunk:
                break
            raw += chunk
            if need is None and b'\r\n\r\n' in raw:
                head = raw.split(b'\r\n\r\n', 1)[0].decode('latin-1').lower()
                m = re.search(r'^content-length:\s*(\d+)', head, re.M)
                if m:
                    need = len(head) + 4 + int(m.group(1))
            if need is not None and len(raw) >= need:
                break
        if len(raw) > 64 * 1024 * 1024:
            raise OSError('reply too large')
    finally:
        timer.cancel()
        try:
            fh.close()
        except OSError:
            pass
    head, _, payload = bytes(raw).partition(b'\r\n\r\n')
    hl = head.decode('latin-1').split('\r\n')
    parts = (hl[0] if hl else '').split(' ', 2)
    if len(parts) < 2 or not parts[1].isdigit():
        raise OSError('bad reply on the AIME control pipe')
    if re.search(r'^transfer-encoding:\s*chunked', head.decode('latin-1'), re.I | re.M):
        payload = _dechunk(payload)
    return int(parts[1]), parts[2] if len(parts) > 2 else '', payload


_lock = threading.Lock()
_cache = {'pipe': '', 'at': 0.0, 'port': 0, 'pid': 0, 'tcp_at': 0.0, 'tcp_ok': False}


def verified_pipe(max_age=30.0):
    """The pipe name, after its server proved it holds this user's pipe key. '' if there is none."""
    with _lock:
        name = pipe_name()
        if name and _cache['pipe'] == name and time.time() - _cache['at'] < max_age:
            return name
        key = pipe_key()
        if not name or not key:
            return ''
        nonce = secrets.token_hex(32)
        try:
            status, _, body = pipe_request(name, 'GET', '/api/win/ping?nonce=' + nonce, timeout=3)
            import json
            j = json.loads(body or b'{}')
        except Exception:
            return ''
        if status != 200 or not hmac.compare_digest(str(j.get('proof') or ''), proof(key, 'ping', nonce, j.get('port'))):
            return ''
        _cache.update(pipe=name, at=time.time(), port=int(j.get('port') or 0), pid=int(j.get('pid') or 0))
        return name


def tcp_owner_pid(port):
    """Process id that listens on 127.0.0.1:port (or 0.0.0.0), from GetExtendedTcpTable."""
    import ctypes
    from ctypes import wintypes
    size = wintypes.DWORD(0)
    iphlp = ctypes.windll.iphlpapi
    iphlp.GetExtendedTcpTable(None, ctypes.byref(size), False, 2, 3, 0)   # AF_INET, TCP_TABLE_OWNER_PID_LISTENER
    buf = ctypes.create_string_buffer(size.value + 4096)
    size = wintypes.DWORD(len(buf))
    if iphlp.GetExtendedTcpTable(buf, ctypes.byref(size), False, 2, 3, 0) != 0:
        return 0
    n = ctypes.cast(buf, ctypes.POINTER(wintypes.DWORD))[0]
    rows = ctypes.cast(ctypes.addressof(buf) + 4, ctypes.POINTER(wintypes.DWORD * 6))
    for i in range(n):
        state, laddr, lport, _raddr, _rport, pid = rows[i]
        p = ((lport & 0xff) << 8) | ((lport >> 8) & 0xff)
        if p == port and laddr in (0x0100007f, 0):
            return int(pid)
    return 0


def tcp_trusted(url_port=8765, max_age=30.0):
    """True when the AIME on TCP url_port is the same process the pipe proved. Only then is the token sent."""
    if not verified_pipe():
        return False
    with _lock:
        if time.time() - _cache['tcp_at'] < max_age and _cache['tcp_ok'] and _cache['port'] == url_port:
            return True
        ok = False
        try:
            ok = _cache['port'] == int(url_port) and _cache['pid'] > 0 and tcp_owner_pid(int(url_port)) == _cache['pid']
        except Exception:
            ok = False
        _cache.update(tcp_at=time.time(), tcp_ok=ok)
        return ok


def start_server():
    """Start the bundled AIME server hidden, as the launcher does. Returns True if it is up within ~20 s."""
    if verified_pipe(0):
        return True
    node, server = node_exe(), os.path.join(app_dir(), 'src', 'server.mjs')
    if not (os.path.isfile(node) and os.path.isfile(server)):
        return False
    os.makedirs(runtime_dir(), exist_ok=True)
    log = open(server_log(), 'ab')
    env = dict(os.environ, AIME_WINDOWS_APP='1', NoDefaultCurrentDirectoryInExePath='1')
    flags = 0x08000000 | 0x00000200 | 0x00000008   # CREATE_NO_WINDOW | CREATE_NEW_PROCESS_GROUP | DETACHED_PROCESS
    subprocess.Popen([node, server], cwd=app_dir(), stdout=log, stderr=log, stdin=subprocess.DEVNULL, env=env, creationflags=flags, close_fds=True)
    log.close()
    for _ in range(80):
        time.sleep(0.25)
        if verified_pipe(0):
            return True
    return False


def stop_server():
    name = verified_pipe(0)
    if not name:
        return False
    try:
        pipe_request(name, 'POST', '/api/win/shutdown?nonce=' + secrets.token_hex(32), timeout=3)
    except Exception:
        pass
    return True


def tail_log(n=80):
    try:
        with open(server_log(), encoding='utf-8', errors='replace') as fh:
            lines = fh.read().splitlines()
        return '\n'.join(lines[-n:]) or '(log is empty)'
    except OSError:
        return 'No AIME log yet at ' + server_log()


def user_tag():
    """A stable per-user tag for the single-instance name (Windows has no uid)."""
    return hashlib.sha256((os.environ.get('USERDOMAIN', '') + '\\' + os.environ.get('USERNAME', '') + '|' + local_appdata()).encode()).hexdigest()[:16]
