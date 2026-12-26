"""AIME 3.4.0: give every page the concept header, one margin, quiet resize grips and real empty states."""
from PyQt6.QtCore import Qt, QObject, QEvent, QTimer
from PyQt6.QtWidgets import (QCheckBox, QFrame, QHBoxLayout, QHeaderView, QLabel, QPushButton,
                             QSizePolicy, QTableWidget, QVBoxLayout, QWidget)

LEADS = {
    'about': 'What AIME is, which version runs here, and where to read why it is free.',
    'bots': 'Bots AIME can talk to on this computer.',
    'hardware': 'The processor, memory, graphics and drives AIME sees on this computer.',
    'code': 'Grok Build coding agent on local models, working only inside the project you pick.',
    'jobs': 'Coding jobs, with live progress and the log for the selected job.',
    'library': 'Music, videos, ebooks, ZIM libraries, notes and maps stored on this computer.',
    'tools': 'Local models and tools installed on this computer.',
    'memory': 'Notes AIME remembers, and questions asked recently.',
    'models': 'Models installed here, where they live, and what each one is good for.',
    'peers': 'Other AIME computers on this network. Nothing is trusted until both sides add each other.',
    'projects': 'Projects AIME works in. Each project keeps its own files.',
    'settings': 'Look, voice, storage, updates and the local service.',
}
TITLES = {
    'about': 'About', 'bots': 'Bots', 'code': 'Code', 'hardware': 'Hardware', 'jobs': 'Jobs', 'library': 'Library',
    'tools': 'Local AI', 'memory': 'Memory', 'models': 'Models', 'peers': 'Peers', 'projects': 'Projects',
    'settings': 'Settings',
}


def _page_widget(main, key):
    shell = main.jv.shell if (getattr(main, 'jv', None) and main.jv.shell) else None
    if shell is None:
        return None
    n = 0
    for k in shell.keys:
        if k == key:
            return shell.stack.widget(n)
        if k != '__divider__':
            n += 1
    return None


def _content_layout(page):
    lay = page.layout()
    if lay is None:
        return None
    # Library wraps its content in a scroll area.
    if hasattr(page, 'widget') and page.widget() is not None and page.widget().layout() is not None:
        return page.widget().layout()
    if lay.count() >= 1 and lay.itemAt(0).widget() is not None:
        inner = lay.itemAt(0).widget()
        if hasattr(inner, 'widget') and inner.widget() is not None and inner.widget().layout() is not None:
            return inner.widget().layout()
    return lay


def _header(title, lead):
    box = QWidget(); box.setObjectName('pageHeader'); box.setSizePolicy(QSizePolicy.Policy.Preferred, QSizePolicy.Policy.Maximum)
    v = QVBoxLayout(box); v.setContentsMargins(0, 0, 0, 8); v.setSpacing(4)
    t = QLabel(title); t.setObjectName('pageTitle')
    d = QLabel(lead); d.setObjectName('pageLead'); d.setWordWrap(True)
    v.addWidget(t); v.addWidget(d)
    return box


def _empty(text, button_text, slot):
    box = QFrame(); box.setObjectName('emptyState'); box.setSizePolicy(QSizePolicy.Policy.Preferred, QSizePolicy.Policy.Maximum)
    v = QVBoxLayout(box); v.setContentsMargins(24, 20, 24, 20); v.setSpacing(12)
    lab = QLabel(text); lab.setAlignment(Qt.AlignmentFlag.AlignCenter); lab.setWordWrap(True); lab.setObjectName('pageLead')
    v.addWidget(lab)
    if button_text and slot:
        b = QPushButton(button_text); b.setProperty('outline', 'true')
        b.clicked.connect(slot)
        row = QHBoxLayout(); row.addStretch(1); row.addWidget(b); row.addStretch(1)
        v.addLayout(row)
    return box


