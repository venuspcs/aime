"""AIME 3.1.0 for Windows: native mouse/keyboard (SendInput), screenshots (GDI) and global hotkeys (RegisterHotKey).
Only used when sys.platform == 'win32'. Every action still goes through Gate (approval window) in control.py."""
from __future__ import annotations
import ctypes, sys, time
from ctypes import wintypes

IS_WIN = sys.platform == 'win32'
if IS_WIN:
    user32 = ctypes.WinDLL('user32', use_last_error=True)
    gdi32 = ctypes.WinDLL('gdi32', use_last_error=True)

ULONG_PTR = ctypes.c_size_t


class MOUSEINPUT(ctypes.Structure):
    _fields_ = [('dx', wintypes.LONG), ('dy', wintypes.LONG), ('mouseData', wintypes.DWORD), ('dwFlags', wintypes.DWORD), ('time', wintypes.DWORD), ('dwExtraInfo', ULONG_PTR)]


class KEYBDINPUT(ctypes.Structure):
    _fields_ = [('wVk', wintypes.WORD), ('wScan', wintypes.WORD), ('dwFlags', wintypes.DWORD), ('time', wintypes.DWORD), ('dwExtraInfo', ULONG_PTR)]


class HARDWAREINPUT(ctypes.Structure):
    _fields_ = [('uMsg', wintypes.DWORD), ('wParamL', wintypes.WORD), ('wParamH', wintypes.WORD)]


class _U(ctypes.Union):
    _fields_ = [('mi', MOUSEINPUT), ('ki', KEYBDINPUT), ('hi', HARDWAREINPUT)]


class INPUT(ctypes.Structure):
    _fields_ = [('type', wintypes.DWORD), ('u', _U)]


VK = {'return': 0x0D, 'enter': 0x0D, 'escape': 0x1B, 'esc': 0x1B, 'tab': 0x09, 'space': 0x20, 'backspace': 0x08, 'delete': 0x2E, 'home': 0x24, 'end': 0x23,
      'up': 0x26, 'down': 0x28, 'left': 0x25, 'right': 0x27, 'page_up': 0x21, 'prior': 0x21, 'page_down': 0x22, 'next': 0x22, 'insert': 0x2D,
      **{f'f{i}': 0x6F + i for i in range(1, 25)}}
MODVK = {'ctrl': 0x11, 'control': 0x11, 'shift': 0x10, 'alt': 0x12, 'super': 0x5B, 'meta': 0x5B, 'win': 0x5B}


def _send(*inputs):
    arr = (INPUT * len(inputs))(*inputs)
    n = user32.SendInput(len(inputs), arr, ctypes.sizeof(INPUT))
    if n != len(inputs):
        raise OSError('Windows blocked the input (a window running as administrator cannot be controlled)')


def _key(vk, up=False):
    return INPUT(type=1, u=_U(ki=KEYBDINPUT(wVk=vk, wScan=0, dwFlags=0x0002 if up else 0, time=0, dwExtraInfo=0)))


def _unicode(ch, up=False):
    return INPUT(type=1, u=_U(ki=KEYBDINPUT(wVk=0, wScan=ord(ch), dwFlags=0x0004 | (0x0002 if up else 0), time=0, dwExtraInfo=0)))


def _mouse(flags, data=0):
    return INPUT(type=0, u=_U(mi=MOUSEINPUT(dx=0, dy=0, mouseData=data & 0xFFFFFFFF, dwFlags=flags, time=0, dwExtraInfo=0)))


def key_combo(combo):
    parts = str(combo or '').lower().split('+')
    mods = [MODVK[m] for m in parts[:-1] if m in MODVK]
    last = parts[-1] if parts else ''
    vk = VK.get(last) or (ord(last.upper()) if len(last) == 1 and last.isalnum() else None)
    if vk is None or len(mods) != len(parts) - 1:
        return None
    return [_key(m) for m in mods] + [_key(vk), _key(vk, True)] + [_key(m, True) for m in reversed(mods)]


