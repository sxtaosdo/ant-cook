#!/usr/bin/env python3
"""Extract transparent stall/redesign art; never modifies collection IDs or levels."""
from PIL import Image
from prepareAntSupplyArt import ART, MEDIA, fit, png

SOURCE = MEDIA / 'Landscape-production-SPRITE-SHEET-exact.png'
THEMES = ('tropical-fruit', 'tropical-vegetable', 'orchard-fruit', 'root-vegetable', 'leafy-vegetable')
TRIM = ('stall', 'lantern', 'sign', 'planter')


def main():
    sheet = png(SOURCE)
    assert sheet.size == (1536, 1024)
    xs, ys = (0, 447, 778, 1126, 1536), (0, 220, 417, 618, 824, 1024)
    for row, theme in enumerate(THEMES):
        collection = ART / 'themes' / theme / 'collection'
        collection.mkdir(exist_ok=True)
        for col, part in enumerate(TRIM):
            tile = sheet.crop((xs[col], ys[row], xs[col+1], ys[row+1]))
            alpha = Image.new('L', tile.size)
            alpha.putdata([round(255 * min(1, max(0, (max(r, g, b)-min(r, g, b)-8)/25, (231-min(r, g, b))/35)))
                           for r, g, b, _ in tile.getdata()])
            tile.putalpha(alpha)
            for tag, size, inset in [('new', 256, 232), *(([('street', 512, 498)] if part == 'stall' else []))]:
                fit(tile, size, inset).save(collection / f'{part}-{tag}.png', optimize=True)


if __name__ == '__main__':
    main()
