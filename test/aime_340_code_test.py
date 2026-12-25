# AIME 3.4.0: chat code keeps its exact whitespace on screen and when copied; user bubble and sidebar labels.
import os, sys, time
os.environ.setdefault('QT_QPA_PLATFORM', 'offscreen')
os.environ.setdefault('AIME_GUI_NOSINGLE', '1')
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, '..', 'desktop'))
from PyQt6.QtWidgets import QApplication
import aime_gui
app = QApplication([]); aime_gui.DISP = aime_gui.Dispatcher()
w = aime_gui.Main(); w.resize(1440, 900); w.show(); app.processEvents()
F = '```'
code = ['import csv', 'from collections import defaultdict', '', 'totals = defaultdict(float)', 'with open("rain.csv", newline="") as fh:',
        '    for row in csv.DictReader(fh):', '        totals[row["date"][:7]] += float(row["inches"])', 'for month in sorted(totals):',
        '    print(month, round(totals[month], 1))', 'x = 1   ']
w.goto('chat')
for width in (1440, 1280, 768, 375, 320):
    w.resize(width, 800); app.processEvents()
    w.turns = [{'role': 'user', 'text': 'go', 'at': time.time()},
               {'role': 'assistant', 'text': 'Done. Use `monthly_rain.py`.\n\n' + F + 'python\n' + '\n'.join(code) + '\n' + F, 'at': time.time()}]
    w._render(); app.processEvents()
    lines = w.view.toPlainText().split('\n')
    start = lines.index('Code') + 1
    got = lines[start:start + len(code)]
    assert got == code, (width, got)
    w.view.selectAll(); w.view.copy()
    clip = QApplication.clipboard().text().split('\n')
    s2 = clip.index('Code') + 1
    assert clip[s2:s2 + len(code)] == code, (width, 'copy', clip[s2:s2 + len(code)])
    assert '\u00a0' not in ''.join(clip[s2:s2 + len(code)]), 'no-break spaces in copied code'
print('PASS code blocks keep leading indentation, blank lines and trailing spaces on screen and when copied, at 1440/1280/768/375/320')

w.resize(1440, 900); app.processEvents()
sh = w.jv.shell
def labels():
    return [sh.nav.item(i).text() for i in range(sh.nav.count())]
for key in ('settings', 'models', 'tools', 'chat', 'about', 'chat'):
    w.goto(key); app.processEvents()
    sh.set_badge('chat', ''); sh.set_badge('tools', '')
    lab = labels()
    assert 'Home' in lab and 'Local AI' in lab and 'HOME' not in lab and 'Local Ai' not in lab, (key, lab)
sh.set_badge('chat', '  x'); sh.set_badge('tools', '  2')
lab = labels()
assert lab[0].startswith('Home') and 'Local AI' in ' '.join(lab) and 'HOME' not in lab and 'Local Ai' not in lab, lab
print('PASS sidebar reads Home and Local AI after navigation and badge refresh')
