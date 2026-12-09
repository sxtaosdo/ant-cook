#!/usr/bin/env python3
"""Prepare Ant's rush clips from the recordings listed in CREDITS.md.

Supply two VCSL marimba strikes and four spoken clips in a local source directory.
Decode/downmix the recordings to 24 kHz mono signed 16-bit PCM first, using the
filenames below (e.g. ffmpeg -i input.ogg -ac 1 -ar 24000 -c:a pcm_s16le output.wav).
Only recording edits are used; no oscillator or speech generation.
"""
from argparse import ArgumentParser
from pathlib import Path
from struct import iter_unpack, pack
from wave import open as wav

ROOT = Path(__file__).resolve().parents[1] / 'assets/Colony/audio'
RATE = 24000
NOTES = (72, 74, 76, 77, 79, 81)
NOTE_SECONDS = .360
VOICE_ONSET = .405
# Measured sounding frequencies, not the octave numbers in the VCSL filenames.
MARIMBA = (('marimba-c-mono.wav', 524.7), ('marimba-g-mono.wav', 783.3))
# Trim just the matching word. Keep the naturally bright Ladybug reads unpitched;
# brighten the two older recordings by a small varispeed edit.
CALLS = (
    ('great', 'ladybug-great.wav', .707, 1.26, 1),
    ('amazing', 'ladybug-amazing.wav', .49, 1.27, 1),
    ('incredible', '207189.wav', 2.16, 3.08, 1.22),
    ('unbelievable', '563882.wav', .035, 1.065, 1.145),
)


def read_pcm(path):
    with wav(str(path), 'rb') as file:
        channels, rate = file.getnchannels(), file.getframerate()
        if file.getsampwidth() != 2 or channels not in (1, 2):
            raise ValueError(f'Expected 16-bit mono or stereo PCM: {path}')
        values = [s for s, in iter_unpack('<h', file.readframes(file.getnframes()))]
    return rate, [sum(values[i:i+channels]) / channels for i in range(0, len(values), channels)]


def shape(samples, peak, attack, release):
    gain = peak * 32767 / max(abs(sample) for sample in samples)
    last = len(samples) - 1
    return b''.join(pack('<h', round(sample * gain * min(1, i / attack, (last - i) / release)))
                    for i, sample in enumerate(samples))


def resample(samples, step, frames):
    result = []
    for i in range(frames):
        pos = i * step
        j = int(pos)
        result.append(samples[j] + (samples[min(j + 1, len(samples) - 1)] - samples[j]) * (pos - j))
    return result


def bake(source):
    strikes = []
    for filename, hz in MARIMBA:
        rate, pcm = read_pcm(source / filename)
        edge = max(abs(s) for s in pcm) * .025
        start = max(0, next(i for i, s in enumerate(pcm) if abs(s) > edge) - round(.002 * rate))
        strikes.append((rate, pcm[start:], hz))
    tones = []
    for midi in NOTES:
        rate, pcm, hz = strikes[int(midi >= 77)]
        step = rate / RATE * (440 * 2 ** ((midi - 69) / 12)) / hz
        track = resample(pcm, step, round(NOTE_SECONDS * RATE))
        tones.append(shape(track, .45, round(.005 * RATE), round(.075 * RATE)))
    calls = []
    for index, (name, filename, start, end, pitch) in enumerate(CALLS, 2):
        rate, recording = read_pcm(source / filename)
        if rate != RATE or len(recording) < round(end * rate):
            raise ValueError(f'Incomplete or incorrectly converted source: {filename}')
        excerpt = recording[round(start * rate):round(end * rate)]
        speech = shape(resample(excerpt, pitch, int(len(excerpt) / pitch)), .66, round(.007 * RATE), round(.032 * RATE))
        calls.append((f'rush-{name}', tones[index].ljust(round(VOICE_ONSET * RATE) * 2, b'\0') + speech))
    for name, pcm in [*((f'rush-step-{i}', note) for i, note in enumerate(tones, 1)), *calls]:
        with wav(str(ROOT / f'{name}.wav'), 'wb') as file:
            file.setparams((1, 2, RATE, 0, 'NONE', 'not compressed'))
            file.writeframes(pcm)


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    bake(parser.parse_args().source)
