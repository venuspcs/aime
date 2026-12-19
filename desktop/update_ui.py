"""About-tab update controls. The check and the install stay in the user account."""
from __future__ import annotations

import json
import os
import subprocess
import time
import urllib.request

from PyQt6.QtCore import QThread, QTimer, pyqtSignal
from PyQt6.QtWidgets import QComboBox, QHBoxLayout, QLabel, QMessageBox, QPlainTextEdit, QPushButton, QVBoxLayout, QWidget

import updatecheck
from updatecheck import (
    OFFLINE, Offline, auto_due, check_now, command_is_user_level, host_flatpak_argv,
    install_scoped, load_update_settings, parse_remote_lines, prepare_github_install, prepare_remote_install,
    save_update_settings,
)

APP_ID = 'io.github.venuspcs.AIME'
SCHEDULE_ITEMS = (
    ('Manual', 'manual'),
    ('Daily', 'daily'),
    ('Weekly', 'weekly'),
    ('Monthly', 'monthly'),
    ('Never', 'never'),
)


class _CheckThread(QThread):
    done = pyqtSignal(object, str)

    def __init__(self, current):
        super().__init__()
        self.current = current

    def run(self):
        try:
            result = check_now(self.current, list_user_remotes, remote_app_version, fetch_github_releases)
            self.done.emit(result, '')
        except Exception as exc:
            self.done.emit({'ok': False, 'offline': True, 'message': OFFLINE, 'newer': False}, str(exc)[:200])


def list_user_remotes():
    if os.name == 'nt': return []   # 3.1.0: no Flatpak on Windows; GitHub releases only
    try:
        out = subprocess.run(host_flatpak_argv(['flatpak', 'remotes', '--user', '--columns=name,url']), capture_output=True, text=True, timeout=8)
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise Offline(str(exc)) from exc
    return parse_remote_lines(out.stdout or '')


def remote_app_version(name):
    try:
        out = subprocess.run(host_flatpak_argv(['flatpak', 'remote-info', '--user', name, APP_ID]), capture_output=True, text=True, timeout=20)
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise Offline(str(exc)) from exc
    if out.returncode != 0:
        return ''
    for line in (out.stdout or '').splitlines():
        if line.lower().startswith('version:'):
            return line.split(':', 1)[1].strip()
    return ''


def _get_json(url):
    req = urllib.request.Request(url, headers={'user-agent': 'AIME-update', 'accept': 'application/vnd.github+json'})
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode() or '[]')


def fetch_github_releases():
    # 3.0.1: github.com/venuspcs/aime first, then the older cyberdeck-os releases
    from updatecheck import fetch_releases
    return fetch_releases(_get_json)


