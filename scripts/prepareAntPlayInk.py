#!/usr/bin/env python3
"""Bake the Ant play HUD glyphs and existing vector tool art into one Cocos BMFont page.
Run with Pillow on macOS; use --out pointing at a staging directory before AssetDB import.
"""
import argparse
import math
from pathlib import Path
from string import ascii_letters, digits

from PIL import Image, ImageDraw, ImageFont

PAGE = 512
FONT_SIZE = 36
LINE = 44
BASE = 37
CELL = 39
COLS = 13
CJK = '奖励选两个亮框列头一槽位取内的第二块方搬运点外沿货格停住再'
CHARS = sorted(set(ascii_letters + digits + ' .:/%×＋✓·!-?' + CJK), key=ord)
TOOLS = ('swap', 'recall', 'clip', 'lamp', 'rake', 'tray')
ART_W, ART_H, ART_PITCH, ART_Y = 82, 68, 84, 400
BADGE = (0, 472, 32, 32)


def tool_art(tool):
    scale = 4
    image = Image.new('RGBA', (ART_W * scale, ART_H * scale))
    d = ImageDraw.Draw(image)

    def point(x, y):
        return round((ART_W / 2 + x) * scale), round((ART_H / 2 - y) * scale)

    def block(x, y, w, h, r, color):
        d.rounded_rectangle((*point(x, y + h), *point(x + w, y)), r * scale, fill=color)

    def line(color, width, *xy):
        points = [point(*p) for p in xy]
        d.line(points, fill=color, width=round(width * scale), joint='curve')
        r = width * scale / 2
        for x, y in points:
            d.ellipse((x-r, y-r, x+r, y+r), fill=color)

    if tool == 'swap':
        block(-23,-28,8,55,4,'#674531'); block(-16,0,43,27,6,'#41896E')
        line('#FFF1B7',3,(-10,18),(15,18),(10,22)); line('#FFF1B7',3,(19,8),(-7,8),(-2,4))
    elif tool == 'recall':
        block(-8,5,40,21,5,'#EE9953'); block(-28,-23,45,47,22,'#8D4933')
        block(-25,-16,39,38,19,'#F6AE62'); block(-14,-5,18,15,5,'#754535')
    elif tool == 'clip':
        line('#565E65',8,(-23,-21),(-11,-5),(5,18),(26,23),(23,13))
        line('#7D8890',8,(20,-22),(7,-6),(-7,17),(-25,23),(-23,13))
        line('#CB6850',10,(-23,-22),(-14,-10)); line('#CB6850',10,(20,-22),(11,-11))
    elif tool == 'lamp':
        block(-29,-14,43,27,9,'#596783'); block(4,-21,18,41,7,'#4A5069')
        block(17,-16,11,32,5,'#F4DA83'); line('#FFF3B4',4,(33,-13),(39,-20)); line('#FFF3B4',4,(33,13),(39,20))
    elif tool == 'rake':
        line('#815536',8,(-22,-24),(13,9)); line('#8A9D78',7,(-3,25),(28,-4))
        for x,y in ((0,22),(9,14),(18,6),(27,-2)):
            line('#5C7660',4,(x,y),(x+6,y+7))
    elif tool == 'tray':
        block(-32,-20,64,36,9,'#8D5836'); block(-30,-14,60,32,8,'#DAAA69')
        block(-23,-8,46,20,7,'#597B70'); block(-18,-5,36,12,5,'#9CB4A3')
    return image.resize((ART_W, ART_H), Image.Resampling.LANCZOS)


def bake(out):
    latin = ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial Bold.ttf', FONT_SIZE)
    chinese = ImageFont.truetype('/System/Library/Fonts/Hiragino Sans GB.ttc', FONT_SIZE, index=1)
    page = Image.new('RGBA', (PAGE, PAGE))
    pen = ImageDraw.Draw(page)
    fnt = [f'info face="Ant Delivery Ink" size={FONT_SIZE} bold=1 italic=0 charset="" unicode=1 stretchH=100 smooth=1 aa=1 padding=0,0,0,0 spacing=0,0',
           f'common lineHeight={LINE} base={BASE} scaleW={PAGE} scaleH={PAGE} pages=1 packed=0',
           'page id=0 file="play-hud-ink.png"', f'chars count={len(CHARS)}']
    for i, glyph in enumerate(CHARS):
        font = chinese if glyph in CJK or glyph in '＋✓' else latin
        left, top, right, bottom = font.getbbox(glyph, anchor='ls')
        width, height = max(1, right-left), max(1, bottom-top)
        x, y = (i % COLS) * CELL + 1, (i // COLS) * LINE + 1
        assert width <= CELL-2 and height <= LINE-2 and y+height < ART_Y, (glyph, width, height, y)
        if glyph != ' ':
            pen.text((x-left, y-top), glyph, font=font, anchor='ls', fill='white')
        advance = math.ceil(font.getlength('8' if glyph in digits else glyph))
        fnt.append(f'char id={ord(glyph)} x={x} y={y} width={width} height={height} xoffset={left} yoffset={BASE+top} xadvance={advance} page=0 chnl=15')
    for i, tool in enumerate(TOOLS):
        page.paste(tool_art(tool), (i * ART_PITCH, ART_Y))
    badge = Image.new('RGBA', (128, 128)); brush = ImageDraw.Draw(badge)
    brush.ellipse((4,4,123,123), fill='#FFFAEF'); brush.ellipse((12,12,115,115), fill='#17695E')
    page.paste(badge.resize(BADGE[2:], Image.Resampling.LANCZOS), BADGE[:2])
    out.mkdir(parents=True, exist_ok=True)
    page.save(out / 'play-hud-ink.png', optimize=True)
    (out / 'play-hud-ink.fnt').write_text('\n'.join(fnt)+'\n', encoding='utf-8')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, required=True)
    bake(parser.parse_args().out)
