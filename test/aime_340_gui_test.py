# AIME 3.4.0 GUI: design rules, Why it's free, job controls, themes.
import os, sys
os.environ.setdefault('QT_QPA_PLATFORM', 'offscreen')
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, '..', 'desktop'))
from PyQt6.QtWidgets import QApplication
import aime_gui
app = QApplication([]); aime_gui.DISP = aime_gui.Dispatcher()
w = aime_gui.Main(); w.resize(1440, 900); w.show()
app.processEvents()
src = open(os.path.join(HERE, '..', 'desktop', 'aime_gui.py'), encoding='utf-8').read()
assert 'Donate' not in src and 'donate' not in src, 'public GUI still says Donate'
assert "Why it's free" in src and 'why-its-free.html' in src
assert 'Thank you for your purchase!' in src
print('PASS public build uses Why it\'s free; Store thank-you text is present for the Store build')

w.goto('chat'); app.processEvents()
w.jobs = []; w.update_planbar(); app.processEvents()
assert not w.b_stop.isVisible() and not w.b_status.isVisible(), 'Status/Stop visible with no job'
assert not w.b_go.isVisible() and not w.b_dl.isVisible()
print('PASS no active job hides Status, Stop, Go and Download')
w.jobs = [{'id': 'abcdef1234', 'status': 'running'}]; w.update_planbar(); app.processEvents()
assert w.b_stop.isVisible() and w.b_status.isVisible()
print('PASS a running job shows Status and Stop')
assert w.b_send.property('primary') == 'true'
assert w.jv and w.jv.shell and not w.c_newchat.isVisible()
assert w.jv.shell.b_newchat.property('outline') == 'true'
print('PASS Send is the filled primary; sidebar New chat is outline')
for b in (w.jv.shell.b_mic, w.jv.shell.b_stop, w.jv.shell.b_spk, w.jv.shell.b_mini):
    assert b.accessibleName() and b.toolTip(), b.kind
print('PASS icon buttons have accessible names and tooltips')
assert w.info_rail is not None
print('PASS right info panel exists')
from jarvis import theme
assert 'AIME Light' in theme.PRESETS and 'AIME Dark' in theme.PRESETS
print('PASS light and dark themes exist')
print('aime_340_gui_test ok')
