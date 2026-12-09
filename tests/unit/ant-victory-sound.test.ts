import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

function wave(name) {
  const bytes = readFileSync(new URL(`../../assets/Colony/audio/${name}.wav`, import.meta.url));
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
  assert.equal(bytes.toString('ascii', 8, 12), 'WAVE');
  const chunks = new Map();
  for (let i = 12; i + 8 <= bytes.length;) {
    const length = bytes.readUInt32LE(i + 4);
    chunks.set(bytes.toString('ascii', i, i + 4), bytes.subarray(i + 8, i + 8 + length));
    i += 8 + length + (length % 2);
  }
  return { format: chunks.get('fmt '), samples: chunks.get('data') };
}

test('receipt audio plays the complete original check before the celebration, with no mixing', () => {
  const check = wave('success'), sequence = wave('victory-sequence');
  assert.deepEqual(sequence.format, check.format);
  assert.deepEqual(sequence.samples.subarray(0, check.samples.length), check.samples);
  const separator = Math.round(sequence.format.readUInt32LE(4) * .026) * sequence.format.readUInt16LE(12);
  const tail = sequence.samples.subarray(check.samples.length);
  assert.ok(tail.subarray(0, separator).every(n => n === 0));
  assert.ok(tail.subarray(separator).some(n => n !== 0));
  assert.ok(tail.length > sequence.format.readUInt32LE(8), 'the cheer continues for over one second');
  const cheer = tail.subarray(separator);
  let squares = 0;
  for (let i = 0; i < cheer.length; i += 2) squares += cheer.readInt16LE(i) ** 2;
  const rms = Math.sqrt(squares / (cheer.length / 2));
  const previousCheerRms = 3682.58; // v.175 PCM, before reducing the tail by another third.
  assert.ok(Math.abs(rms - previousCheerRms * (2 / 3)) < 1, `cheer RMS was ${rms}`);
});

test('successive rush cues have audible Do–Re–Mi–Fa–Sol–La fundamentals', () => {
  const notes = [72, 74, 76, 77, 79, 81];
  for (const [index, midi] of notes.entries()) {
    const { format, samples } = wave(`rush-step-${index + 1}`), rate = format.readUInt32LE(4);
    const power = n => {
      let x = 0, y = 0;
      const angular = 2 * Math.PI * 440 * 2 ** ((n - 69) / 12) / rate;
      for (let i = 0; i < samples.length / 2; i++) {
        const sample = samples.readInt16LE(i * 2);
        x += sample * Math.cos(i * angular); y += sample * Math.sin(i * angular);
      }
      return Math.hypot(x, y);
    };
    assert.ok(power(midi) > Math.max(power(midi - 1), power(midi + 1)) * 2);
    assert.equal(samples.length / format.readUInt16LE(12) / rate, .360);
    assert.ok(samples.subarray(Math.round(rate * .24) * 2).some(n => n !== 0), 'the note still rings after the former cue would have ended');
  }
});

for (const [i, name] of ['great', 'amazing', 'incredible', 'unbelievable'].entries()) {
  test(`rush tier ${i + 3} includes its longer note and recorded ${name} in one clip`, () => {
    const tone = wave(`rush-step-${i + 3}`), call = wave(`rush-${name}`);
    assert.deepEqual(call.format, tone.format);
    assert.deepEqual(call.samples.subarray(0, tone.samples.length), tone.samples);
    const onset = Math.round(call.format.readUInt32LE(4) * .405) * call.format.readUInt16LE(12);
    assert.ok(call.samples.subarray(tone.samples.length, onset).every(n => n === 0));
    assert.ok(call.samples.subarray(onset).some(n => n !== 0));
  });
}
