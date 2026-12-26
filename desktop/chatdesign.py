"""AIME 3.4.0 chat layout: top bar, reading column, job bar that only shows usable controls, and the right info panel."""
import os
from PyQt6.QtCore import Qt
from PyQt6.QtWidgets import QFrame, QHBoxLayout, QLabel, QPushButton, QScrollArea, QSizePolicy, QVBoxLayout, QWidget

WHY_FREE_URL = 'https://www.veteranprepper.org/p/why-its-free.html'


def is_store_build():
    here = os.path.dirname(os.path.abspath(__file__))
    return os.path.isfile(os.path.join(here, 'STORE-BUILD')) or os.environ.get('AIME_STORE_BUILD') == '1'


def _card(title):
    f = QFrame(); f.setObjectName('card'); v = QVBoxLayout(f); v.setContentsMargins(16, 12, 16, 12); v.setSpacing(8)
    t = QLabel(title); t.setObjectName('cardTitle'); v.addWidget(t)
    return f, v


def _kv(v, key):
    row = QHBoxLayout(); row.setSpacing(12)
    k = QLabel(key); k.setObjectName('cardKey'); k.setWordWrap(True)
    val = QLabel('—'); val.setObjectName('cardValue'); val.setAlignment(Qt.AlignmentFlag.AlignRight | Qt.AlignmentFlag.AlignVCenter); val.setWordWrap(True)
    row.addWidget(k, 1); row.addWidget(val, 1); v.addLayout(row)
    return val


class InfoRail(QScrollArea):
    def __init__(self, main):
        super().__init__(); self.main = main
        self.setObjectName('rail'); self.setWidgetResizable(True); self.setFrameShape(QFrame.Shape.NoFrame)
        self.setFixedWidth(280); self.setHorizontalScrollBarPolicy(Qt.ScrollBarPolicy.ScrollBarAlwaysOff)
        self.setAccessibleName('This computer, project, installed models and memory notes')
        body = QWidget(); body.setObjectName('railBody'); v = QVBoxLayout(body); v.setContentsMargins(16, 16, 16, 16); v.setSpacing(16)
        c, cv = _card('THIS COMPUTER')
        self.service = _kv(cv, 'Service'); self.ram = _kv(cv, 'Free RAM'); self.jobs = _kv(cv, 'Active jobs'); self.peers = _kv(cv, 'Linked peers')
        v.addWidget(c)
        c, cv = _card('PROJECT')
        self.project = _kv(cv, 'Name'); self.runon = _kv(cv, 'Run on')
        v.addWidget(c)
        c, cv = _card('INSTALLED MODELS')
        self.models_box = QVBoxLayout(); self.models_box.setSpacing(4); cv.addLayout(self.models_box)
        self.models_empty = QLabel('No models are installed yet. Open Local AI to install one.'); self.models_empty.setObjectName('cardKey'); self.models_empty.setWordWrap(True)
        self.models_box.addWidget(self.models_empty)
        v.addWidget(c)
        c, cv = _card('MEMORY NOTES IN USE')
        self.memory = QLabel('Memory notes load when JARVIS Mode is on.'); self.memory.setObjectName('cardKey'); self.memory.setWordWrap(True)
        cv.addWidget(self.memory)
        v.addWidget(c)
        v.addStretch(1)
        self.setWidget(body)

    def refresh(self):
        m = self.main
        st = m.status or {}
        me = st.get('self') or {}
        up = bool(st)
        self.service.setText('Running' if up else 'Not reachable')
        ram = me.get('ramAvailGB')
        self.ram.setText(f'{ram} GB' if ram not in (None, '') else '—')
        active = [j for j in m.jobs if j.get('status') in ('running', 'pending')]
        self.jobs.setText(str(len(active)))
        self.peers.setText(str(len(st.get('peers') or [])))
        self.project.setText(m.project())
        self.runon.setText('This computer')
        names = []
        for x in m.models:
            n = str(x.get('model') or '')
            if n and '-aime:' not in n and not x.get('visionOnly'):
                names.append(n)
        while self.models_box.count() > 1:
            it = self.models_box.takeAt(1); w = it.widget()
            if w: w.deleteLater()
        self.models_empty.setVisible(not names)
        for n in names[:8]:
            l = QLabel(n); l.setObjectName('cardValue'); l.setWordWrap(True); self.models_box.addWidget(l)
        try:
            notes = []
            jv = getattr(m, 'jv', None)
            page = getattr(jv, 'memory_page', None) if jv else None
            src = getattr(page, 'notes', None)
            if src is not None and hasattr(src, 'toPlainText'):
                notes = [ln.strip() for ln in src.toPlainText().splitlines() if ln.strip()][:3]
            if notes:
                self.memory.setText('\n'.join('• ' + n for n in notes))
            elif jv:
                self.memory.setText('No memory notes yet. Tell AIME something to remember.')
        except Exception:
            pass


