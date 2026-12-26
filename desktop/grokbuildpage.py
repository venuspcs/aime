"""AIME 3.5.0 (private): Code page. Runs the Grok Build coding agent on a chosen project with AIME's local models.

Everything stays on this computer: Grok Build talks only to AIME on 127.0.0.1 and works only inside the
selected project folder. The page shows streaming output, tool calls and diffs, and Stop ends a run."""
import json
from PyQt6.QtCore import Qt, QTimer
from PyQt6.QtGui import QFont
from PyQt6.QtWidgets import (QWidget, QVBoxLayout, QHBoxLayout, QFormLayout, QComboBox, QPlainTextEdit, QPushButton,
                             QLabel, QTabWidget)
from sectionresize import scroll_vertical


HIDDEN_PROTOCOL_TYPES = ('available_commands',)


def is_protocol_noise(ev):
    """3.5.0 private: grok-build sends available_commands protocol lines (sometimes twice).
    They are not output for the user, so the Output pane leaves them out."""
    if not isinstance(ev, dict):
        return False
    if str(ev.get('type') or '') in HIDDEN_PROTOCOL_TYPES:
        return True
    text = ev.get('text')
    if isinstance(text, str) and 'available_commands' in text:
        s = text.strip()
        if s.startswith('{'):
            try:
                obj = json.loads(s)
            except ValueError:
                compact = ''.join(s.split())
                return any(('"type":"%s"' % t) in compact for t in HIDDEN_PROTOCOL_TYPES)
            return isinstance(obj, dict) and str(obj.get('type') or '') in HIDDEN_PROTOCOL_TYPES
    return False


def format_event(ev):
    t = ev.get('type')
    if t == 'tool_call':
        inp = ev.get('input')
        detail = ''
        if isinstance(inp, dict):
            detail = inp.get('path') or inp.get('file_path') or inp.get('command') or inp.get('pattern') or ''
            if not detail:
                detail = json.dumps(inp)[:300]
        elif inp is not None:
            detail = str(inp)[:300]
        return '🔧 Tool call: %s %s' % (ev.get('tool') or ev.get('title') or '', detail)
    if t == 'tool_result':
        out = ev.get('output')
        text = out if isinstance(out, str) else (json.dumps(out)[:600] if out is not None else '')
        return '   ↳ %s %s' % (ev.get('status') or 'result', text)
    if t == 'thought':
        return '💭 ' + str(ev.get('text') or '')
    if t == 'diff':
        return '📝 %s (%s)\n%s' % (ev.get('file'), ev.get('kind'), ev.get('text') or '')
    if t == 'stderr':
        return '· ' + str(ev.get('text') or '')
    if t == 'error':
        return '⚠️ ' + str(ev.get('text') or '')
    icon = {'info': 'ℹ️', 'status': '✅', 'end': '🏁'}.get(t, '')
    return (icon + ' ' if icon else '') + str(ev.get('text') or '')


