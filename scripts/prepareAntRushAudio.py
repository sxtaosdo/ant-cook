"""Bake Ant's ascending Do–Re–Mi–Fa–Sol–La rush notes.

With --refresh-voice-leads, rebake the pitch prefixes of the existing combined
cues without touching any speech samples or changing the caption timing.
"""
from argparse import ArgumentParser
from math import exp, pi, sin
from pathlib import Path
from struct import pack
from wave import open as wav

ROOT = Path(__file__).resolve().parents[1] / 'assets/Colony/audio'
RATE = 24000
NOTES = (72, 74, 76, 77, 79, 81)
DURATION = .111
VOICE_ONSET = .145
CALLS = ('great', 'amazing', 'incredible', 'unbelievable')


def write_clip(name, pcm):
    with wav(str(ROOT / f'{name}.wav'), 'wb') as file:
        file.setparams((1, 2, RATE, 0, 'NONE', 'not compressed'))
        file.writeframes(pcm)


def note(midi):
    # One stable pitch per milestone. The octave/transient give the pure note a game-like attack.
    frequency = 440 * 2 ** ((midi - 69) / 12)
    frames = round(DURATION * RATE)
    samples = []
    for i in range(frames):
        t = i / RATE
        phase = 2 * pi * frequency * t
        edge = min(1, t / .004, (frames - i - 1) / (RATE * .020))
        body = .63 * sin(phase) + .16 * sin(2 * phase) + .09 * sin(3 * phase)
        attack = .18 * exp(-t * 96) * sin(4 * phase)
        samples.append(edge * (body + attack) * (.86 * exp(-t * 19) + .14))
    scale = .76 * 32767 / max(abs(x) for x in samples)
    return b''.join(pack('<h', round(x * scale)) for x in samples)


def refresh_lead(name, pcm):
    onset = round(VOICE_ONSET * RATE)
    with wav(str(ROOT / f'{name}.wav'), 'rb') as file:
        if (file.getnchannels(), file.getsampwidth(), file.getframerate()) != (1, 2, RATE) or file.getnframes() <= onset:
            raise ValueError(f'Unexpected combined cue format: {name}')
        file.setpos(onset)
        speech = file.readframes(file.getnframes() - onset)
    write_clip(name, pcm.ljust(onset * 2, b'\0') + speech)


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--refresh-voice-leads', action='store_true')
    args = parser.parse_args()
    for index, midi in enumerate(NOTES):
        pcm = note(midi)
        write_clip(f'rush-step-{index + 1}', pcm)
        if args.refresh_voice_leads and index >= 2:
            refresh_lead(f'rush-{CALLS[index - 2]}', pcm)
