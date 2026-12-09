#!/usr/bin/env python3
"""Bake English arcade calls with Kokoro-82M v1.0; only WAVs ship.

Requires numpy and onnxruntime. Supply the model_quantized.onnx and
voices/af_heart.bin from onnx-community/Kokoro-82M-v1.0-ONNX, and
config.json from hexgrad/Kokoro-82M. Direct IPA avoids a runtime phonemizer.
Run prepareAntRushAudio.py first if the six original chimes changed.
"""
from argparse import ArgumentParser
import json
from pathlib import Path
import wave

import numpy as np
import onnxruntime as ort

ROOT = Path(__file__).resolve().parents[1] / 'assets/Colony/audio'
RATE = 24000
CALLS = [('great', 'ˈɡɹAt!', 1.19), ('amazing', 'əmˈAzɪŋ!', 1.20),
         ('incredible', 'ɪnkɹˈɛdəbəl!', 1.18), ('unbelievable', 'ˌʌnbəlˈivəbəl!', 1.20)]


def bake(model, voice, config):
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 2
    engine = ort.InferenceSession(str(model), sess_options=opts, providers=['CPUExecutionProvider'])
    style = np.fromfile(voice, dtype=np.float32).reshape(-1, 1, 256)
    symbols = json.loads(config.read_text())['vocab']
    for step, (name, ipa, speed) in enumerate(CALLS, 3):
        ids = [symbols[c] for c in ipa]
        wav = engine.run(None, {'input_ids': np.array([[0, *ids, 0]], dtype=np.int64),
                                'style': style[len(ids)], 'speed': np.array([speed], dtype=np.float32)})[0].reshape(-1)
        top = float(np.max(np.abs(wav)))
        voiced = np.flatnonzero(np.abs(wav) > top * .018)
        # Preserve consonants, including Great's final 't'. No heavy bitcrush or compression.
        wav = wav[max(0, voiced[0] - 600):voiced[-1] + 900].copy()
        wav[:180] *= np.linspace(0, 1, 180)
        wav[-240:] *= np.linspace(1, 0, 240)
        speech = np.round(wav * (.82 * 32767 / top)).astype('<i2')
        with wave.open(str(ROOT / f'rush-step-{step}.wav'), 'rb') as tone:
            assert (tone.getframerate(), tone.getnchannels(), tone.getsampwidth()) == (RATE, 1, 2)
            chirp = tone.readframes(tone.getnframes())
        # One asset prevents a stop/start or a slow decoder from eating either half.
        onset = round(.145 * RATE) * 2
        with wave.open(str(ROOT / f'rush-{name}.wav'), 'wb') as out:
            out.setparams((1, 2, RATE, 0, 'NONE', 'not compressed'))
            out.writeframes(chirp.ljust(onset, b'\0') + speech.tobytes())


if __name__ == '__main__':
    args = ArgumentParser(description=__doc__)
    args.add_argument('model', type=Path)
    args.add_argument('voice', type=Path)
    args.add_argument('config', type=Path)
    bake(**vars(args.parse_args()))
