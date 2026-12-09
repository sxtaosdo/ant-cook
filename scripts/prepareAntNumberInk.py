#!/usr/bin/env python3
"""Draw Ant's cargo-stamp numerals (fixed advance, no external font). Requires Pillow."""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1] / 'assets/Colony/art/toy-market/ui/r07'
GLYPHS = {
    '0': [[(22, 10), (15, 10), (10, 14), (8, 21), (8, 33), (11, 39), (16, 42), (22, 42), (28, 39), (30, 32), (30, 20), (27, 13), (22, 10)]],
    '1': [[(11, 16), (20, 10), (20, 41)], [(12, 42), (28, 42)]],
    '2': [[(9, 16), (13, 11), (20, 10), (26, 12), (29, 17), (28, 23), (24, 27), (14, 33), (9, 39), (9, 42), (30, 42)]],
    '3': [[(10, 13), (16, 10), (24, 10), (28, 14), (28, 19), (24, 24), (18, 25), (25, 27), (29, 32), (29, 36), (25, 41), (17, 42), (10, 39)]],
    '4': [[(22, 10), (9, 29), (9, 33), (31, 33)], [(25, 12), (25, 42)]],
    '5': [[(29, 10), (12, 10), (10, 24), (19, 22), (25, 24), (29, 29), (29, 35), (25, 40), (18, 42), (10, 39)]],
    '6': [[(27, 12), (22, 10), (15, 12), (10, 18), (8, 27), (9, 36), (13, 41), (19, 42), (25, 40), (29, 35), (29, 29), (25, 24), (19, 23), (13, 25), (9, 28)]],
    '7': [[(9, 16), (9, 10), (30, 10), (22, 24), (17, 36), (16, 42)]],
    '8': [[(18, 25), (13, 23), (10, 18), (12, 13), (18, 10), (23, 10), (28, 13), (28, 18), (24, 23), (18, 25), (12, 28), (9, 32), (10, 37), (14, 41), (21, 42), (27, 39), (30, 34), (28, 29), (24, 26), (18, 25)]],
    '9': [[(28, 23), (25, 27), (19, 29), (13, 27), (9, 23), (9, 17), (12, 12), (18, 10), (24, 11), (28, 16), (30, 25), (28, 33), (23, 39), (17, 42), (11, 41)]],
    '?': [[(10, 16), (14, 11), (20, 10), (26, 12), (29, 17), (27, 22), (22, 26), (19, 30), (19, 32)], [(19, 42)]],
}


def draw():
    cols, tile_w, tile_h, s = 6, 40, 54, 4
    atlas = Image.new('RGBA', (256, 128))
    lines = ['info face="Ant Cargo Ink" size=48 bold=0 italic=0 charset="" unicode=1 stretchH=100 smooth=1 aa=1 padding=0,0,0,0 spacing=0,0',
             'common lineHeight=54 base=46 scaleW=256 scaleH=128 pages=1 packed=0',
             'page id=0 file="cargo-number-ink.png"', f'chars count={len(GLYPHS)}']
    for i, (symbol, strokes) in enumerate(GLYPHS.items()):
        glyph = Image.new('RGBA', (tile_w * s, tile_h * s))
        brush = ImageDraw.Draw(glyph)
        # Brown offset base reads like a stamped bevel rather than a system label.
        for color, width, dx, dy in [('#412B36', 11.4, 0, 1.4), ('#AC774D', 8.7, 0, .9), ('#FFF4D2', 6.8, 0, -.7), ('#FFFBEA', 2.1, -.55, -1.85)]:
            for line in strokes:
                pts = [(round((x + dx) * s), round((y + dy) * s)) for x, y in line]
                if len(pts) > 1:
                    brush.line(pts, fill=color, width=round(width * s), joint='curve')
                r = width * s / 2
                for x, y in pts:
                    brush.ellipse((round(x - r), round(y - r), round(x + r), round(y + r)), fill=color)
        x, y = (i % cols) * tile_w, (i // cols) * tile_h
        atlas.paste(glyph.resize((tile_w, tile_h), Image.Resampling.LANCZOS), (x, y))
        lines.append(f'char id={ord(symbol)} x={x} y={y} width={tile_w} height={tile_h} xoffset=-1 yoffset=0 xadvance=38 page=0 chnl=15')
    atlas.save(ROOT / 'cargo-number-ink.png', optimize=True)
    (ROOT / 'cargo-number-ink.fnt').write_text('\n'.join(lines) + '\n')


if __name__ == '__main__':
    draw()
