#!/usr/bin/env python3
"""Prepare or verify opt-in Ant item art; never reads/writes the runtime level catalog. Requires Pillow."""
from collections import Counter
from functools import lru_cache
from pathlib import Path
import argparse
import colorsys
import itertools
import json
import re
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'docs/design/ant-restaurant/supply-art'
MEDIA = ROOT / '.ohmygame/media/generated'
PALETTE = dict(re.findall(r"(\w+): '#([A-Fa-f\d]{6})'", (ROOT / 'assets/Colony/scripts/presentation/colonyColors.ts').read_text()))
RGB = {key: tuple(bytes.fromhex(code)) for key, code in PALETTE.items()}
ART = ROOT / 'assets/Colony/art/toy-market'
COUNT = 7
MIN_PATCH = 8
# Sprite grid order: four columns, three rows; the stalls are assigned to the second level in each station.
LEVELS = [0, 2, 3, 4, 6, 7, 8, 9, 1, 5, 10, 11]
SHEETS = [
    ('tropical-vegetable', 'summer', '夏日菜棚', 'Generate-a-catalog-SPRITE-SHEET-for-the.png',
     'okra:秋葵 eggplant:茄子 bell-pepper:甜椒 corn:玉米 luffa:丝瓜 bitter-melon:苦瓜 zucchini:西葫芦 cherry-tomato:小番茄 vine-stall:藤棚菜摊 bamboo-basket:竹筐 canopy-pennant:菜棚挂旗 vine-trellis:藤架'),
    ('orchard-fruit', 'orchard', '四季果园', 'Landscape-catalog-SPRITE-SHEET-premium-t.png',
     'apple:苹果 pear:梨 peach:桃 grape:葡萄 plum:李子 cherry:樱桃 persimmon:柿子 fig:无花果 orchard-stall:果园装车摊 balance-scale:木秤 fruit-crate:果箱 orchard-sign:果园路牌'),
    ('root-vegetable', 'granary', '根茎粮仓', 'Landscape-4-columns-3-rows-SPRITE-SHEET.png',
     'carrot:胡萝卜 potato:土豆 daikon:白萝卜 beetroot:甜菜根 sweet-potato:红薯 taro:芋头 lotus-root:莲藕 onion:洋葱 produce-depot:土产粮仓 burlap-sack:麻布袋 wood-scoop:木铲 measuring-basket:计量筐'),
    ('leafy-vegetable', 'leafy', '青叶菜圃', 'Landscape-4-3-catalog-SPRITE-SHEET-exact.png',
     'lettuce:生菜 spinach:菠菜 bok-choy:小白菜 cabbage:卷心菜 purple-cabbage:紫甘蓝 sword-lettuce:油麦菜 chives:韭菜 celery:西芹 leafy-stall:青叶供货站 wash-basin:洗菜盆 produce-twine:扎菜绳 shade-canopy:遮棚'),
]


def png(path):
    with Image.open(path) as image:
        return image.convert('RGBA')


def sheet_tile(sheet, i):
    col, row = i % 4, i // 4
    tile = sheet.crop((round(col * sheet.width / 4), round(row * sheet.height / 3),
                       round((col + 1) * sheet.width / 4), round((row + 1) * sheet.height / 3)))
    mask = Image.new('L', tile.size)
    mask.putdata([round(255 * min(1, max(0, (max(r, g, b) - min(r, g, b) - 8) / 25, (231 - min(r, g, b)) / 35)))
                  for r, g, b, a in tile.getdata()])
    tile.putalpha(mask)
    return tile


