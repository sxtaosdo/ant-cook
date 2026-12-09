#!/usr/bin/env python3
"""Render four original Ant intro cues as mono 16-bit WAVs; no recordings or speech model."""
from argparse import ArgumentParser
from math import exp, pi, sin, tau
from pathlib import Path
from struct import pack
from wave import open as wave_open

RATE = 24000
# Match HardLevelNotice.REEL_STEPS so the mechanical ticks follow the visible slowdown.
REEL_STRETCH = 2
REEL_STEPS = tuple(step * REEL_STRETCH for step in (0, .072, .144, .217, .296, .387, .493, .631, .795))


def add(samples, start, duration, sound):
    for i in range(round(duration * RATE)):
        index = round(start * RATE) + i
        if index >= len(samples):
            break
        t = i / RATE
        gate = min(1, t / .004, (duration - t) / .012)
        samples[index] += gate * sound(t, t / duration)


def make_alert():
    samples = [0.] * round(.810 * RATE)
    # Three insistent horn bursts instead of a rising/falling notification chirp.
    for start, duration, low, high in [(0, .204, 555, 818), (.270, .204, 555, 818), (.540, .254, 595, 864)]:
        def horn(t, x):
            bend = x * (1 - x / 2)
            phase = tau * t * (low + (high - low) * bend)
            swell = min(1, t / .025) * (1 - .52 * x ** 4)
            return swell * (sin(phase) + .32 * sin(phase * 1.5) + .23 * sin(2 * phase) + .10 * sin(3 * phase))
        add(samples, start, duration, horn)
    return samples


def make_chatter():
    # Glide a buzzy vowel-like source across invented syllables. This is speech-shaped sound, not words.
    samples = [0.] * round(1.72 * RATE)
    syllables = (
        (0, .155, 248, 310, 510, 1540), (.182, .128, 305, 242, 680, 1150),
        (.349, .17, 216, 280, 370, 1780), (.549, .26, 292, 193, 425, 1030),
        # A second, different phrase in the same voice, not a time-stretch or a loop.
        (.865, .131, 240, 294, 640, 1240), (1.016, .121, 288, 313, 430, 1760),
        (1.175, .163, 285, 222, 590, 1350), (1.368, .302, 263, 186, 385, 1120),
    )
    for start, duration, f0, f1, vowel_low, vowel_high in syllables:
        def babble(t, x):
            ph = tau * t * (f0 + .5 * (f1 - f0) * x) + .32 * sin(tau * 11 * t)
            f = f0 + (f1 - f0) * x
            low = vowel_low * (1 + .23 * sin(pi * x))
            high = vowel_high * (1 - .18 * x)
            tone = sum((.80 * exp(-((k*f - low)/245)**2) + .55 * exp(-((k*f - high)/360)**2))
                       * sin(k*ph) / (k ** .45) for k in range(1, 13))
            return sin(pi * x) ** .65 * (tone + .14 * sin(ph * 1.53))
        add(samples, start, duration, babble)
    return samples


def make_reel():
    samples = [0.] * round(.86 * REEL_STRETCH * RATE)
    for i, time in enumerate(REEL_STEPS):
        def ratchet(t, x):
            f = 920 - i * 27
            return exp(-71 * t) * (sin(tau * f * t) + .54 * sin(tau * 2.77 * f * t) + .22 * sin(tau * 231 * t))
        add(samples, time, .057, ratchet)
    return samples


def make_result():
    samples = [0.] * round(.37 * RATE)
    add(samples, 0, .075, lambda t, x: .48 * exp(-65*t) * (sin(tau*180*t) + .31*sin(tau*1203*t)))
    for start, freq, gain in [(0, 659.25, .83), (.047, 987.77, .64), (.10, 1318.51, .66)]:
        def chime(t, x):
            p = tau * freq * t
            return gain * exp(-12 * t) * (sin(p) + .32 * exp(-17*t) * sin(2.01*p))
        add(samples, start, .37 - start, chime)
    return samples


def render_cues(destination):
    destination.mkdir(parents=True, exist_ok=True)
    for name, make, peak in [('alert', make_alert, .58), ('chatter', make_chatter, .58),
                             ('reel', make_reel, .47), ('result', make_result, .61)]:
        samples = make()
        scale = peak * 32767 / max(map(abs, samples))
        with wave_open(str(destination / f'hard-{name}.wav'), 'wb') as wav:
            wav.setparams((1, 2, RATE, 0, 'NONE', 'not compressed'))
            wav.writeframes(pack(f'<{len(samples)}h', *(round(s * scale) for s in samples)))


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('destination', type=Path)
    render_cues(parser.parse_args().destination)
