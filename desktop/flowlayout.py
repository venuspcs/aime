"""AIME 3.5.0 (private): a row that wraps onto more lines when the window is narrow.

Used for toolbars and filter rows so controls keep their full size instead of being
squeezed, clipped or drawn on top of each other at the default launch size.
Based on Qt's Flow Layout example."""
from PyQt6.QtCore import QPoint, QRect, QSize, Qt
from PyQt6.QtWidgets import QLayout, QSizePolicy, QWidgetItem


class FlowLayout(QLayout):
    def __init__(self, parent=None, spacing=8):
        super().__init__(parent)
        self._items = []
        self.setContentsMargins(0, 0, 0, 0)
        self.setSpacing(spacing)

    def __del__(self):
        while self.count():
            self.takeAt(0)

    def addItem(self, item):
        self._items.append(item)

    def insertWidget(self, index, widget):
        self.addChildWidget(widget)
        self._items.insert(max(0, min(index, len(self._items))), QWidgetItem(widget))
        self.invalidate()

    def addStretch(self, *_args):
        """Stretch has no meaning in a wrapping row; kept so old row code can switch over."""
        return None

    def count(self):
        return len(self._items)

    def itemAt(self, index):
        return self._items[index] if 0 <= index < len(self._items) else None

    def takeAt(self, index):
        return self._items.pop(index) if 0 <= index < len(self._items) else None

    def expandingDirections(self):
        return Qt.Orientation(0)

    def hasHeightForWidth(self):
        return True

    def heightForWidth(self, width):
        return self._do_layout(QRect(0, 0, width, 0), True)

    def setGeometry(self, rect):
        super().setGeometry(rect)
        self._do_layout(rect, False)

    def sizeHint(self):
        return self.minimumSize()

    def minimumSize(self):
        size = QSize()
        for item in self._items:
            w = item.widget()
            if w is not None and w.isHidden():
                continue
            size = size.expandedTo(item.minimumSize())
        m = self.contentsMargins()
        return size + QSize(m.left() + m.right(), m.top() + m.bottom())

    @staticmethod
    def _wanted(item):
        hint = item.sizeHint()
        return hint.expandedTo(item.minimumSize())

    def _do_layout(self, rect, test_only):
        m = self.contentsMargins()
        area = rect.adjusted(m.left(), m.top(), -m.right(), -m.bottom())
        x, y, line_h = area.x(), area.y(), 0
        gap = self.spacing()
        line = []   # items on the current line, placed once the line height is known

        def place(items, top, height):
            if test_only:
                return
            for it, ix, iw in items:
                ih = it.sizeHint().height()
                # Vertically centre each control on its line, like a normal row.
                it.setGeometry(QRect(ix, top + max(0, (height - ih) // 2), iw, min(ih, height) if height else ih))

        for item in self._items:
            w = item.widget()
            if w is not None and w.isHidden():
                continue
            want = self._wanted(item)
            iw = min(want.width(), area.width()) if area.width() > 0 else want.width()
            if line and x + iw > area.right() + 1:
                place(line, y, line_h)
                line = []
                x = area.x()
                y = y + line_h + gap
                line_h = 0
            line.append((item, x, iw))
            x += iw + gap
            line_h = max(line_h, want.height())
        place(line, y, line_h)
        return y + line_h - rect.y() + m.bottom()


def make_wrapping(widget):
    """Let a widget that holds a FlowLayout grow taller when its row wraps."""
    pol = widget.sizePolicy()
    pol.setHeightForWidth(True)
    pol.setVerticalPolicy(QSizePolicy.Policy.Minimum)
    widget.setSizePolicy(pol)