def perform(a):
    """Run one approved action. Returns (ok, message)."""
    d = a.get('do')
    if d in ('click', 'double', 'right', 'move'):
        if not user32.SetCursorPos(int(a['x']), int(a['y'])):
            return False, 'Windows refused to move the pointer'
        if d == 'click': _send(_mouse(0x0002), _mouse(0x0004))
        elif d == 'right': _send(_mouse(0x0008), _mouse(0x0010))
        elif d == 'double':
            _send(_mouse(0x0002), _mouse(0x0004)); time.sleep(0.08); _send(_mouse(0x0002), _mouse(0x0004))
        return True, 'done'
    if d == 'type':
        for ch in str(a.get('text') or ''):
            if ord(ch) > 0xFFFF:
                b = ch.encode('utf-16-le'); units = [int.from_bytes(b[i:i + 2], 'little') for i in (0, 2)]
                _send(*[INPUT(type=1, u=_U(ki=KEYBDINPUT(wVk=0, wScan=u, dwFlags=0x0004, time=0, dwExtraInfo=0))) for u in units])
                _send(*[INPUT(type=1, u=_U(ki=KEYBDINPUT(wVk=0, wScan=u, dwFlags=0x0006, time=0, dwExtraInfo=0))) for u in units])
            else:
                _send(_unicode(ch), _unicode(ch, True))
            time.sleep(0.012)
        return True, 'done'
    if d == 'key':
        seq = key_combo(a.get('combo'))
        if not seq: return False, 'unknown key'
        _send(*seq); return True, 'done'
    if d == 'scroll':
        n = max(1, min(50, int(a.get('n') or 1)))
        for _ in range(n):
            _send(_mouse(0x0800, 120 if a.get('dir') == 'up' else -120)); time.sleep(0.04)
        return True, 'done'
    return False, 'Windows input cannot do that action'


class BITMAPINFOHEADER(ctypes.Structure):
    _fields_ = [('biSize', wintypes.DWORD), ('biWidth', wintypes.LONG), ('biHeight', wintypes.LONG), ('biPlanes', wintypes.WORD), ('biBitCount', wintypes.WORD),
                ('biCompression', wintypes.DWORD), ('biSizeImage', wintypes.DWORD), ('biXPelsPerMeter', wintypes.LONG), ('biYPelsPerMeter', wintypes.LONG),
                ('biClrUsed', wintypes.DWORD), ('biClrImportant', wintypes.DWORD)]


def screenshot(out, active=False):
    """Whole virtual desktop (or the active window) to a PNG file. Works from any thread."""
    from PyQt6.QtGui import QImage
    if active:
        r = wintypes.RECT()
        hwnd = user32.GetForegroundWindow()
        if not hwnd or not user32.GetWindowRect(hwnd, ctypes.byref(r)):
            raise RuntimeError('there is no active window to capture')
        x, y, w, h = r.left, r.top, r.right - r.left, r.bottom - r.top
    else:
        x, y, w, h = (user32.GetSystemMetrics(i) for i in (76, 77, 78, 79))
    if w <= 0 or h <= 0:
        raise RuntimeError('the screen has no size')
    sdc = user32.GetDC(None); mdc = gdi32.CreateCompatibleDC(sdc); bmp = gdi32.CreateCompatibleBitmap(sdc, w, h)
    try:
        old = gdi32.SelectObject(mdc, bmp)
        if not gdi32.BitBlt(mdc, 0, 0, w, h, sdc, x, y, 0x00CC0020 | 0x40000000):
            raise RuntimeError('Windows refused the screen capture')
        bi = BITMAPINFOHEADER(biSize=ctypes.sizeof(BITMAPINFOHEADER), biWidth=w, biHeight=-h, biPlanes=1, biBitCount=32, biCompression=0)
        buf = ctypes.create_string_buffer(w * h * 4)
        if gdi32.GetDIBits(mdc, bmp, 0, h, buf, ctypes.byref(bi), 0) != h:
            raise RuntimeError('Windows did not return the picture')
        gdi32.SelectObject(mdc, old)
        img = QImage(buf.raw, w, h, w * 4, QImage.Format.Format_RGB32).copy()
        if not img.save(out, 'PNG'):
            raise RuntimeError('could not save the screenshot')
    finally:
        gdi32.DeleteObject(bmp); gdi32.DeleteDC(mdc); user32.ReleaseDC(None, sdc)
    return out


def elevated():
    try:
        return bool(ctypes.windll.shell32.IsUserAnAdmin())
    except Exception:
        return False