def apply_chat_design(main, w, v, row):
    """Restyle the chat page. Every existing control stays; only placement and visibility rules change."""
    main.b_send.setProperty('primary', 'true'); main.b_send.setText('Send  →'); main.b_send.setMinimumHeight(44)
    main.b_send.setAccessibleName('Send')
    main.c_newchat.setProperty('outline', 'true'); main.c_newchat.setAccessibleName('New chat')
    main.c_proj.setMinimumWidth(180); main.c_model.setMinimumWidth(300)
    main.c_proj.setSizeAdjustPolicy(main.c_proj.SizeAdjustPolicy.AdjustToContents)
    main.c_clear.setProperty('quiet', 'true')
    main.b_stop.setProperty('danger', 'true'); main.b_stop.setText('Stop')
    main.view.setObjectName('chatView')
    main.inp.setObjectName('composer')
    main.planbar.setObjectName('planbar')
    main.b_rebuild.setMinimumHeight(44)
    # Title in the top bar, like the concept.
    top = v.itemAt(0).layout()
    title = QLabel('Home'); title.setObjectName('pageTitle')
    top.insertWidget(0, title)
    main.chat_title = title
    # Move New chat into the sidebar when the sidebar exists; the top-bar button stays for the tab layout.
    main.chat_page = w
    # One composer panel: text on top, Rebuild from reference, hint and Send on the bottom row.
    try:
        frame = QFrame(); frame.setObjectName('composerPanel')
        fv = QVBoxLayout(frame); fv.setContentsMargins(12, 8, 12, 8); fv.setSpacing(6)
        row.removeWidget(main.inp); row.removeWidget(main.b_send); row.removeWidget(main.b_rebuild)
        main.inp.setMaximumHeight(96); main.inp.setFrameShape(QFrame.Shape.NoFrame)
        fv.addWidget(main.inp)
        bottom = QHBoxLayout(); bottom.setSpacing(8)
        main.b_rebuild.setMinimumHeight(36)
        bottom.addWidget(main.b_rebuild)
        bottom.addStretch(1)
        hint = QLabel('Ctrl+Enter to send'); hint.setObjectName('composerHint'); bottom.addWidget(hint)
        main.b_send.setMinimumHeight(40)
        bottom.addWidget(main.b_send)
        fv.addLayout(bottom)
        idx = v.indexOf(row)
        v.insertWidget(idx if idx >= 0 else v.count(), frame)
        main.composer_panel = frame
        main.inp.setPlaceholderText('Ask something or describe a coding task…')
    except Exception:
        pass
    main.info_rail = None
    sync_job_controls(main)


def install_rail(main):
    """Put the right info panel beside the chat content, inside the chat page itself."""
    if getattr(main, 'info_rail', None) is not None:
        return
    w = main.chat_page
    old = w.layout()
    rail = InfoRail(main)
    col = QWidget(); col.setObjectName('chatColumn')
    col.setLayout(old)
    row = QHBoxLayout(w); row.setContentsMargins(0, 0, 0, 0); row.setSpacing(0)
    row.addWidget(col, 1); row.addWidget(rail)
    main.info_rail = rail
    if main.jv and main.jv.shell:
        main.c_newchat.hide()   # the sidebar carries New chat; one New chat per view
    sync_job_controls(main)


