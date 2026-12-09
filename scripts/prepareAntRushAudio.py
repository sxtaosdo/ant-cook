"""Bake the Ant rush cue and four synthetic arcade calls; no runtime dependency.

Voice inputs: meSpeak 2.0.2, English/US, speed 195, pitch 68, raw PCM WAV
for Great!, Amazing!, Incredible!, Unbelievable!, named rush-{word}.wav.
Original cue: two pulse voices plus a triangle transient (NES APU-inspired,
not a rip or transcription). Re-run with --voices pointing to the raw input folder.
"""
import argparse
from array import array
from math import pi, sin, floor, sqrt
from pathlib import Path
from struct import pack
from wave import open as wav

ROOT = Path(__file__).resolve().parents[1] / 'assets/Colony/audio'
RATE = 24000


def output(name, samples, peak):
    scale = peak * 32767 / max(abs(x) for x in samples)
    with wav(str(ROOT / f'{name}.wav'), 'wb') as file:
        file.setparams((1, 2, RATE, 0, 'NONE', 'not compressed'))
        file.writeframes(b''.join(pack('<h', round(x * scale)) for x in samples))


def pulse(phase, duty, harmonics=5):
    # Band-limit the chip oscillator to keep the high notes clear on phone speakers.
    return sum(2 * sin(pi * h * duty) * sin(2 * pi * h * phase + pi * (0.5 - h * duty)) / (pi * h)
               for h in range(1, harmonics + 1))


def sprint(tier):
    base = 349.23 * 2 ** ((tier - 1) * 1.45 / 12)
    notes = [(0, .041, 0), (.024, .049, 7), (.053, .058, 17)]
    result = []
    for i in range(round(.111 * RATE)):
        t = i / RATE
        amp = 0.0
        for onset, length, semitones in notes:
            dt = t - onset
            if 0 <= dt < length:
                progress = dt / length
                env = min(1, dt / .003) * (1 - progress) ** 1.32
                phase = base * 2 ** (semitones / 12) * dt * (1 + .10 * progress)
                amp += env * (.70 * pulse(phase, .25) + .27 * pulse(1.50 * phase, .125, 3))
        if t < .037:
            phase = (base * .62 * t * (1 - .40 * t / .037)) % 1
            amp += .45 * (1 - 4 * abs(phase - .5)) * (1 - t / .037) ** 2 * min(1, t / .002)
        result.append(amp)
    output(f'rush-step-{tier}', result, .78)


def voice(path):
    with wav(str(path), 'rb') as file:
        assert file.getsampwidth() == 2 and file.getnchannels() == 1
        rate = file.getframerate()
        raw = array('h', file.readframes(file.getnframes()))
    last = 0
    active = [i for i, x in enumerate(raw) if abs(x) >= 135]
    raw = raw[max(0, active[0] - rate // 170):active[-1] + rate // 95]
    result = []
    for i in range(0, floor((len(raw) - 1) * RATE / rate)):
        at = i * rate / RATE
        lo = floor(at)
        x = raw[lo] + (raw[lo + 1] - raw[lo]) * (at - lo)
        # Slightly gritty speaker colour, not music or reverb that could spill into the next cue.
        filtered = x - .64 * last
        last = x
        compressed = (1 if filtered >= 0 else -1) * sqrt(abs(filtered))
        result.append(compressed * min(1, i / 94))
    for i in range(100):
        result[-1 - i] *= i / 100
    output(path.stem, result, .83)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--voices', type=Path)
    args = parser.parse_args()
    for step in range(1, 7):
        sprint(step)
    if args.voices:
        for word in ['great', 'amazing', 'incredible', 'unbelievable']:
            voice(args.voices / f'rush-{word}.wav')