def fit(source, size, inset):
    source = source.crop(source.getchannel('A').point(lambda x: 255 if x >= 128 else 0).getbbox())
    scale = inset / max(source.size)
    source = source.resize(tuple(max(1, round(axis * scale)) for axis in source.size), Image.Resampling.LANCZOS)
    result = Image.new('RGBA', (size, size))
    result.paste(source, ((size - source.width) // 2, (size - source.height) // 2))
    return result


def components(points):
    remaining = set(points)
    while remaining:
        start = min(remaining)
        remaining.remove(start)
        queue = [start]
        for x, y in queue:
            for neighbor in [(x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)]:
                if neighbor in remaining:
                    remaining.remove(neighbor)
                    queue.append(neighbor)
        yield queue


@lru_cache(maxsize=None)
def lab(rgb):
    r, g, b = [((v / 255 + .055) / 1.055) ** 2.4 if v > 10 else v / 3294.6 for v in rgb]
    xyz = [(.4124*r + .3576*g + .1805*b)/.95047, .2126*r + .7152*g + .0722*b, (.0193*r + .1192*g + .9505*b)/1.08883]
    x, y, z = [v ** (1/3) if v > .008856 else (903.3*v+16)/116 for v in xyz]
    return 116*y-16, 500*(x-y), 200*(y-z)


def cost(first, second):
    return sum((a - b) ** 2 for a, b in zip(lab(first), lab(second)))


def color_mask(source):
    sample = fit(source, 32, 30)
    # Match the editor's one-cell padding so a 32×32 import does not resample these material regions.
    crop = sample.crop(sample.getchannel('A').point(lambda a: 255 if a >= 135 else 0).getbbox())
    scale = 30 / max(crop.size)
    crop = crop.resize(tuple(max(2, 2 * round(axis * scale/2)) for axis in crop.size), Image.Resampling.NEAREST)
    sample = Image.new('RGBA', (32, 32))
    sample.paste(crop, ((32-crop.width)//2, (32-crop.height)//2))
    # Foreground is sampled independently of the backdrop; avoid quantizing transparency as a color.
    points = {(x, y): sample.getpixel((x, y))[:3] for y in range(32) for x in range(32) if sample.getpixel((x, y))[3] >= 135}
    assert len(points) >= 100
    # Seed large natural material regions first: a leaf or a purple rind must not vanish when
    # the global image is mostly orange. Split the largest color variations until seven roles exist.
    families = {}
    for pt, rgb in points.items():
        hue, sat, value = colorsys.rgb_to_hsv(*(c / 255 for c in rgb))
        family = ('dark' if value < .22 else 'light' if value > .7 and sat < .25
                  else 'green' if .153 <= hue < .5 else 'cool' if .5 <= hue < .73
                  else 'purple' if .73 <= hue < .94 else 'red' if hue < .045 or hue >= .94
                  else 'warm')
        families.setdefault(family, []).append(pt)
    groups = [(key, region) for key, region in families.items() if len(region) >= MIN_PATCH]
    for key, region in families.items():
        if len(region) < MIN_PATCH:
            for pt in region:
                min(groups, key=lambda group: cost(points[pt], points[group[1][len(group[1])//2]]))[1].append(pt)

    def variance(region, axis):
        average = sum(lab(points[p])[axis] for p in region)/len(region)
        return sum((lab(points[p])[axis]-average)**2 for p in region)

    while len(groups) < COUNT:
        _, index, axis = max((variance(region, axis), i, axis) for i, (_, region) in enumerate(groups) if len(region) >= MIN_PATCH * 2 for axis in range(3))
        family, region = groups.pop(index)
        ordered = sorted(region, key=lambda p: lab(points[p])[axis]); mid = len(ordered) // 2
        groups.extend(((family, ordered[:mid]), (family, ordered[mid:])))
    cluster = {pt: i for i, (_, region) in enumerate(groups) for pt in region}
    means = [tuple(round(sum(points[p][channel] for p in region)/len(region)) for channel in range(3)) for _, region in groups]
    weights = Counter(cluster.values())
    # One official queue color per material/light region, selected by perceptual distance with no dithering.
    # Maximize legibility when two palette entries are almost identical rather than counting them as free extra colors.
    favored = {'green': 'leaf', 'purple': 'plum', 'red': 'berry', 'cool': 'blue'}
    preferred = {family: max((i for i, group in enumerate(groups) if group[0] == family), key=lambda i: weights[i])
                 for family in favored if family in families and any(g[0] == family for g in groups)}
    distances = [{key: cost(mean, texel)*max(10, weights[i])+ (10000000 if i == preferred.get(groups[i][0]) and key != favored[groups[i][0]] else 0)
                  for key, texel in RGB.items()} for i, mean in enumerate(means)]
    options = [sorted(RGB, key=table.get)[:COUNT+1] for table in distances]

    def choices(i, used, current_score, labels):
        if current_score >= best[0]:
            return
        if i == COUNT:
            best[:] = current_score, list(labels)
            return
        for key in options[i]:
            if key in used:
                continue
            penalty = sum(max(0, 324 - distance[key, other]) * 9 for other in labels)
            choices(i+1, used | {key}, current_score+distances[i][key]+penalty, labels+[key])

    distance = {(a, b): cost(RGB[a], RGB[b]) for a, b in itertools.product(RGB, repeat=2)}
    best = [float('inf'), []]
    choices(0, set(), 0, [])
    colors = dict(zip(range(COUNT), best[1]))
    # Repair a palette region made up only of tiny highlights. Grow one deterministic, connected
    # interior patch around its largest cluster, without taking another swatch's owned patch.
    claimed = set()
    enough = set()
    for i in range(COUNT):
        area = max(components(pt for pt in cluster if cluster[pt] == i), key=len, default=[])
        if len(area) >= MIN_PATCH:
            claimed.update(area[:MIN_PATCH])
            enough.add(i)
    for i in set(range(COUNT)) - enough:
        options = points.keys() - claimed
        region = max(components(options), key=len)
        assert len(region) >= MIN_PATCH
        seed = min(region, key=lambda p: (cost(means[i], points[p]), p))
        patch = [seed]
        claimed.add(seed)
        while len(patch) < MIN_PATCH:
            border = {(x+dx,y+dy) for x,y in patch for dx,dy in ((1,0),(-1,0),(0,1),(0,-1))} & (set(region) - claimed)
            nxt = min(border, key=lambda p: (cost(means[i], points[p]), p))
            patch.append(nxt)
            claimed.add(nxt)
        for pt in patch:
            cluster[pt] = i
    board = Image.new('RGBA', (32, 32))
    for pt, i in cluster.items():
        board.putpixel(pt, (*RGB[colors[i]], 255))
    return board


def stats(board):
    summary = {}
    for key, rgb in RGB.items():
        p = [(x, y) for y in range(32) for x in range(32) if board.getpixel((x, y)) == (*rgb, 255)]
        if p:
            summary[key] = {'cells': len(p), 'connected': max(map(len, components(p)))}
    assert len(summary) >= COUNT and all(item['connected'] >= MIN_PATCH for item in summary.values()), summary
    assert sum(item['cells'] for item in summary.values()) == sum(px[3] != 0 for px in board.getdata())
    return summary


def save_item(subloc, slug, name, level, source, write_icon=True):
    prefix = OUT / subloc / slug
    prefix.parent.mkdir(parents=True, exist_ok=True)
    if write_icon:
        fit(source, 256, 234).save(str(prefix) + '-256.png', optimize=True)
    board = color_mask(source)
    board.save(str(prefix) + '-grid.png', optimize=True)
    return dict(level=level, id=slug, name=name, kind='stall' if level % 12 == 2 else 'kit' if level % 12 in [0, 6, 11] else 'produce',
                icon=(str(prefix.relative_to(OUT)) + '-256.png') if write_icon else source_paths[slug],
                mask=str(prefix.relative_to(OUT)) + '-grid.png', colors=stats(board))


def render():
    manifest = []
    harbor_dir = OUT.parent / 'fruit-harbor'
    harbor = []
    for item in json.loads((harbor_dir / 'manifest.json').read_text())['items']:
        slug, level = item['id'], item['level']
        icon = harbor_dir / (item['art'] + '-256.png') if 'art' in item else next(ART.glob(f'items/{slug}-256.png'), None)
        if icon is None:
            suffix = slug.removeprefix('tropical-fruit-')
            icon = ART / ('themes/tropical-fruit/collection/stall-256.png' if suffix == 'stall' else f'collection/{suffix}-256.png')
        source_paths[slug] = icon.relative_to(ROOT).as_posix()
        harbor.append(save_item('harbor', slug, item['name'], level, png(icon), False))
    manifest.append(dict(theme='tropical-fruit', name='热带果港', items=harbor))
    for theme_index, (theme, folder, name, sheet_name, names) in enumerate(SHEETS, 1):
        source = png(MEDIA / sheet_name)
        items = []
        for image_index, pair in enumerate(names.split()):
            slug, title = pair.split(':')
            items.append(save_item(folder, slug, title, 12*theme_index+1+LEVELS[image_index], sheet_tile(source, image_index)))
        manifest.append(dict(theme=theme, name=name, source=sheet_name, items=sorted(items, key=lambda item: item['level'])))
    (OUT / 'manifest.json').write_text(json.dumps({'schema': 'ant-supply-art-v1', 'status': 'isolated-art-candidate', 'stations': manifest}, ensure_ascii=False, indent=2)+'\n')
    cards = Image.new('RGB', (144+12*101, 5*180), '#EFE7D8')
    draw = ImageDraw.Draw(cards)
    font = ImageFont.load_default(size=19)
    for y, station in enumerate(manifest):
        draw.text((21,y*180+68), f'0{y+1}  {y*12+1:02d}-{y*12+12:02d}', fill='#443127', font=font)
        for x,item in enumerate(station['items']):
            left, top = 125+x*101, y*180
            draw.rounded_rectangle((left, top+8,left+94,top+168), radius=10, fill='#FBF2E4')
            icon = png((ROOT if y==0 else OUT) / item['icon']); icon.thumbnail((78,82))
            cards.paste(icon,(left+(95-icon.width)//2,top+11),icon)
            grid = png(OUT/item['mask']).resize((64,64), Image.Resampling.NEAREST)
            cards.paste(grid,(left+16,top+97),grid)
    cards.save(OUT/'contact-sheet.jpg', quality=92, optimize=True)


def export_cells():
    """Machine-readable color grids for isolated board prototypes."""
    palette = {rgb: color for color, rgb in RGB.items()}
    manifest = json.loads((OUT/'manifest.json').read_text())
    result = []
    for station in manifest['stations']:
        for item in station['items']:
            mask = png(OUT/item['mask'])
            assert mask.size == (32, 32) and item['colors'] == stats(mask)
            cells = [{'id': f'cell-{y}-{x}', 'row': y, 'column': x, 'color': palette[(r, g, b)]}
                     for i, (r, g, b, a) in enumerate(mask.getdata()) if a
                     for x, y in [(i % 32, i // 32)]]
            result.append({'themeId': station['theme'], 'level': item['level'], 'itemId': item['id'], 'name': item['name'], 'cells': cells})
    print(json.dumps(result, ensure_ascii=False))


def check():
    saved = json.loads((OUT/'manifest.json').read_text())
    items = [item for station in saved['stations'] for item in station['items']]
    assert [item['level'] for item in items] == list(range(1,61))
    assert len({item['id'] for item in items}) == 60
    min_cells = 1024
    for item in items:
        board = png(OUT/item['mask']); assert board.size == (32,32)
        assert item['colors'] == stats(board)
        icon = png((ROOT if item['level'] <= 12 else OUT)/item['icon'])
        assert icon.getextrema()[3][0] == 0 and icon.getextrema()[3][1] >= 250
        min_cells = min(min_cells, sum(color['cells'] for color in item['colors'].values()))
    print(f'{len(items)} items; each has {COUNT} audited queue colors with a connected patch of ≥{MIN_PATCH} cells, min silhouette {min_cells} cells')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--write', action='store_true', help='regenerate candidate assets from committed source sheets')
    parser.add_argument('--cells', action='store_true', help='export validated candidate grids to stdout')
    args = parser.parse_args()
    if args.cells:
        if args.write:
            parser.error('--cells is read-only')
        export_cells()
    else:
        if args.write:
            render()
        check()
