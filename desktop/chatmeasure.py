"""AIME 3.4.0: keep chat reading text near 60 characters per line; code blocks stay wide."""
import html as _html
import re
from PyQt6.QtGui import QFontMetrics, QTextCursor, QTextDocument, QTextFormat

PROSE_CHARS = 60


def _is_code(block):
    fmt = block.charFormat()
    try:
        fams = fmt.fontFamilies() or []
    except Exception:
        fams = []
    if isinstance(fams, str):
        fams = [fams]
    if any('mono' in str(f).lower() for f in fams):
        return True
    return fmt.fontFixedPitch()


def _fragment(block):
    cur = QTextCursor(block)
    cur.movePosition(QTextCursor.MoveOperation.StartOfBlock)
    cur.movePosition(QTextCursor.MoveOperation.EndOfBlock, QTextCursor.MoveMode.KeepAnchor)
    h = cur.selection().toHtml()
    m = re.search(r'<!--StartFragment-->(.*)<!--EndFragment-->', h, re.S)
    inner = m.group(1) if m else _html.escape(block.text())
    return inner


def measure_html(markdown_text, font, viewport_width):
    doc = QTextDocument()
    doc.setDefaultFont(font)
    doc.setMarkdown(markdown_text or '')
    fm = QFontMetrics(font)
    ch = max(6, fm.horizontalAdvance('0'))
    width = max(120, min(PROSE_CHARS * ch + 24, viewport_width - 28))
    out = []
    block = doc.begin()
    while block.isValid():
        inner = _fragment(block)
        code = _is_code(block)
        text = block.text()
        lst = block.textList()
        if not text and block.blockFormat().hasProperty(QTextFormat.Property.BlockTrailingHorizontalRulerWidth):
            out.append('<hr>')
        elif code:
            mono = QFontMetrics(font)
            longest = max([mono.horizontalAdvance(line) for line in (text.split('\n') or [''])] + [0])
            if viewport_width and viewport_width < 700:
                soft = _html.escape(text).replace(' ', '&nbsp;<wbr>').replace('.', '.<wbr>').replace(',', ',<wbr>').replace('(', '(<wbr>').replace('_', '_<wbr>')
                out.append('<table width="%d" cellspacing="0" cellpadding="4" align="left"><tr><td><span style="font-family:monospace;">%s</span></td></tr></table>' % (max(120, viewport_width - 28), soft))
            else:
                out.append('<pre style="margin:2px 0;">' + inner + '</pre>')
        else:
            prefix = ''
            if lst is not None:
                prefix = '• '
            try:
                if lst.format().style() == lst.format().Style.ListDecimal:
                    prefix = '%d. ' % (lst.itemNumber(block) + 1) if hasattr(lst, 'itemNumber') else ''
                    if not prefix:
                        prefix = ''
            except Exception:
                pass
            out.append('<table width="%d" cellspacing="0" cellpadding="2" align="left"><tr><td>%s%s</td></tr></table>' % (width, prefix, inner))
        block = block.next()
    return ''.join(out)


def _blocks_html(markdown_text, font, viewport_width, code_bg, code_border, head_bg, muted):
    """Render one message body: prose capped near 60 characters, code in a panel with a header."""
    doc = QTextDocument()
    doc.setDefaultFont(font)
    doc.setMarkdown(markdown_text or '')
    fm = QFontMetrics(font)
    ch = max(6, fm.horizontalAdvance('0'))
    width = max(120, min(PROSE_CHARS * ch + 24, viewport_width - 48))
    out = []
    code_lines = []

    def flush_code():
        if not code_lines:
            return
        body = []
        for line in code_lines:
            esc = _html.escape(line) or '&nbsp;'
            if viewport_width and viewport_width < 700:
                esc = esc.replace(' ', '&nbsp;<wbr>').replace('.', '.<wbr>').replace(',', ',<wbr>').replace('(', '(<wbr>').replace('_', '_<wbr>')
            body.append(esc)
        panel_w = max(160, viewport_width - 56) if viewport_width < 900 else min(max(420, viewport_width - 80), 980)
        out.append(
            '<table width="%d" cellspacing="0" cellpadding="0" align="left" style="margin-top:6px; margin-bottom:6px;">'
            '<tr><td bgcolor="%s" style="padding:6px 12px;"><span style="color:%s; font-size:12px;">Code</span></td></tr>'
            '<tr><td bgcolor="%s" style="padding:8px 12px;"><span style="font-family:monospace;">%s</span></td></tr></table>'
            % (panel_w, head_bg, muted, code_bg, '<br>'.join(body))
        )
        code_lines.clear()

    block = doc.begin()
    while block.isValid():
        inner = _fragment(block)
        code = _is_code(block)
        text = block.text()
        lst = block.textList()
        if code:
            code_lines.append(text)
        else:
            flush_code()
            if not text and block.blockFormat().hasProperty(QTextFormat.Property.BlockTrailingHorizontalRulerWidth):
                pass
            elif text or inner:
                prefix = ''
                if lst is not None:
                    prefix = '• '
                    try:
                        if lst.format().style() == lst.format().Style.ListDecimal:
                            prefix = '%d. ' % (lst.itemNumber(block) + 1)
                    except Exception:
                        pass
                out.append('<p style="margin-top:2px; margin-bottom:2px;">%s%s</p>' % (prefix, inner))
        block = block.next()
    flush_code()
    return ''.join(out), width


def conversation_html(turns, font, viewport_width, theme):
    """3.4.0 concept layout: user messages in a bubble on the right, AIME on the left with its name and time."""
    if not turns:
        return '<p style="color:%s;">Ask a question or describe a coding task. AIME shows its model plan first, then runs the job with live progress.</p>' % theme['muted']
    parts = []
    logo = theme.get('logo', '')
    for turn in turns:
        body, width = _blocks_html(turn.get('text') or '', font, viewport_width, theme['code_bg'], theme['border'], theme['head_bg'], theme['muted'])
        stamp = ''
        if turn.get('at'):
            try:
                from localtime import format_local
                stamp = format_local(turn['at'])
            except Exception:
                stamp = ''
        if turn.get('role') == 'user':
            bubble_w = min(width + 40, max(180, int(viewport_width * 0.62)))
            parts.append(
                '<table width="100%%" cellspacing="0" cellpadding="0"><tr><td align="right">'
                '<p align="right" style="margin-top:10px; margin-bottom:2px;"><span style="color:%s; font-size:12px;">%s</span> <b>You</b></p>'
                '<table width="%d" cellspacing="0" cellpadding="10" align="right"><tr><td bgcolor="%s">%s</td></tr></table>'
                '</td></tr></table>'
                % (theme['muted'], _html.escape(stamp), bubble_w, theme['user_bg'], body)
            )
        else:
            img = ('<img src="%s" width="22" height="22"> ' % logo) if logo else ''
            parts.append(
                '<p style="margin-top:12px; margin-bottom:2px;">%s<b>AIME</b> <span style="color:%s; font-size:12px;">%s</span></p>'
                '<table width="100%%" cellspacing="0" cellpadding="0"><tr><td>%s</td></tr></table>'
                % (img, theme['muted'], _html.escape(stamp), body)
            )
    return ''.join(parts)