class UpdatePanel(QWidget):
    def __init__(self, version, parent=None):
        super().__init__(parent)
        self.version = version
        self.info = None
        self._worker = None
        v = QVBoxLayout(self)
        v.setContentsMargins(0, 0, 0, 0)
        title = QLabel('<b>Updates</b>')
        v.addWidget(title)
        row = QHBoxLayout()
        row.addWidget(QLabel('Check'))
        self.schedule = QComboBox()
        for label, key in SCHEDULE_ITEMS:
            self.schedule.addItem(label, key)
        self.schedule.currentIndexChanged.connect(self._save_schedule)
        row.addWidget(self.schedule)
        self.check_btn = QPushButton('Check now')
        self.check_btn.clicked.connect(lambda: self.check(False))
        row.addWidget(self.check_btn)
        row.addStretch(1)
        v.addLayout(row)
        self.status = QLabel('Updates are checked on the schedule above. A download starts only after you confirm.')
        self.status.setWordWrap(True)
        v.addWidget(self.status)
        self.notes = QPlainTextEdit()
        self.notes.setReadOnly(True)
        self.notes.setPlaceholderText('Release notes appear here.')
        self.notes.setMinimumHeight(80)
        self.notes.setMaximumHeight(160)
        v.addWidget(self.notes)
        actions = QHBoxLayout()
        self.download_btn = QPushButton('Download and install…')
        self.download_btn.setEnabled(False)
        self.download_btn.clicked.connect(self.install)
        self.rollback_btn = QPushButton('Roll back to previous bundle')
        self.rollback_btn.clicked.connect(self.rollback)
        actions.addWidget(self.download_btn)
        actions.addWidget(self.rollback_btn)
        actions.addStretch(1)
        v.addLayout(actions)
        self._load_schedule()
        self._refresh_rollback()
        if os.environ.get('AIME_GUI_NOSINGLE') != '1':
            QTimer.singleShot(1200, self.maybe_auto)

    def _cfg(self):
        import aime_gui
        try:
            return aime_gui.read_cfg()
        except Exception:
            return {}

    def _write(self, cfg):
        import aime_gui
        aime_gui.write_cfg(cfg)

    def _load_schedule(self):
        settings = load_update_settings(self._cfg())
        index = self.schedule.findData(settings['schedule'])
        self.schedule.blockSignals(True)
        self.schedule.setCurrentIndex(index if index >= 0 else 0)
        self.schedule.blockSignals(False)

    def _save_schedule(self):
        cfg = save_update_settings(self._cfg(), schedule=self.schedule.currentData() or 'manual')
        self._write(cfg)

    def maybe_auto(self):
        settings = load_update_settings(self._cfg())
        if auto_due(settings['schedule'], settings['lastCheck'], time.time()):
            self.check(True)

    def check(self, automatic):
        if self._worker and self._worker.isRunning():
            return
        self.check_btn.setEnabled(False)
        self.status.setText('Checking for an update…')
        self._worker = _CheckThread(self.version)
        self._worker.done.connect(lambda result, err: self._checked(result, err, automatic))
        self._worker.start()

    def _checked(self, result, err, automatic):
        self.check_btn.setEnabled(True)
        cfg = save_update_settings(self._cfg(), last_check=time.time())
        self._write(cfg)
        self.info = result if isinstance(result, dict) else {}
        if err and not self.info.get('message'):
            self.status.setText(OFFLINE)
            self.download_btn.setEnabled(False)
            return
        self.status.setText(self.info.get('message') or OFFLINE)
        self.notes.setPlainText(self.info.get('notes') or '')
        self.download_btn.setEnabled(bool(self.info.get('newer')) and not self.info.get('offline'))
        if not automatic and self.info.get('offline'):
            QMessageBox.information(self, 'AIME', OFFLINE)

    def install(self):
        info = self.info or {}
        if not info.get('newer'):
            return
        if QMessageBox.question(self, 'AIME', 'Download and install %s? The previous bundle is kept so you can roll back. AIME updates the copy that is installed (a system-wide copy asks for permission) and then restarts into the new version.' % (info.get('latest') or 'the update')) != QMessageBox.StandardButton.Yes:
            return
        if os.name == 'nt':
            return self._install_windows(info)
        try:
            if info.get('source') == 'flatpak':
                plan = dict(prepare_remote_install(info), source='flatpak', remote=info.get('remote') or '')
            else:
                from userdata import data_dir
                plan = prepare_github_install(info, data_dir())
        except Offline:
            self.status.setText(OFFLINE)
            QMessageBox.warning(self, 'AIME', OFFLINE)
            return
        except Exception as exc:
            QMessageBox.warning(self, 'AIME', str(exc)[:400])
            return
        try:
            from userdata import data_dir
            result = install_scoped(plan, updatecheck.updates_dir(data_dir()))
        except Exception as exc:
            QMessageBox.warning(self, 'AIME', str(exc)[:400])
            return
        if not result.get('ok'):
            QMessageBox.warning(self, 'AIME', (result.get('output') or 'Flatpak did not install the update.')[:500])
            return
        self._refresh_rollback()
        self._restart_linux(info.get('latest') or 'the update', result)

    def _restart_linux(self, version, result):
        from updatecheck import RESTART_STATUS, schedule_linux_restart, stop_linux_instances
        scope = result.get('scope') or 'user'
        label = str(version) if str(version).startswith('The ') else 'AIME ' + str(version)
        msg = RESTART_STATUS % label
        if result.get('fallback'):
            msg = ('Installed %s for your user, because the system-wide copy could not be updated without permission. '
                   'The AIME menu and Desktop launchers now open the updated copy. AIME is restarting into the new version now.') % version
        self.status.setText(msg)
        try:
            schedule_linux_restart(scope)
        except OSError as exc:
            self.status.setText('Installed %s. Restart AIME to use it.' % version)
            QMessageBox.warning(self, 'AIME', 'AIME could not restart by itself: %s. Close and open AIME again.' % str(exc)[:200])
            return
        stop_linux_instances()
        from PyQt6.QtWidgets import QApplication
        QTimer.singleShot(300, QApplication.quit)

    def _install_windows(self, info, path=None):
        # 3.1.0: verify, then hand the .msi to msiexec (per-user) and close AIME so its files are not in use.
        from updatecheck import prepare_windows_install, msiexec_argv
        from userdata import data_dir
        try:
            plan = {'argv': msiexec_argv(path), 'verified': 'kept'} if path else prepare_windows_install(info, data_dir())
        except Offline:
            self.status.setText(OFFLINE); QMessageBox.warning(self, 'AIME', OFFLINE); return
        except Exception as exc:
            QMessageBox.warning(self, 'AIME', str(exc)[:400]); return
        if QMessageBox.question(self, 'AIME', 'The installer is checked. AIME closes now, Windows installs it for your user (no admin), then AIME opens again by itself in the new version.') != QMessageBox.StandardButton.Yes:
            return
        # 3.2.1: a detached helper waits for AIME to close, runs the installer, then opens the updated AIME again.
        from updatecheck import prepare_windows_restart
        msi = path or plan.get('bundle') or plan['argv'][2]
        try:
            subprocess.Popen(prepare_windows_restart(data_dir(), msi, os.getpid()), creationflags=0x00000008 | 0x00000200 | 0x08000000, close_fds=True)   # DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP | CREATE_NO_WINDOW
        except OSError as exc:
            QMessageBox.warning(self, 'AIME', str(exc)[:400]); return
        self.status.setText('Installing the update. AIME is restarting into the new version now.')
        from PyQt6.QtWidgets import QApplication
        QApplication.quit()

    def _previous_bundle(self):
        from userdata import data_dir
        path = os.path.join(data_dir(), 'updates', 'previous.msi' if os.name == 'nt' else 'previous.flatpak')
        return path if os.path.isfile(path) else ''

    def _refresh_rollback(self):
        self.rollback_btn.setEnabled(bool(self._previous_bundle()))

    def rollback(self):
        path = self._previous_bundle()
        if not path:
            QMessageBox.information(self, 'AIME', 'There is no previous bundle to roll back to.')
            return
        from updatecheck import verify_previous_bundle
        ok, detail = verify_previous_bundle(path)
        if not ok:
            QMessageBox.warning(self, 'AIME', detail)
            return
        if os.name == 'nt':
            return self._install_windows({}, path)
        if QMessageBox.question(self, 'AIME', 'Install the previous bundle again? AIME restarts into it afterwards.') != QMessageBox.StandardButton.Yes:
            return
        try:
            from userdata import data_dir
            result = install_scoped({'bundle': path}, updatecheck.updates_dir(data_dir()))
        except Exception as exc:
            QMessageBox.warning(self, 'AIME', str(exc)[:400])
            return
        if not result.get('ok'):
            QMessageBox.warning(self, 'AIME', (result.get('output') or 'Rollback did not finish.')[:500])
            return
        self._restart_linux('The previous bundle', result)