def _align_table(table, numeric_headers):
    table.setShowGrid(False)
    table.verticalHeader().setDefaultSectionSize(36)
    for c in range(table.columnCount()):
        item = table.horizontalHeaderItem(c)
        name = item.text() if item else ''
        if name in numeric_headers:
            item.setTextAlignment(Qt.AlignmentFlag.AlignRight | Qt.AlignmentFlag.AlignVCenter)
        else:
            if item:
                item.setTextAlignment(Qt.AlignmentFlag.AlignLeft | Qt.AlignmentFlag.AlignVCenter)
    for r in range(table.rowCount()):
        for c in range(table.columnCount()):
            it = table.item(r, c)
            if it is None:
                continue
            head = table.horizontalHeaderItem(c)
            name = head.text() if head else ''
            if name in numeric_headers:
                it.setTextAlignment(Qt.AlignmentFlag.AlignRight | Qt.AlignmentFlag.AlignVCenter)
            else:
                it.setTextAlignment(Qt.AlignmentFlag.AlignLeft | Qt.AlignmentFlag.AlignVCenter)


def polish(main):
    if getattr(main, '_polished34', False):
        return
    main._polished34 = True
    fix_wrapped_heights(main)
    _wh_timer = QTimer(main); _wh_timer.timeout.connect(lambda: fix_wrapped_heights(main)); _wh_timer.start(1500); main._wh_timer34 = _wh_timer
    shell = main.jv.shell if (getattr(main, 'jv', None) and main.jv.shell) else None
    if shell is None:
        return
    for key in TITLES:
        page = _page_widget(main, key)
        if page is None:
            continue
        if hasattr(page, 'widget') and page.widget() is not None:
            page = page.widget()
        lay = _content_layout(page)
        if lay is None:
            continue
        lay.setContentsMargins(24, 20, 24, 20)
        lay.setSpacing(12)
        # Replace an all-caps heading label if the page starts with one.
        first = lay.itemAt(0).widget() if lay.count() else None
        if isinstance(first, QLabel) and first.text().strip().upper() == TITLES[key].upper() and len(first.text().strip()) < 24:
            first.hide(); first.setMaximumHeight(0)
        lay.insertWidget(0, _header(TITLES[key], LEADS[key]))

    models = getattr(main.jv, 'models_page', None)
    if models is not None:
        models.remove_b.setProperty('destructive', 'true')
        models.remove_b.setEnabled(False)
        models.remove_b.setSizePolicy(QSizePolicy.Policy.Fixed, QSizePolicy.Policy.Fixed)
        lay = models.layout()
        empty = _empty('No models are installed yet.', 'Open Local AI', lambda: main.goto('tools'))
        lay.insertWidget(lay.indexOf(models.models_section), empty)
        models._empty34 = empty

        def sync_models():
            try:
                none = models.t.rowCount() == 0
                models._empty34.setVisible(none)
                models.models_section.setVisible(not none)
                models.remove_b.setVisible(not none)   # nothing to uninstall while the list is empty
                picked = models._selected()
                models.remove_b.setEnabled(bool(picked))
                _align_table(models.t, {'Size'})
            except Exception:
                pass
        models._sync34 = sync_models
        timer = QTimer(models); timer.timeout.connect(sync_models); timer.start(800); models._timer34 = timer
        sync_models()

    lib = getattr(main, 'library_page', None)
    if lib is not None:
        _regroup_library(lib)
        lay = _content_layout(lib)
        empty = _empty('Nothing is in the library yet.', 'Add folder…', lib.add_folder)
        lay.insertWidget(lay.indexOf(lib.table_section), empty)
        lib._empty34 = empty

        def sync_lib():
            try:
                empty_now = lib.table.rowCount() == 0
                lib._empty34.setVisible(empty_now)
                lib.table_section.setVisible(not empty_now)
                _align_table(lib.table, {'Size'})
            except Exception:
                pass
        timer = QTimer(lib); timer.timeout.connect(sync_lib); timer.start(1000); lib._timer34 = timer
        sync_lib()

    pt = getattr(main, 'pt', None)
    if isinstance(pt, QTableWidget):
        def sync_peers():
            _align_table(pt, {'Free RAM', 'Free VRAM', 'Models', 'Busy', 'Load'})
        timer = QTimer(pt); timer.timeout.connect(sync_peers); timer.start(1500)
        sync_peers()