def sync_job_controls(main):
    """No active job: hide Status and Stop, and hide job actions that cannot start anything."""
    pend = next((j for j in main.jobs if j.get('status') == 'pending'), None)
    run = next((j for j in main.jobs if j.get('status') == 'running'), None)
    j = pend or run
    aw = bool(pend and pend.get('awaiting'))
    main.b_go.setVisible(bool(pend)); main.b_dl.setVisible(aw); main.p_which.setVisible(bool(aw and main.p_which.count()))
    main.p_excl.setVisible(bool(pend)); main.b_ex.setVisible(bool(pend))
    main.b_status.setVisible(bool(j)); main.b_stop.setVisible(bool(j))
    if not j:
        main.planbar.setVisible(True)
    rail = getattr(main, 'info_rail', None)
    if rail is not None:
        rail.refresh()
        rail.setVisible(main.width() >= 1100)   # the rail lives inside the chat page, so it only hides on narrow windows


def apply_responsive(main):
    """3.4.0: keep every control reachable down to 320 px wide."""
    wdt = main.width()
    shell = main.jv.shell if (main.jv and main.jv.shell) else None
    if shell is not None:
        phone = wdt < 600
        shell.side.setVisible(not phone)
        btn = pages_button(main)
        btn.setVisible(phone)
        if phone:
            pass
        elif wdt < 560:
            shell.side.setFixedWidth(132)
        elif wdt < 900:
            shell.side.setFixedWidth(236)
        else:
            shell.side.setFixedWidth(248)
    narrow = wdt < 900
    main.c_proj.setMinimumWidth(120 if narrow else 180)
    main.c_model.setMinimumWidth(300 if not narrow else (230 if wdt >= 700 else 150))
    if hasattr(main, 'c_newproj'):
        main.c_newproj.setVisible(wdt >= 900)
    if hasattr(main, 'chat_title'):
        main.chat_title.setVisible(wdt >= 560)
    for name in ('l_proj', 'l_model'):
        lab = getattr(main, name, None)
        if lab is not None:
            lab.setVisible(wdt >= 620)
    main.b_rebuild.setVisible(True)
    if hasattr(main, 'c_clear'):
        main.c_clear.setVisible(wdt >= 360)
    if wdt < 560:
        main.b_rebuild.setText('Rebuild…')
    else:
        main.b_rebuild.setText('Rebuild from reference…')
    rail = getattr(main, 'info_rail', None)
    if rail is not None:
        rail.setVisible(wdt >= 1100)


def pages_button(main):
    b = getattr(main, 'pages_btn', None)
    if b is None:
        from PyQt6.QtWidgets import QToolButton, QMenu
        b = QToolButton(); b.setText('Pages'); b.setMinimumWidth(64); b.setToolTip('Open a page'); b.setAccessibleName('Pages')
        b.setPopupMode(QToolButton.ToolButtonPopupMode.InstantPopup)
        menu = QMenu(b)
        labels = [('chat', 'Home'), ('about', 'About'), ('bots', 'Bots'), ('code', 'Code'), ('hardware', 'Hardware'), ('jobs', 'Jobs'), ('library', 'Library'), ('tools', 'Local AI'), ('memory', 'Memory'), ('models', 'Models'), ('peers', 'Peers'), ('projects', 'Projects'), ('settings', 'Settings')]
        for key, label in labels:
            act = menu.addAction(label)
            act.triggered.connect(lambda _=False, k=key: main.goto(k))
        menu.addSeparator()
        menu.addAction('New chat', main.new_chat)
        if hasattr(main, 'c_clear'):
            menu.addAction('Clear the screen', main.c_clear.click)
        b.setMenu(menu)
        main.statusBar().insertWidget(0, b)
        main.pages_btn = b
        b.hide()
    return b
