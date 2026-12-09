#!/usr/bin/env python3
"""Prepare Ant's rush clips from the recordings listed in CREDITS.md.

Supply the VCSL WAV and three Freesound previews in a local source directory.
Decode each preview to 24 kHz mono signed 16-bit PCM first (on macOS:
`afconvert -f WAVE -d LEI16@24000 -c 1 input.mp3 <Freesound-ID>.wav`).
No oscillator, speech generation, or model is used.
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
GLOCK = 'glock_medium_G4_01.wav'
# This VCSL instrument uses C3 as middle C. The recorded G4 measures 787.75 Hz.
GLOCK_HZ = 787.75
CALLS = (
    ('great', '168129.wav', 10.64, 11.38),
    ('amazing', '168129.wav', 12.40, 13.52),
    ('incredible', '207189.wav', 2.16, 3.08),
    ('unbelievable', '563882.wav', .035, 1.065),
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


def bake(source):
    glock_rate, glock = read_pcm(source / GLOCK)
    edge = max(abs(s) for s in glock) * .015
    start = max(0, next(i for i, s in enumerate(glock) if abs(s) > edge) - round(.002 * glock_rate))
    tones = []
    for midi in NOTES:
        step = glock_rate / RATE * (440 * 2 ** ((midi - 69) / 12)) / GLOCK_HZ
        track = []
        for i in range(round(NOTE_SECONDS * RATE)):
            where = start + i * step
            j = int(where)
            track.append(glock[j] + (glock[j + 1] - glock[j]) * (where - j))
        tones.append(shape(track, .56, round(.004 * RATE), round(.062 * RATE)))
    calls = []
    for index, (name, filename, start, end) in enumerate(CALLS, 2):
        rate, recording = read_pcm(source / filename)
        if rate != RATE or len(recording) < round(end * rate):
            raise ValueError(f'Incomplete or incorrectly converted source: {filename}')
        speech = shape(recording[round(start * rate):round(end * rate)], .72, round(.008 * RATE), round(.024 * RATE))
        calls.append((f'rush-{name}', tones[index].ljust(round(VOICE_ONSET * RATE) * 2, b'\0') + speech))
    for name, pcm in [*((f'rush-step-{i}', note) for i, note in enumerate(tones, 1)), *calls]:
        with wav(str(ROOT / f'{name}.wav'), 'wb') as file:
            file.setparams((1, 2, RATE, 0, 'NONE', 'not compressed'))
            file.writeframes(pcm)


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    bake(parser.parse_args().source)