class GrokBuildPage(QWidget):
    def __init__(self, app, http, bg):
        super().__init__()
        self.app, self.http, self.bg = app, http, bg
        self.run_id = None
        self.since = 0
        self.running = False
        body = QWidget(); v = QVBoxLayout(body); v.setSpacing(12); v.setContentsMargins(16, 16, 16, 16)
        outer = QVBoxLayout(self); outer.setContentsMargins(0, 0, 0, 0); outer.addWidget(scroll_vertical(body))
        form_host = QWidget(); form = QFormLayout(form_host); form.setFieldGrowthPolicy(QFormLayout.FieldGrowthPolicy.AllNonFixedFieldsGrow)
        form.setHorizontalSpacing(12); form.setVerticalSpacing(8)
        self.project = QComboBox(); self.project.setAccessibleName('Project folder')
        self.model = QComboBox(); self.model.setAccessibleName('Local model')
        form.addRow('Project', self.project); form.addRow('Model', self.model)
        v.addWidget(form_host)
        lab = QLabel('Task'); v.addWidget(lab)
        self.task = QPlainTextEdit(); self.task.setPlaceholderText('For example: add a function that reverses a string to util.py, and a test for it.')
        self.task.setAccessibleName('Task for the coding agent'); self.task.setMinimumHeight(96); self.task.setMaximumHeight(180)
        lab.setBuddy(self.task); v.addWidget(self.task)
        row = QHBoxLayout(); row.setSpacing(8)
        self.run_btn = QPushButton('Run coding agent'); self.run_btn.setDefault(True); self.run_btn.setProperty('primary', 'true')
        self.stop_btn = QPushButton('Stop'); self.stop_btn.setEnabled(False); self.stop_btn.setToolTip('Stop the running coding agent')
        self.clear_btn = QPushButton('Clear output')
        for b in (self.run_btn, self.stop_btn, self.clear_btn):
            b.setMinimumHeight(36); row.addWidget(b)
        row.addStretch(1); v.addLayout(row)
        self.state = QLabel('Ready.'); self.state.setWordWrap(True); self.state.setAccessibleName('Coding agent status'); v.addWidget(self.state)
        self.views = QTabWidget()
        mono = QFont('monospace', 10)
        self.out = QPlainTextEdit(); self.out.setReadOnly(True); self.out.setFont(mono); self.out.setAccessibleName('Coding agent output')
        self.tools = QPlainTextEdit(); self.tools.setReadOnly(True); self.tools.setFont(mono); self.tools.setAccessibleName('Tool calls')
        self.diffs = QPlainTextEdit(); self.diffs.setReadOnly(True); self.diffs.setFont(mono); self.diffs.setAccessibleName('File changes')
        for w, name in ((self.out, 'Output'), (self.tools, 'Tool calls'), (self.diffs, 'Changes')):
            w.setMinimumHeight(260); self.views.addTab(w, name)
        v.addWidget(self.views, 1)
        self.note = QLabel('Grok Build is open source under the Apache 2.0 license. AIME keeps it offline: no cloud account and no API key.')
        self.note.setWordWrap(True); v.addWidget(self.note)
        self.run_btn.clicked.connect(self.start); self.stop_btn.clicked.connect(self.stop); self.clear_btn.clicked.connect(self.clear)
        self.timer = QTimer(self); self.timer.setInterval(700); self.timer.timeout.connect(self.poll)
        self.refresh()

    def refresh(self):
        if not getattr(self.app, 'projects', None) and not getattr(self, '_loading', False) and not getattr(self, '_loaded', False):
            self._loading = True
            def got(res, e):
                self._loading = False; self._loaded = True
                if isinstance(res, dict):
                    if res.get('projects'): self.app.projects = [p for p in res['projects'] if isinstance(p, dict)]
                    if res.get('models'): self.app.models = [m for m in res['models'] if isinstance(m, dict)]
                    self.refresh()
            self.bg(lambda: {'projects': self.http('GET', '/api/projects', None, timeout=10), 'models': self.http('GET', '/api/models', None, timeout=20)}, got)
        names = [p.get('name') for p in getattr(self.app, 'projects', []) if isinstance(p, dict) and p.get('name')]
        cur = self.project.currentText()
        if [self.project.itemText(i) for i in range(self.project.count())] != names:
            self.project.blockSignals(True); self.project.clear(); self.project.addItems(names)
            if cur in names: self.project.setCurrentText(cur)
            self.project.blockSignals(False)
        models = []
        for m in getattr(self.app, 'models', []):
            if isinstance(m, dict) and m.get('model') and not str(m.get('provider', '')).startswith('peer:'):
                models.append(f"{m.get('provider') or 'ollama'}/{m.get('model')}")
            elif isinstance(m, str) and not m.startswith('peer:'):
                models.append(m)
        curm = self.model.currentText()
        want = ['Project default'] + models
        if [self.model.itemText(i) for i in range(self.model.count())] != want:
            self.model.clear(); self.model.addItems(want)
            if curm in want: self.model.setCurrentText(curm)

    def showEvent(self, ev):
        super().showEvent(ev); self.refresh()

    def clear(self):
        for w in (self.out, self.tools, self.diffs): w.clear()

    def start(self):
        self.refresh()
        proj = self.project.currentText()
        task = self.task.toPlainText().strip()
        if not proj:
            self.state.setText('Create a project on the Projects page first, then pick it here.'); return
        if not task:
            self.state.setText('Write what the coding agent should do, then choose Run coding agent.'); self.task.setFocus(); return
        payload = {'project': proj, 'task': task}
        choice = self.model.currentText()
        if choice and choice != 'Project default' and '/' in choice:
            prov, mod = choice.split('/', 1); payload['model'] = {'provider': prov, 'model': mod}
        self.run_btn.setEnabled(False); self.state.setText('Starting Grok Build in %s…' % proj)
        def done(r, e):
            if e or not isinstance(r, dict) or r.get('error'):
                self.run_btn.setEnabled(True)
                self.state.setText('Could not start: %s' % (e or (r or {}).get('error') or 'unknown error')); return
            self.run_id = r['id']; self.since = 0; self.running = True
            self.stop_btn.setEnabled(True)
            self.state.setText('Running Grok Build with %s in %s.' % (r.get('model'), proj))
            self.timer.start()
        self.bg(lambda: self.http('POST', '/api/grokbuild/start', payload, timeout=60), done)

    def stop(self):
        if not self.run_id: return
        self.stop_btn.setEnabled(False); self.state.setText('Stopping…')
        rid = self.run_id
        self.bg(lambda: self.http('POST', '/api/grokbuild/cancel', {'id': rid}, timeout=10), lambda r, e: None)

    def poll(self):
        if not self.run_id or getattr(self, '_polling', False): return
        self._polling = True
        rid, since = self.run_id, self.since
        def done(r, e):
            self._polling = False
            if e or not isinstance(r, dict) or r.get('error'): return
            for ev in r.get('events') or []:
                if is_protocol_noise(ev):
                    continue
                line = format_event(ev)
                if ev.get('type') in ('tool_call', 'tool_result'):
                    self.tools.appendPlainText(line)
                if ev.get('type') == 'diff':
                    self.diffs.appendPlainText(line)
                self.out.appendPlainText(line)
            self.since = int(r.get('next') or self.since)
            if r.get('status') != 'running':
                self.timer.stop(); self.running = False
                self.run_btn.setEnabled(True); self.stop_btn.setEnabled(False)
                changes = r.get('changes') or []
                words = {'done': 'Finished', 'cancelled': 'Stopped', 'failed': 'Stopped with an error'}.get(r.get('status'), r.get('status'))
                files = ', '.join('%s (%s)' % (c.get('file'), c.get('kind')) for c in changes) or 'no files changed'
                self.state.setText('%s. Changes: %s.' % (words, files))
                if changes: self.views.setCurrentWidget(self.diffs)
        self.bg(lambda: self.http('GET', '/api/grokbuild/run?id=%s&since=%d' % (rid, since), None, timeout=10), done)
