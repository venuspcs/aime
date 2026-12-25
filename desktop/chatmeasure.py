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
