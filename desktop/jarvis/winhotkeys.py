"""AIME 3.1.0 for Windows: global hotkeys with RegisterHotKey (no D-Bus or KWin on Windows).
Same interface as hotkeys.Hotkeys. Windows delivers WM_HOTKEY only to this process's own thread, so no other program
or account can trigger AIME through it. Keys Windows keeps for itself (Win+Space, Win+L...) are reported as conflicts."""
import ctypes
from ctypes import wintypes
from PyQt6.QtCore import QAbstractNativeEventFilter, QCoreApplication, QObject, Qt, pyqtSignal
from PyQt6.QtGui import QKeySequence

WM_HOTKEY = 0x0312
_MODS = ((Qt.KeyboardModifier.AltModifier, 0x1), (Qt.KeyboardModifier.ControlModifier, 0x2), (Qt.KeyboardModifier.ShiftModifier, 0x4), (Qt.KeyboardModifier.MetaModifier, 0x8))
_KEYS = {Qt.Key.Key_Space: 0x20, Qt.Key.Key_Return: 0x0D, Qt.Key.Key_Enter: 0x0D, Qt.Key.Key_Tab: 0x09, Qt.Key.Key_Escape: 0x1B, Qt.Key.Key_Backspace: 0x08,
         Qt.Key.Key_Insert: 0x2D, Qt.Key.Key_Delete: 0x2E, Qt.Key.Key_Home: 0x24, Qt.Key.Key_End: 0x23, Qt.Key.Key_PageUp: 0x21, Qt.Key.Key_PageDown: 0x22,
         Qt.Key.Key_Left: 0x25, Qt.Key.Key_Up: 0x26, Qt.Key.Key_Right: 0x27, Qt.Key.Key_Down: 0x28, Qt.Key.Key_Pause: 0x13}


def parse(seq):
    """'Ctrl+Alt+Space' -> (MOD_CONTROL|MOD_ALT, VK_SPACE), or None."""
    ks = QKeySequence(seq or '')
    if not ks.count():
        return None
    kc = ks[0]; key = kc.key(); mods = kc.keyboardModifiers()
    m = 0x4000   # MOD_NOREPEAT
    for qm, wm in _MODS:
        if mods & qm: m |= wm
    k = int(key.value) if hasattr(key, 'value') else int(key)
    if Qt.Key.Key_A.value <= k <= Qt.Key.Key_Z.value or Qt.Key.Key_0.value <= k <= Qt.Key.Key_9.value: vk = k
    elif Qt.Key.Key_F1.value <= k <= Qt.Key.Key_F24.value: vk = 0x70 + (k - Qt.Key.Key_F1.value)
    else: vk = _KEYS.get(key)
    return (m, vk) if vk else None


class _Filter(QAbstractNativeEventFilter):
    def __init__(self, owner):
        super().__init__(); self.owner = owner

    def nativeEventFilter(self, etype, message):
        try:
            if etype == b'windows_generic_MSG':
                msg = wintypes.MSG.from_address(int(message))
                if msg.message == WM_HOTKEY and msg.hWnd is None:
                    self.owner._fire(int(msg.wParam))
        except Exception:
            pass
        return False, 0


class Hotkeys(QObject):
    talk = pyqtSignal(); textbox = pyqtSignal(); eyes = pyqtSignal()
    BASE = 0xA1E0

    def __init__(self, parent=None):
        super().__init__(parent); self.registered = False; self.loaded = False; self.script_names = []
        self.ids = {}; self.error = ''; self.conflicts = []
        self._filter = _Filter(self); QCoreApplication.instance().installNativeEventFilter(self._filter)

    def toggleListen(self): self.talk.emit()

    def showTextBox(self): self.textbox.emit()

    def activateEyes(self): self.eyes.emit()

    def _fire(self, hid):
        sig = self.ids.get(hid)
        if sig is not None: sig.emit()

    def start(self, talk_seq, text_seq, eyes_seq=''):
        self._unregister(); self.conflicts = []
        user32 = ctypes.windll.user32
        for i, (seq, sig) in enumerate(((talk_seq, self.talk), (text_seq, self.textbox), (eyes_seq, self.eyes))):
            if not seq: continue
            p = parse(seq)
            if not p: self.conflicts.append(f'{seq} cannot be a Windows hotkey'); continue
            hid = self.BASE + i
            if user32.RegisterHotKey(None, hid, p[0], p[1]): self.ids[hid] = sig
            else: self.conflicts.append(f'{seq} is already used by Windows or another program')
        self.loaded = bool(self.ids); self.registered = self.loaded
        self.error = '' if self.loaded else 'Windows did not accept any of the hotkeys'
        return self.loaded

    def _unregister(self):
        for hid in list(self.ids):
            try: ctypes.windll.user32.UnregisterHotKey(None, hid)
            except Exception: pass
        self.ids = {}

    def stop(self):
        self._unregister(); self.loaded = False; self.registered = False
        try: QCoreApplication.instance().removeNativeEventFilter(self._filter)
        except Exception: pass
