import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

function cue(name: string) {
  const wav = readFileSync(new URL(`../../assets/Colony/audio/hard-${name}.wav`, import.meta.url));
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.toString('ascii', 8, 16), 'WAVEfmt ');
  assert.equal(wav.readUInt16LE(20), 1, 'PCM');
  assert.equal(wav.readUInt16LE(22), 1, 'mono');
  assert.equal(wav.readUInt16LE(34), 16);
  const rate = wav.readUInt32LE(24), bytes = wav.readUInt32LE(40);
  assert.equal(wav.toString('ascii', 36, 40), 'data');
  assert.equal(wav.length, 44 + bytes);
  const pcm = wav.subarray(44);
  const rms = (start: number, end: number) => {
    const from = Math.round(start * rate), to = Math.round(end * rate);
    let squares = 0;
    for (let i = from; i < to; i++) squares += pcm.readInt16LE(2 * i) ** 2;
    return Math.sqrt(squares / (to - from));
  };
  return { duration: bytes / 2 / rate, rms, pcm };
}

test('the doubled alert has three distinct warning bursts rather than trailing silence', () => {
  const { duration, rms } = cue('alert');
  assert.equal(duration, .81);
  for (const time of [.03, .30, .57]) assert.ok(rms(time, time + .08) > 3000);
  for (const time of [.22, .49]) assert.equal(rms(time, time + .03), 0);
});

test('the queen line adds a different voiced phrase at the same speed', () => {
  const { duration, pcm, rms } = cue('chatter');
  assert.equal(duration, 1.72);
  assert.ok(rms(.22, .29) > 1800 && rms(1.45, 1.54) > 1800);
  assert.notDeepEqual(pcm.subarray(0, pcm.length / 2), pcm.subarray(pcm.length / 2));
});

test('the nine mechanical ticks follow the doubled visual step intervals up to the reveal', () => {
  const { duration, rms } = cue('reel');
  assert.equal(duration, 1.72);
  for (const time of [0, .144, .288, .434, .592, .774, .986, 1.262, 1.590]) {
    assert.ok(rms(time + .005, time + .018) > 1800, `tick at ${time}s`);
    assert.equal(rms(time + .060, time + .080), 0, 'gap between ticks');
  }
  assert.equal(cue('result').duration, .37);
});