def _regroup_library(lib):
    """Search on its own row so the box is not cut off; actions grouped on the next row."""
    q = lib.q
    q.setMinimumWidth(280)
    q.setPlaceholderText('Search the library')
    parent_layout = q.parentWidget().layout() if q.parentWidget() else None
    # Find the toolbar row that holds the search box.
    lay = _content_layout(lib)
    row = None
    for i in range(lay.count()):
        item = lay.itemAt(i)
        if item.layout() is not None and item.layout().indexOf(q) >= 0:
            row = item.layout(); at = i; break
    if row is None:
        return
    widgets = []
    while row.count():
        it = row.takeAt(0)
        if it.widget():
            widgets.append(it.widget())
    search_row = QHBoxLayout(); search_row.setSpacing(8)
    action_row = QHBoxLayout(); action_row.setSpacing(8)
    for w in widgets:
        if w in (lib.q, lib.kind) or (isinstance(w, QPushButton) and w.text() == 'Search') or w is getattr(lib, 'meaning', None):
            search_row.addWidget(w)
        else:
            action_row.addWidget(w)
    search_row.addStretch(1)
    action_row.addStretch(1)
    lib.q.setSizePolicy(QSizePolicy.Policy.Expanding, QSizePolicy.Policy.Fixed)
    lay.insertLayout(at, search_row)
    lay.insertLayout(at + 1, action_row)


class _WrapHeight(QObject):
    """Keeps a word-wrapped label (horizontal policy Ignored) at the height its text needs for its real width."""
    def eventFilter(self, obj, ev):
        if ev.type() in (QEvent.Type.Resize, QEvent.Type.Show, QEvent.Type.LayoutRequest):
            try:
                if obj.wordWrap() and obj.width() > 0:
                    h = obj.heightForWidth(obj.width())
                    if h > 0 and obj.maximumHeight() != h:
                        obj.setMaximumHeight(h)
            except RuntimeError:
                pass
        return False


def fix_wrapped_heights(root):
    """3.4.0: wrapped checkbox labels in settings reported a tall size hint (computed at a tiny width), which made rows uneven."""
    from PyQt6.QtWidgets import QLabel, QSizePolicy
    keeper = getattr(root, '_wrapheight34', None)
    if keeper is None:
        keeper = _WrapHeight(root); root._wrapheight34 = keeper
    for lab in root.findChildren(QLabel):
        if lab.wordWrap() and lab.sizePolicy().horizontalPolicy() == QSizePolicy.Policy.Ignored and not getattr(lab, '_wh34', False):
            lab._wh34 = True
            lab.installEventFilter(keeper)
            if lab.width() > 0:
                h = lab.heightForWidth(lab.width())
                if h > 0:
                    lab.setMaximumHeight(h)


def _wrap_words(text, fm, avail):
    words = text.split(' ')
    lines, cur = [], ''
    for word in words:
        trial = word if not cur else cur + ' ' + word
        if cur and fm.horizontalAdvance(trial) > avail:
            lines.append(cur); cur = word
        else:
            cur = trial
    if cur:
        lines.append(cur)
    return '\n'.join(lines)


