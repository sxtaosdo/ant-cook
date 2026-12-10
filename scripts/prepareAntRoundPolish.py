#!/usr/bin/env python3
"""Prepare Ant's tinted 45° cargo skins and sequential receipt sound.

Pass --queen SOURCE to key the magenta-background entrance artwork.
Pass --cheer SOURCE (mono 16-bit, 44100 Hz) to bake the sequential receipt cue.
The source files are not part of the runtime bundle. Requires Pillow for sprites.
"""
from argparse import ArgumentParser
from array import array
from math import exp, pi, sin
from pathlib import Path
import sys
import wave

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1] / 'assets/Colony'
UI = ROOT / 'art/toy-market/ui'


def tile(name, size, inset, depth):
    # Identical lower-right 45° extrusion; do not rotate the playing grid or the numbers.
    # Neutral values multiply cleanly with all cargo colors, even on dense boards.
    w, h = size
    scale = 4
    art = Image.new('RGBA', (w * scale, h * scale))
    d = ImageDraw.Draw(art)
    x, y, right, bottom = inset, inset, w - inset, h - inset
    a = (x + .10 * w, y + .028 * h)
    b = (right - depth, y)
    c = (right - depth - .08 * w, bottom - depth - .028 * h)
    e = (x, bottom - depth)

    def shift(p):
        return p[0] + depth, p[1] + depth

    def face(points, shade):
        d.polygon([(round(px * scale), round(py * scale)) for px, py in points], fill=(shade,) * 3 + (255,))

    face([b, shift(b), shift(c), c], 173)
    face([e, c, shift(c), shift(e)], 138)
    face([a, b, c, e], 218)
    center = tuple(sum(p[i] for p in [a, b, c, e]) / 4 for i in range(2))
    inner = [tuple(v + (center[i] - v) * .058 for i, v in enumerate(p)) for p in [a, b, c, e]]
    face([a, b, inner[1], inner[0]], 255)
    face([a, inner[0], inner[3], e], 246)
    face(inner, 249)
    art.resize(size, Image.Resampling.LANCZOS).save(UI / name, optimize=True)


def mosaic_tile():
    # The grid uses an opaque square, with the 45° cuts inside the tile rather than
    # through to the board. Muted bevels keep large patches of one color coherent.
    w, depth, scale = 96, 3, 4
    # Creator imports RGBA PNGs as sprite frames; the alpha itself stays fully opaque.
    art = Image.new('RGBA', (w * scale, w * scale), (238, 238, 238, 255))
    draw = ImageDraw.Draw(art)

    def face(points, light):
        draw.polygon([(x * scale, y * scale) for x, y in points], fill=(light, light, light, 255))

    face([(w - depth, 0), (w, depth), (w, w), (w - depth, w - depth)], 241)
    face([(0, w - depth), (w - depth, w - depth), (w, w), (depth, w)], 232)
    face([(0, 0), (w - depth, 0), (w - depth, w - depth), (0, w - depth)], 247)
    face([(0, 0), (w - depth, 0), (w - depth - 2, 2), (2, 2), (2, w - depth - 2), (0, w - depth)], 253)
    art.resize((w, w), Image.Resampling.LANCZOS).save(UI / 'r04/gameplay/mosaic-cell.png', optimize=True)


def thin_board_frame():
    # Preserve the serialized frame's bounds; flatten the lip and replace the deep
    # recessed bowl with a pale mat. The scene background is a separate sprite.
    w, h, ss = 1200, 1151, 2
    art = Image.new('RGBA', (w * ss, h * ss))
    draw = ImageDraw.Draw(art)

    def pill(box, radius, color):
        draw.rounded_rectangle(tuple(v * ss for v in box), radius=radius * ss, fill=color)

    pill((0, 4, w - 1, h - 1), 82, (106, 71, 49, 86))
    pill((0, 0, w - 1, h - 6), 80, (187, 143, 101, 255))
    pill((3, 2, w - 4, h - 16), 77, (230, 199, 153, 255))
    pill((7, 5, w - 8, h - 20), 73, (255, 235, 199, 255))
    pill((19, 17, w - 20, h - 29), 63, (215, 179, 137, 255))
    pill((22, 20, w - 23, h - 32), 60, (238, 218, 190, 255))
    # A three-source-pixel inner edge, then a flat, slightly warm playing mat.
    pill((25, 23, w - 26, h - 35), 57, (248, 235, 215, 255))
    art.resize((w, h), Image.Resampling.LANCZOS).save(UI / 'r04/gameplay/board-frame.png', optimize=True)


