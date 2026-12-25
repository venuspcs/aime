"""AIME 3.4.0 design tokens.

One set of role names drives both the dark and the light theme, following the design playbook
(Apple HIG, Material 3, Fluent 2, IBM Carbon, Atlassian, Ant Design). The default look follows the
system light/dark setting; Settings can pin AIME Dark or AIME Light.

The legacy keys (bg, panel, panel2, line, text, dim, accent, accent_dk, warn, bad, sel_fg, focus) stay,
because the orb, mini window, captions and collapsible headers read them.
"""

DARK = {
    'bg': '#0a0f12', 'surface': '#10171b', 'surface_raised': '#172126', 'surface_hover': '#1c282e',
    'text': '#e6f1ee', 'text_secondary': '#a3b8b3', 'text_disabled': '#6f8580',
    'border': '#24343a', 'border_strong': '#5f7a80', 'focus': '#5ff2dc',
    'primary': '#2fe3c8', 'primary_hover': '#5ff2dc', 'on_primary': '#03201b', 'primary_soft': '#12332f',
    'success': '#6fcf87', 'warning': '#f2c14e', 'danger': '#ff8a80', 'danger_border': '#b0655f', 'info': '#8ab4ff',
    'amber': '#f0b23c', 'code_bg': '#070b0d', 'mode': 'dark',
}
LIGHT = {
    'bg': '#f3f6f5', 'surface': '#ffffff', 'surface_raised': '#ffffff', 'surface_hover': '#e8eeec',
    'text': '#10211e', 'text_secondary': '#3f5651', 'text_disabled': '#6b7f7a',
    'border': '#d3ddda', 'border_strong': '#5d726d', 'focus': '#0a6a5b',
    'primary': '#0b6b5d', 'primary_hover': '#085447', 'on_primary': '#ffffff', 'primary_soft': '#d9efea',
    'success': '#1e7b34', 'warning': '#7a5200', 'danger': '#b3261e', 'danger_border': '#b3261e', 'info': '#1d4fb8',
    'amber': '#8a5a00', 'code_bg': '#eef3f1', 'mode': 'light',
}

DARK_NAME = 'AIME Dark'
LIGHT_NAME = 'AIME Light'


def legacy(t):
    """Map role names onto the legacy color keys used by older widgets."""
    return dict(bg=t['bg'], panel=t['surface'], panel2=t['surface_raised'], line=t['border_strong'], text=t['text'],
                dim=t['text_secondary'], accent=t['primary'], accent_dk=t['primary_hover'], warn=t['warning'],
                bad=t['danger'], sel_fg=t['on_primary'], focus=t['focus'])


def system_prefers_light():
    try:
        from PyQt6.QtCore import Qt
        from PyQt6.QtGui import QGuiApplication
        app = QGuiApplication.instance()
        if app is None:
            return False
        return app.styleHints().colorScheme() == Qt.ColorScheme.Light
    except Exception:
        return False


def tokens_for(name, light_system=None):
    """Tokens for a theme name. 'Jarvis' (the saved default) follows the system setting."""
    if name == LIGHT_NAME:
        return dict(LIGHT)
    if name == DARK_NAME:
        return dict(DARK)
    if name in ('Jarvis', '', None):
        light = system_prefers_light() if light_system is None else bool(light_system)
        return dict(LIGHT if light else DARK)
    return None


def is_design_theme(name):
    return name in ('Jarvis', '', None, DARK_NAME, LIGHT_NAME)