def fit_narrow(main):
    """3.4.0: on narrow windows, long checkbox, button and label texts wrap onto more lines instead of forcing sideways scrolling."""
    from PyQt6.QtWidgets import QCheckBox, QPushButton, QLabel, QRadioButton, QToolButton, QScrollArea
    from PyQt6.QtGui import QFontMetrics
    narrow = main.width() < 900
    widgets = list(main.findChildren(QCheckBox)) + list(main.findChildren(QPushButton)) + list(main.findChildren(QRadioButton))
    for wdg in widgets:
        if isinstance(wdg, QToolButton):
            continue
        orig = wdg.property('aimeText34')
        if orig is None:
            orig = wdg.text()
            if not orig or '\n' in orig:
                continue
            wdg.setProperty('aimeText34', orig)
        if not narrow:
            if wdg.text() != orig:
                wdg.setText(orig)
            continue
        fm = QFontMetrics(wdg.font())
        extra = 44 if isinstance(wdg, (QCheckBox, QRadioButton)) else 40
        avail = max(80, main.width() - 120 - extra)
        new = _wrap_words(orig.replace('&', '&') if isinstance(wdg, QPushButton) else orig, fm, avail) if fm.horizontalAdvance(orig) > avail else orig
        if wdg.text() != new:
            wdg.setText(new)
    for lab in main.findChildren(QLabel):
        orig = lab.property('aimeText34')
        if orig is None:
            if lab.wordWrap() or not lab.text() or '\n' in lab.text() or lab.text().startswith('<'):
                continue
            orig = lab.text()
            lab.setProperty('aimeText34', orig)
        if not narrow:
            if lab.text() != orig:
                lab.setText(orig)
            continue
        fm = QFontMetrics(lab.font())
        avail = max(80, main.width() - 64)
        new = _wrap_words(orig, fm, avail) if fm.horizontalAdvance(orig) > avail else orig
        if lab.text() != new:
            lab.setText(new)


def stack_narrow(main):
    """3.4.0: rows of controls that cannot fit a narrow window stack vertically, and go back to a row on wide windows."""
    from PyQt6.QtWidgets import QWidget, QHBoxLayout, QBoxLayout, QLabel
    narrow = main.width() < 900
    limit = max(160, main.width() - 80)
    layouts = []
    def collect(lay):
        for i in range(lay.count()):
            sub = lay.itemAt(i).layout()
            if sub is not None:
                layouts.append(sub); collect(sub)
            kid = lay.itemAt(i).widget()
            if kid is not None and kid.layout() is not None and kid.layout() not in layouts:
                layouts.append(kid.layout()); collect(kid.layout())
    for holder in [main] + main.findChildren(QWidget):
        if holder.layout() is not None and holder.layout() not in layouts:
            layouts.append(holder.layout()); collect(holder.layout())
    for lay in layouts:
        if not isinstance(lay, QBoxLayout):
            continue
        orig = lay.property('aimeDir34')
        if orig is None:
            lay.setProperty('aimeDir34', int(lay.direction().value))
            orig = int(lay.direction().value)
        if not narrow:
            if int(lay.direction().value) != orig:
                lay.setDirection(QBoxLayout.Direction(orig))
            continue
        if lay.minimumSize().width() > limit and lay.count() > 1:
            lay.setDirection(QBoxLayout.Direction.TopToBottom)
    for lab in main.findChildren(QLabel):
        if lab.property('aimeWrap34') is None and not lab.wordWrap() and lab.text() and not lab.text().startswith('<'):
            from PyQt6.QtGui import QFontMetrics
            if QFontMetrics(lab.font()).horizontalAdvance(lab.text()) > 260:
                lab.setProperty('aimeWrap34', True)
                lab.setWordWrap(True)


def titles_narrow(main):
    """3.4.0: long group titles wrap on narrow windows so the page does not scroll sideways."""
    from PyQt6.QtWidgets import QGroupBox
    from PyQt6.QtGui import QFontMetrics
    narrow = main.width() < 900
    avail = max(110, main.width() - 110)
    for g in main.findChildren(QGroupBox):
        orig = g.property('aimeTitle34')
        if orig is None:
            orig = g.title()
            if not orig:
                continue
            g.setProperty('aimeTitle34', orig)
        if not narrow:
            if g.title() != orig:
                g.setTitle(orig)
            continue
        fm = QFontMetrics(g.font())
        g.setTitle(orig)
        if g.minimumSizeHint().width() <= avail:
            continue
        budget = max(1, fm.horizontalAdvance(orig.replace('&', '')))
        new = orig
        best = g.minimumSizeHint().width()
        for _ in range(40):
            budget = int(budget * 0.9)
            if budget < 20:
                break
            cand = _wrap_words(orig, fm, budget)
            g.setTitle(cand)
            now = g.minimumSizeHint().width()
            if now < best:
                best = now; new = cand
            elif now > best:
                break
            if now <= avail:
                new = cand
                break
            if '\n' not in cand and len(cand.split()) <= 1:
                break
        if g.title() != new:
            g.setTitle(new)
        if g.minimumSizeHint().width() > avail:
            short = orig.split(' (')[0].split(':')[0].strip()
            if short and short != orig:
                g.setTitle(short)
                if not g.toolTip():
                    g.setToolTip(orig)
                g.setProperty('aimeShortTitle34', True)
        elif g.property('aimeShortTitle34'):
            g.setProperty('aimeShortTitle34', False)