def queen(source, output=UI / 'hard-level-queen.png'):
    im = Image.open(source).convert('RGBA')
    result = []
    for r, g, b, _ in im.getdata():
        # Brown/gold/green character has no magenta; unmix pink from subpixel edges.
        spill = max(0, min(1, (b - g - 10) / 231))
        keep = 1 - spill
        if keep < .05:
            result.append((0, 0, 0, 0))
        else:
            clamp = lambda v: round(max(0, min(255, v)))
            result.append((clamp((r - 255 * spill) / keep), clamp(g / keep),
                           clamp((b - 255 * spill) / keep), clamp(keep * 255)))
    im.putdata(result)
    # Keep only the connected portrait. JPEG-like key noise can leave isolated pixels far outside it.
    w, h = im.size
    alpha = im.getchannel('A').tobytes()
    mask = bytearray(w * h)
    stack = [(h // 2) * w + w // 2]
    while stack:
        i = stack.pop()
        if i < 0 or i >= len(alpha) or mask[i] or alpha[i] == 0:
            continue
        mask[i] = alpha[i]
        x = i % w
        stack.extend((i - w, i + w))
        if x > 0:
            stack.append(i - 1)
        if x < w - 1:
            stack.append(i + 1)
    if not any(mask):
        raise ValueError('The queen source must have foreground at the center of the key')
    im.putalpha(Image.frombytes('L', im.size, bytes(mask)))
    im = im.crop(im.getbbox())
    im.thumbnail((540, 720), Image.Resampling.LANCZOS)
    im.save(output, optimize=True)


def victory(source):
    with wave.open(str(ROOT / 'audio/success.wav'), 'rb') as check:
        assert check.getnchannels() == 1 and check.getsampwidth() == 2
        rate = check.getframerate()
        prefix = check.readframes(check.getnframes())
    with wave.open(str(source), 'rb') as cheer:
        assert (cheer.getframerate(), cheer.getnchannels(), cheer.getsampwidth()) == (rate, 1, 2)
        crowd = array('h', cheer.readframes(cheer.getnframes()))
    if sys.byteorder != 'little':
        crowd.byteswap()
    peak = max(abs(x) for x in crowd)
    # An actual group cheer over a quiet original mallet/arcade fanfare, after the check.
    notes = [(0, 72, .21), (.105, 76, .20), (.21, 79, .19), (.34, 84, .24),
             (.34, 72, .11), (.365, 76, .09), (.39, 79, .10)]
    tail = array('h')
    for i in range(len(crowd)):
        time = i / rate
        sample = 0
        for start, midi, volume in notes:
            age = time - start
            if age < 0:
                continue
            phase = 2 * pi * age * 440 * 2 ** ((midi - 69) / 12)
            envelope = min(1, age / .008) * exp(-7.4 * age)
            sample += volume * envelope * (sin(phase) + .24 * sin(2 * phase) + .08 * sin(3 * phase))
        tail_gain = min(1, i / (rate * .012), (len(crowd) - i - 1) / (rate * .09))
        # Lower only the celebration mix; leave the check PCM and playback gain intact.
        tail.append(round((1 / 3) * tail_gain * (crowd[i] * (.66 * 32767 / peak) + sample * .41 * 32767)))
    if sys.byteorder != 'little':
        tail.byteswap()
    with wave.open(str(ROOT / 'audio/victory-sequence.wav'), 'wb') as out:
        out.setparams((1, 2, rate, 0, 'NONE', 'not compressed'))
        out.writeframes(prefix + bytes(2 * round(rate * .026)) + tail.tobytes())


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--queen', type=Path)
    parser.add_argument('--cheer', type=Path)
    args = parser.parse_args()
    tile('r04/gameplay/cargo-cell.png', (96, 93), 0, 10)
    mosaic_tile()
    thin_board_frame()
    tile('r07/number-card-neutral.png', (176, 176), 11, 17)
    if args.cheer:
        victory(args.cheer)
    if args.queen:
        queen(args.queen)
