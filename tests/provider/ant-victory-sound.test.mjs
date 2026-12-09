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
});

for (const [i, name] of ['great', 'amazing', 'incredible', 'unbelievable'].entries()) {
  test(`rush tier ${i + 3} includes its intact chirp and ${name} in one clip`, () => {
    const tone = wave(`rush-step-${i + 3}`), call = wave(`rush-${name}`);
    assert.deepEqual(call.format, tone.format);
    assert.deepEqual(call.samples.subarray(0, tone.samples.length), tone.samples);
    const onset = Math.round(call.format.readUInt32LE(4) * .145) * call.format.readUInt16LE(12);
    assert.ok(call.samples.subarray(tone.samples.length, onset).every(n => n === 0));
    assert.ok(call.samples.subarray(onset).some(n => n !== 0));
  });
}
