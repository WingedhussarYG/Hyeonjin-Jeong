#!/usr/bin/env python3
"""Draw the Lucid Writer (HWP) toolbar and menu icon sprites.

Every icon below was drawn for Lucid Studio on a 24-unit grid (content inside 2..22) and is
distributed with the rest of the Studio code. The HWP editor's stylesheet picks icons out of one
sprite by CSS class: `.icon-<name>{background-position:-Xpx -Ypx}` with an 18 px (toolbar) or
16 px (menu) window. This script puts each icon at the same cell the stylesheet expects, so no
editor code has to change. Run it after editing an icon:

    python3 scripts/make-writer-toolbar.py

Output: office/rhwp/images/lucid-toolbar.svg, lucid-toolbar-dark.svg and office/rhwp/lucid-toolbar.css
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'office/rhwp/images'

SCALE = 0.75          # 24 units -> 18 px
STROKE = 1.75         # in grid units (about 1.3 px on screen)
WIDTH, HEIGHT = 1080, 1040

THEMES = {
    'lucid-toolbar.svg': {'ink': '#3f4856', 'accent': '#2f6fe0', 'accent-soft': '#d6e2fa', 'red': '#d64541', 'paper': '#ffffff'},
    'lucid-toolbar-dark.svg': {'ink': '#e3e8ef', 'accent': '#8bb8ff', 'accent-soft': '#2d446f', 'red': '#ff8a80', 'paper': '#2f343c'},
}

# Cell origin of every icon class, read from office/rhwp/assets/index-*.css (x, y in px).
CELLS = {
    'new-doc': (0, 0), 'save': (40, 0), 'pdf': (120, 0), 'print': (160, 0), 'page-setup': (200, 0),
    'undo': (0, 40), 'redo': (40, 40), 'cut': (80, 40), 'copy': (120, 40), 'paste': (160, 40),
    'select-all': (200, 40), 'delete': (360, 40), 'find': (600, 40), 'find-replace': (640, 40),
    'obj-props': (680, 40), 'grid': (520, 80), 'shape': (0, 120), 'image': (40, 120), 'table': (80, 120),
    'textbox': (120, 120), 'symbols': (160, 120), 'hyperlink': (200, 120), 'header': (40, 160),
    'footer': (80, 160), 'comment': (120, 160), 'footnote': (160, 160), 'endnote': (200, 160),
    'char-shape': (480, 320), 'para-shape': (520, 320), 'format-copy': (0, 400), 'help': (1040, 240),
    'zoom-out': (0, 960), 'zoom-in': (40, 960), 'zoom-fit-width': (80, 960), 'zoom-fit': (120, 960),
}

# Buttons that used to show a text character. They get their own classes, written to
# office/rhwp/lucid-toolbar.css, and the row below the original grid.
EXTRA = ['numbering', 'bullets', 'level-up', 'level-down', 'rotate-ccw', 'rotate-cw', 'flip-h', 'flip-v',
         'history', 'compare', 'prev', 'next', 'close', 'page-number', 'total-pages', 'file-name']
for _i, _name in enumerate(EXTRA):
    CELLS[_name] = (_i * 40, 1000)

# Each icon is a list of (kind, data, style). kind: path | circle | rect. style: line (ink stroke),
# accent (accent stroke), fill-accent, fill-soft, fill-red, dash, dot.
ICONS = {
    'new-doc': [('path', 'M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8z', 'line'),
                ('path', 'M14 3v5h5', 'line'), ('path', 'M12 11.5v6M9 14.5h6', 'accent')],
    'save': [('path', 'M5 3h11l3 3v13.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5v-15A1.5 1.5 0 0 1 6.5 3z', 'line'),
             ('path', 'M8.5 3v4.5h6V3', 'line'), ('rect', (8, 13, 8, 8), 'fill-soft'), ('path', 'M8 13h8v8H8z', 'accent')],
    'pdf': [('path', 'M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8z', 'line'),
            ('path', 'M14 3v5h5', 'line'), ('rect', (3, 12, 14, 7), 'fill-red'),
            ('path', 'M6 17.2v-3.4h1.3a1 1 0 0 1 0 2H6M10 13.8v3.4h.8a1.7 1.7 0 0 0 0-3.4zM14 17.2v-3.4h2M14 15.5h1.6', 'paper')],
    'print': [('path', 'M7 8.5V3h10v5.5', 'line'),
              ('path', 'M7 17.5H5A1.5 1.5 0 0 1 3.5 16v-5A2.5 2.5 0 0 1 6 8.5h12a2.5 2.5 0 0 1 2.5 2.5v5a1.5 1.5 0 0 1-1.5 1.5h-2', 'line'),
              ('path', 'M7 14h10v7H7z', 'accent'), ('circle', (17, 11.5, .6), 'dot')],
    'page-setup': [('path', 'M5 2.5h14v19H5z', 'line'), ('rect', (8, 6, 8, 12), 'fill-soft'), ('path', 'M8 6h8v12H8z', 'dash-accent'),
                   ('path', 'M5 6h1.5M17.5 6H19M5 18h1.5M17.5 18H19', 'accent')],
    'undo': [('path', 'M9 14 4 9l5-5', 'accent'), ('path', 'M4 9h10.5a5.5 5.5 0 0 1 0 11H11', 'line')],
    'redo': [('path', 'm15 14 5-5-5-5', 'accent'), ('path', 'M20 9H9.5a5.5 5.5 0 0 0 0 11H13', 'line')],
    'cut': [('circle', (6, 18, 3), 'line'), ('circle', (18, 18, 3), 'line'),
            ('path', 'M8.2 15.8 19 4M15.8 15.8 5 4', 'accent')],
    'copy': [('path', 'M10 9h9.5a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 8.5 19.5v-9A1.5 1.5 0 0 1 10 9z', 'accent'),
             ('path', 'M5.5 15H4.5A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5v1', 'line')],
    'paste': [('path', 'M8 4.5H6.5A1.5 1.5 0 0 0 5 6v13.5A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V6a1.5 1.5 0 0 0-1.5-1.5H16', 'line'),
              ('rect', (8.5, 2.5, 7, 4), 'fill-soft'), ('path', 'M8.5 2.5h7v4h-7z', 'accent'), ('path', 'M9 11h6M9 15h6', 'line')],
    'select-all': [('path', 'M3 3h18v18H3z', 'dash'), ('rect', (8, 8, 8, 8), 'fill-soft'), ('path', 'M8 8h8v8H8z', 'accent')],
    'delete': [('path', 'M4 6.5h16M9.5 6.5V4h5v2.5', 'line'), ('path', 'M6.5 6.5 7.5 21h9l1-14.5', 'line'),
               ('path', 'M10.5 10.5v6M13.5 10.5v6', 'accent')],
    'find': [('circle', (10.5, 10.5, 6.5), 'line'), ('path', 'm20.5 20.5-5.2-5.2', 'accent')],
    'find-replace': [('circle', (9.5, 9.5, 5.5), 'line'), ('path', 'm13.5 13.5 2.5 2.5', 'line'),
                     ('path', 'M13 20h8M18.5 17.5 21 20l-2.5 2.5', 'accent')],
    'obj-props': [('path', 'M4 7h9M18 7h2M4 17h3M12 17h8', 'line'), ('circle', (15.5, 7, 2.3), 'accent'),
                  ('circle', (9.5, 17, 2.3), 'accent')],
    'grid': [('path', 'M3 3h18v18H3z', 'line'), ('path', 'M9 3v18M15 3v18M3 9h18M3 15h18', 'accent')],
    'shape': [('rect', (3, 10, 11, 11), 'fill-soft'), ('path', 'M3 10h11v11H3z', 'line'), ('circle', (15.5, 8.5, 5.5), 'accent')],
    'image': [('path', 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', 'line'),
              ('circle', (9, 9, 2), 'accent'), ('path', 'm21 15.5-5-5L4.5 21', 'accent')],
    'table': [('rect', (3, 3, 18, 6), 'fill-soft'), ('path', 'M3 3h18v18H3z', 'line'), ('path', 'M3 9h18M3 15h18M9 9v12M15 9v12', 'line')],
    'textbox': [('path', 'M3 3h18v18H3z', 'line'), ('path', 'M8 8h8M12 8v9', 'accent')],
    'symbols': [('path', 'M5 20h4.5v-2.2a7 7 0 1 1 5 0V20H19', 'line')],
    'hyperlink': [('path', 'M10 13.5a4.5 4.5 0 0 0 6.8.5l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.6 1.6', 'line'),
                  ('path', 'M14 10.5a4.5 4.5 0 0 0-6.8-.5l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.6-1.6', 'accent')],
    'header': [('rect', (5, 3, 14, 5.5), 'fill-accent'), ('path', 'M5 3h14v18H5z', 'line'), ('path', 'M8 12.5h8M8 16.5h8', 'line')],
    'footer': [('rect', (5, 15.5, 14, 5.5), 'fill-accent'), ('path', 'M5 3h14v18H5z', 'line'), ('path', 'M8 7.5h8M8 11.5h8', 'line')],
    'comment': [('path', 'M5 4h14a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 19 16h-9l-5 4.5V16A1.5 1.5 0 0 1 3.5 14.5v-9A1.5 1.5 0 0 1 5 4z', 'line'),
                ('path', 'M8 8.5h8M8 12h5', 'accent')],
    'footnote': [('path', 'M3 4h12M3 8h12M3 12h8', 'line'), ('path', 'M13.5 10.5l1.5-1v4', 'accent'), ('path', 'M3 16h7', 'line'),
                 ('path', 'M3 20h2M7.5 20H21', 'accent'), ('path', 'M3.5 19.2l1-.7v3', 'accent')],
    'endnote': [('path', 'M5 2.5h14v19H5z', 'line'), ('path', 'M8 6.5h8M8 10h8', 'line'), ('path', 'M8 14h3', 'accent'),
                ('path', 'M8.5 18.2l1-.7v3M12 18.5h4', 'accent')],
    'char-shape': [('path', 'M5.5 17.5 11.5 3.5h1l6 14M8 12.5h8', 'line'), ('path', 'M4 21h16', 'accent')],
    'para-shape': [('path', 'M3 4.5h18M9 9.5h12M9 14.5h12M3 19.5h18', 'line'), ('path', 'm3 9 3 3-3 3', 'accent')],
    'format-copy': [('rect', (4, 3, 12, 5.5), 'fill-soft'), ('path', 'M4 3h12v5.5H4z', 'accent'),
                    ('path', 'M16 5.5h3.5v6H11v2.5', 'line'), ('path', 'M9.5 14h3v7h-3z', 'line')],
    'help': [('circle', (12, 12, 9), 'line'), ('path', 'M9.4 9.2a2.7 2.7 0 1 1 3.9 2.4c-.8.4-1.3 1-1.3 1.9v.5', 'accent'),
             ('circle', (12, 17.3, .9), 'dot-accent')],
    'zoom-out': [('circle', (10.5, 10.5, 6.5), 'line'), ('path', 'm20.5 20.5-5.2-5.2', 'line'), ('path', 'M7.5 10.5h6', 'accent')],
    'zoom-in': [('circle', (10.5, 10.5, 6.5), 'line'), ('path', 'm20.5 20.5-5.2-5.2', 'line'), ('path', 'M7.5 10.5h6M10.5 7.5v6', 'accent')],
    'zoom-fit-width': [('path', 'M3 4v16M21 4v16', 'line'), ('path', 'M7 12h10M9.5 9 6.5 12l3 3M14.5 9l3 3-3 3', 'accent')],
    'zoom-fit': [('path', 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5', 'line'), ('path', 'M9 9h6v6H9z', 'accent')],
    'numbering': [('path', 'M4 3.8 5.4 3v5M4 8h2.8', 'accent'), ('path', 'M4 11.6a1.5 1.5 0 0 1 2.9.4c0 1-2.9 2.2-2.9 3.2h3', 'accent'),
                  ('path', 'M4 17.6h2.9l-1.6 1.7a1.5 1.5 0 1 1-1.4 2', 'accent'), ('path', 'M10.5 5.5H21M10.5 13H21M10.5 20H21', 'line')],
    'bullets': [('circle', (5, 6, 1.7), 'dot-accent'), ('circle', (5, 12, 1.7), 'dot-accent'), ('circle', (5, 18, 1.7), 'dot-accent'),
                ('path', 'M10 6h11M10 12h11M10 18h11', 'line')],
    'level-up': [('path', 'M11 5h10M11 12h10M11 19h10', 'line'), ('path', 'M8.5 12H3M5.8 9.2 3 12l2.8 2.8', 'accent')],
    'level-down': [('path', 'M11 5h10M11 12h10M11 19h10', 'line'), ('path', 'M3 12h5.5M5.7 9.2 8.5 12l-2.8 2.8', 'accent')],
    'rotate-ccw': [('rect', (10, 10, 6, 6), 'fill-soft'), ('path', 'M10 10h6v6h-6z', 'line'),
                   ('path', 'M4.6 9.5A8 8 0 1 1 6.2 18', 'accent'), ('path', 'M4 4.5v5h5', 'accent')],
    'rotate-cw': [('rect', (8, 10, 6, 6), 'fill-soft'), ('path', 'M8 10h6v6H8z', 'line'),
                  ('path', 'M19.4 9.5A8 8 0 1 0 17.8 18', 'accent'), ('path', 'M20 4.5v5h-5', 'accent')],
    'flip-h': [('path', 'M12 2.5v19', 'dash'), ('path', 'M9 6 3 18h6z', 'line'), ('path', 'M15 6l6 12h-6z', 'accent')],
    'flip-v': [('path', 'M2.5 12h19', 'dash'), ('path', 'M6 9 18 3v6z', 'line'), ('path', 'M6 15l12 6v-6z', 'accent')],
    'history': [('path', 'M4.2 8.5A8.5 8.5 0 1 1 3.5 13', 'line'), ('path', 'M3.5 4v4.8h4.8', 'line'),
                ('path', 'M12 7.5V12l3.2 2', 'accent')],
    'compare': [('path', 'M3 3.5h7.5v17H3zM13.5 3.5H21v17h-7.5z', 'line'), ('path', 'M5.5 8h2.5M5.5 12h2.5M5.5 16h2.5M16 8h2.5M16 16h2.5', 'line'),
                ('path', 'M15.5 12h3.5', 'accent'), ('rect', (15, 10.5, 4.5, 3), 'fill-soft')],
    'prev': [('path', 'm14.5 5-7 7 7 7', 'accent')],
    'next': [('path', 'm9.5 5 7 7-7 7', 'accent')],
    'close': [('path', 'M6 6l12 12M18 6 6 18', 'line')],
    'page-number': [('path', 'M5 2.5h14v19H5z', 'line'), ('path', 'M8 6.5h8M8 10h8', 'line'),
                    ('path', 'M10.5 13.5v6M13.5 13.5v6M8.5 15.3h7M8.5 17.8h7', 'accent')],
    'total-pages': [('path', 'M8.5 2.5H20v15', 'line'), ('path', 'M4 6h12.5v15.5H4z', 'line'),
                    ('path', 'M8.5 10v7.5M12 10v7.5M6.5 12.2h7.5M6.5 15.3h7.5', 'accent')],
    'file-name': [('path', 'M3 4.5A1.5 1.5 0 0 1 4.5 3H11l10 10-8 8L3 11z', 'line'), ('circle', (7.5, 7.5, 1.6), 'dot-accent'),
                  ('path', 'M11 13.5h5', 'accent')],
}


def shape(kind, data, style, colors):
    stroke = {'line': colors['ink'], 'accent': colors['accent'], 'dash': colors['ink'], 'dash-accent': colors['accent'],
              'paper': colors['paper']}.get(style)
    fill = {'fill-accent': colors['accent'], 'fill-soft': colors['accent-soft'], 'fill-red': colors['red'],
            'dot': colors['ink'], 'dot-accent': colors['accent']}.get(style)
    if stroke:
        width = 1.35 if style == 'paper' else STROKE
        attrs = f'fill="none" stroke="{stroke}" stroke-width="{width}" stroke-linecap="round" stroke-linejoin="round"'
        if style in ('dash', 'dash-accent'):
            attrs += ' stroke-dasharray="2 2"'
    else:
        attrs = f'fill="{fill}" stroke="none"'
    if kind == 'path':
        return f'<path d="{data}" {attrs}/>'
    if kind == 'circle':
        x, y, r = data
        return f'<circle cx="{x}" cy="{y}" r="{r}" {attrs}/>'
    x, y, w, h = data
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="1" {attrs}/>'


def sprite(colors):
    parts = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{WIDTH}" height="{HEIGHT}" viewBox="0 0 {WIDTH} {HEIGHT}">',
             '<!-- Lucid Writer toolbar icons. Drawn for Lucid Studio; generated by scripts/make-writer-toolbar.py. -->']
    for name, (x, y) in CELLS.items():
        body = ''.join(shape(k, d, s, colors) for k, d, s in ICONS[name])
        parts.append(f'<g id="{name}" transform="translate({x} {y}) scale({SCALE})">{body}</g>')
    parts.append('</svg>')
    return '\n'.join(parts) + '\n'


def main():
    missing = set(CELLS) - set(ICONS)
    if missing:
        raise SystemExit('icons not drawn: ' + ', '.join(sorted(missing)))
    for name, colors in THEMES.items():
        (OUT / name).write_text(sprite(colors), encoding='utf-8')
        print('wrote', (OUT / name).relative_to(ROOT))
    css = ['/* Lucid Writer toolbar: classes for buttons drawn by scripts/make-writer-toolbar.py (generated). */']
    css += [f'.icon-{n}{{background-position:-{CELLS[n][0]}px -{CELLS[n][1]}px}}' for n in EXTRA]
    css.append('.tb-note-close .tb-sprite{width:18px;height:18px}')
    css.append('.tb-label[data-lucid-joined]{white-space:normal;max-width:96px}')
    target = ROOT / 'office/rhwp/lucid-toolbar.css'
    target.write_text('\n'.join(css) + '\n', encoding='utf-8')
    print('wrote', target.relative_to(ROOT))


if __name__ == '__main__':
    main()
