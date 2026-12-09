"""Bake the six original Ant rush chimes (pulse plus triangle oscillators).

Then re-bake the voice tiers with prepareAntRushVoice.py if a tone changed.
"""
from math import pi, sin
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


if __name__ == '__main__':
    for step in range(1, 7):
        sprint(step)
