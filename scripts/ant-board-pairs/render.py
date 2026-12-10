"""Publish a matched normal/challenge review pair from one authored visual grid. Requires Pillow."""
import argparse
from functools import lru_cache
import json
import math
from pathlib import Path
import re

from PIL import Image, ImageColor, ImageDraw

# The approved 38x52 sample. All color decisions are discrete at cell centers.
UPPER = (-.25, 1.9, 4.25, 6.65, 8.85, 12.4)
LOWER = (26, 29.1, 31.5, 34.05, 35.5, 38.25, 41.3, 43.65, 46.4, 49.3)
PLATE = '#F8EBD7'


def around(x, y):
    return ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1))


def paired_grids(master):
    rows = master['subject']
    h, w = len(rows), len(rows[0])
    colors = master['palette']
    ink = master['outline']
    params = master['backdrop']
    bands, shift = params['bands'], params['shift']
    if (master['plate'] != PLATE or not 3 <= h <= 80 or not 3 <= w <= 80 or any(len(row) != w for row in rows)
            or len(bands) != len(UPPER) + len(LOWER) + 1 or not math.isfinite(shift) or abs(shift) > 10
            or '.' in colors or ink not in colors or ink in bands
            or not (set(''.join(rows)) - {'.'} | set(bands)) <= colors.keys()
            or any(len(k) != 1 or not re.fullmatch('#[0-9A-Fa-f]{6}', v['hex']) for k, v in colors.items())):
        raise ValueError('Invalid pair grid, palette, or backdrop')
    body = {(x, y) for y, row in enumerate(rows) for x, k in enumerate(row) if k not in ('.', ink)}
    edge = {(x, y) for y, row in enumerate(rows) for x, k in enumerate(row) if k == ink}
    boundary = {c for x, y in body for c in around(x, y)} - body
    if not body or not boundary <= edge or not any('.' in row for row in rows):
        raise ValueError('A complete dark edge with exterior blank space is required')

    def backdrop(x, y):
        # Normalize to the approved grid's aspect; an authored shift rotates the band rhythm by subject.
        x, y = (x + .5) * 38 / w, (y + .5) * 52 / h
        u = x + shift
        arch = 2 + .039 * (u - 20)**2 - .055 * (u - 20) + .23 * math.sin(u * .28)
        for i, threshold in enumerate(UPPER):
            if y - arch < threshold:
                return bands[i]
        level = y - (1.6 * math.sin((u - 2) * .182) + .95 * math.sin((u + 3) * .30))
        return bands[len(UPPER) + sum(level >= threshold for threshold in LOWER)]

    filled = [''.join(backdrop(x, y) if key == '.' else key for x, key in enumerate(row))
              for y, row in enumerate(rows)]
    return {'normal': rows, 'challenge': filled}


def tint(rgb, amount):
    target = 255 if amount >= 0 else 0
    return tuple(round(value * (1 - abs(amount)) + target * abs(amount)) for value in rgb)


TW, TH = 48, 42


@lru_cache(maxsize=128)
def tile(hex_color, dark):
    rgb = ImageColor.getrgb(hex_color)
    result = Image.new('RGBA', (TW, TH))
    ImageDraw.Draw(result).rounded_rectangle((0, 0, TW - 1, TH - 1), radius=7, fill=tint(rgb, -.21) + (255,))
    face = Image.new('L', (TW, TH))
    ImageDraw.Draw(face).rounded_rectangle((0, 0, TW - 2, TH - 5), radius=9, fill=255)
    texture = Image.new('RGBA', (TW, TH))
    pix = texture.load()
    for y in range(TH):
        for x in range(TW):
            light = .065 - .075 * y / (TH - 4) + .024 * (1 - x / TW) if dark else .18 - .20 * y / (TH - 4) + .045 * (1 - x / TW)
            if 6 <= x <= TW - 8 and 2 <= y <= 7:
                light += .055 * (1 - abs(y - 4) / 4)
            pix[x, y] = tint(rgb, light) + (255,)
    result.paste(texture, (0, 0), face)
    return result


def render(grid, master):
    w, h = len(grid[0]) * TW, len(grid) * TH
    image = Image.new('RGBA', (w, h), PLATE)
    for y, row in enumerate(grid):
        for x, key in enumerate(row):
            if key != '.':
                image.alpha_composite(tile(master['palette'][key]['hex'], key == master['outline']), (x * TW, y * TH))
    board = image.convert('RGB').resize((w // 3, h // 3), Image.Resampling.LANCZOS)
    # Same warm rim (different from the pattern) in both versions.
    frame = Image.new('RGB', (board.width + 14, board.height + 14), '#EFECDF')
    rings = ImageDraw.Draw(frame)
    rings.rounded_rectangle((1, 1, frame.width - 2, frame.height - 2), radius=8, fill='#C8AB7C')
    rings.rounded_rectangle((3, 3, frame.width - 4, frame.height - 4), radius=7, fill='#EAD9B4')
    frame.paste(board, (7, 7))
    return frame


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, required=True, help='new review output folder; no existing directory is overwritten')
    parser.add_argument('masters', type=Path, nargs='+')
    args = parser.parse_args()
    prepared = []
    for source in args.masters:
        master = json.loads(source.read_text(encoding='utf-8'))
        id = master['id']
        if master['schema'] != 'ant-board-pair-v1' or not re.fullmatch('[a-z0-9]+(?:-[a-z0-9]+)*', id) or any(m['id'] == id for m, _ in prepared):
            raise ValueError(f'Invalid or duplicate pair ID: {id}')
        prepared.append((master, paired_grids(master)))
    args.out.mkdir()
    for master, pair in prepared:
        id = master['id']
        for name, grid in pair.items():
            render(grid, master).save(args.out / f'{id}-{name}.png', optimize=True)
        (args.out / f'{id}-visual.json').write_text(json.dumps(pair, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
