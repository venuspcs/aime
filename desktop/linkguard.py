"""Safe link-opening guard for chat and bot output views (#66).

Turns off automatic external link opening on QTextBrowser widgets, restricts links
to http/https only, and shows the full URL in a confirmation dialog before opening.
"""
from __future__ import annotations

ALLOWED_SCHEMES = frozenset({'http', 'https'})


def is_allowed_link(url) -> tuple[bool, str]:
    """Return (allowed, full_url_text). Accepts a QUrl or string."""
    if hasattr(url, 'scheme') and hasattr(url, 'toString'):
        scheme = str(url.scheme() or '').lower()
        text = str(url.toString() or '').strip()
        host = str(url.host() or '').strip() if hasattr(url, 'host') else ''
    else:
        from urllib.parse import urlparse
        text = str(url or '').strip()
        parsed = urlparse(text)
        scheme = (parsed.scheme or '').lower()
        host = (parsed.hostname or '').strip()
    if scheme not in ALLOWED_SCHEMES or not host:
        return False, text
    return True, text


def confirm_and_open_link(parent, url, ask=None, opener=None) -> bool:
    """Confirm with the user before opening an http/https URL. Returns True if opened."""
    ok, full_url = is_allowed_link(url)
    if not ok:
        if ask is None:
            try:
                from PyQt6.QtWidgets import QMessageBox
                QMessageBox.warning(
                    parent,
                    'AIME — Blocked Link',
                    f'AIME only opens http:// and https:// links.\n\nBlocked: {full_url or "(empty link)"}',
                )
            except Exception:
                pass
        return False
    if ask is None:
        from PyQt6.QtWidgets import QMessageBox
        ans = QMessageBox.question(
            parent,
            'Open External Link?',
            f'Open this link in your browser?\n\n{full_url}',
            QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No,
            QMessageBox.StandardButton.No,
        )
        approved = ans == QMessageBox.StandardButton.Yes
    else:
        approved = bool(ask(full_url))
    if not approved:
        return False
    if opener is None:
        from PyQt6.QtGui import QDesktopServices
        from PyQt6.QtCore import QUrl
        target = url if isinstance(url, QUrl) else QUrl(full_url)
        return bool(QDesktopServices.openUrl(target))
    return bool(opener(full_url))


def guard_browser(browser, parent=None) -> None:
    """Disable one-click external link opening on a QTextBrowser and prompt on click."""
    browser.setOpenExternalLinks(False)
    browser.setOpenLinks(False)
    browser.anchorClicked.connect(lambda u: confirm_and_open_link(parent or browser, u))