def forms_narrow(main):
    from PyQt6.QtWidgets import QWidget, QFormLayout
    narrow = main.width() < 700
    forms = []
    def collect_forms(lay):
        if isinstance(lay, QFormLayout):
            forms.append(lay)
        for i in range(lay.count()):
            sub = lay.itemAt(i).layout()
            if sub is not None:
                collect_forms(sub)
    for holder in [main] + main.findChildren(QWidget):
        if holder.layout() is not None:
            collect_forms(holder.layout())
    for lay in forms:
        if isinstance(lay, QFormLayout):
            if narrow:
                if lay.property('aimeForm34') is None:
                    lay.setProperty('aimeForm34', int(lay.rowWrapPolicy().value))
                lay.setRowWrapPolicy(QFormLayout.RowWrapPolicy.WrapAllRows)
            elif lay.property('aimeForm34') is not None:
                lay.setRowWrapPolicy(QFormLayout.RowWrapPolicy(int(lay.property('aimeForm34'))))


def margins_narrow(main):
    """3.4.0: narrow windows use smaller page margins so content keeps the width."""
    shell = main.jv.shell if (getattr(main, 'jv', None) and main.jv.shell) else None
    if shell is None:
        return
    m = 8 if main.width() < 600 else (16 if main.width() < 900 else 24)
    for key in TITLES:
        page = _page_widget(main, key)
        if page is None:
            continue
        if hasattr(page, 'widget') and page.widget() is not None:
            page = page.widget()
        lay = _content_layout(page)
        if lay is None:
            continue
        cur = lay.contentsMargins()
        if cur.left() != m:
            lay.setContentsMargins(m, 16 if m < 24 else 20, m, 16 if m < 24 else 20)


def status_narrow(main):
    """3.4.0: on narrow windows the status text stays left of the Why it's free button instead of running under it."""
    sb = main.statusBar()
    lab = getattr(main, '_status34', None)
    if lab is None:
        from PyQt6.QtWidgets import QLabel
        lab = QLabel('')
        lab.setObjectName('statusNarrow')
        sb.insertWidget(1, lab, 1)
        main._status34 = lab
        orig = sb.showMessage
        def show(msg, timeout=0, _orig=orig, _lab=lab, _main=main):
            _lab.setProperty('full', msg)
            _lab.setText(msg)
            _lab.setToolTip(msg)
            if _main.width() >= 700:
                _orig(msg, timeout)
            else:
                _orig('', timeout)
        sb.showMessage = show
    narrow = main.width() < 700
    lab.setVisible(narrow)
    if narrow:
        from PyQt6.QtGui import QFontMetrics
        full = lab.property('full') or sb.currentMessage() or lab.text()
        if full:
            lab.setProperty('full', full)
        lab.setMaximumWidth(max(60, main.width() - 190))
        fm = QFontMetrics(lab.font())
        lab.setText(fm.elidedText(full or '', __import__('PyQt6.QtCore', fromlist=['Qt']).Qt.TextElideMode.ElideRight, lab.maximumWidth()))
        if sb.currentMessage():
            sb.clearMessage()
    else:
        full = lab.property('full')
        if full and not sb.currentMessage():
            sb.showMessage(full)
