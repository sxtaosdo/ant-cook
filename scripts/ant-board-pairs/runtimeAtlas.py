"""Stage the Lv1–3 runtime atlas and visual maps from the approved normal masters."""
import argparse
import json
from pathlib import Path

from PIL import Image
from render import TH, TW, paired_grids, tile

# Same game IDs throughout one round, but use a shade actually present on that board
# for the queue heads, slots, workers and progress orbs.
STOCK = {
    'mango': 'DRGL',
    'fruit-stall': 'DBJUS',
    'pineapple': 'DgYo',
}
SIDE, GUTTER = 8, 2


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('out', type=Path)
    parser.add_argument('masters', type=Path, nargs=3)
    args = parser.parse_args()
    masters = [json.loads(path.read_text(encoding='utf-8')) for path in args.masters]
    if {master['id'] for master in masters} != STOCK.keys():
        raise ValueError('Only the approved first three normal masters belong in this atlas')
    tiles, mosaics = {}, {}
    pitch_x, pitch_y = TW + GUTTER * 2, TH + GUTTER * 2
    atlas = Image.new('RGBA', (SIDE * pitch_x, SIDE * pitch_y))
    for master in sorted(masters, key=lambda m: m['targetLevel']):
        grid = paired_grids(master)['normal']
        symbols = sorted(set(''.join(grid)) - {'.'})
        palette = master['palette']
        stock_colors = {palette[k]['color']: palette[k]['hex'] for k in STOCK[master['id']] if k in symbols}
        if set(stock_colors) != {palette[k]['color'] for k in symbols}:
            raise ValueError(f"Missing stock swatch for {master['id']}")
        mapped = {}
        for key in symbols:
            paint = palette[key]['hex'], key == master['outline']
            if paint not in tiles:
                index = len(tiles)
                if index >= SIDE * SIDE:
                    raise ValueError('Runtime bead atlas is full')
                face = tile(*paint)
                # Extrude the local edge into the gutter to prevent color bleed in Cocos filtering.
                padded = Image.new('RGBA', (pitch_x, pitch_y))
                padded.putdata([face.getpixel((min(TW - 1, max(0, x - GUTTER)), min(TH - 1, max(0, y - GUTTER))))
                                for y in range(pitch_y) for x in range(pitch_x)])
                atlas.paste(padded, (index % SIDE * pitch_x, index // SIDE * pitch_y))
                tiles[paint] = index
            mapped[key] = {'index': tiles[paint], 'color': palette[key]['color']}
        mosaics[master['id']] = {'grid': grid, 'tiles': mapped, 'stockColors': stock_colors}
    args.out.mkdir()
    atlas.save(args.out / 'pair-beads.png', optimize=True)
    (args.out / 'pair-mosaics.json').write_text(json.dumps(mosaics, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
