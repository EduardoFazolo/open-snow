import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Packed } from '../src/sound/tape.js';
const files = d => readdirSync(d, { withFileTypes: true }).flatMap(f => (f.isDirectory() ? files(join(d, f.name)) : f.name.endsWith('.opus') ? [join(d, f.name)] : [])),
  open = f => new Packed(new Uint8Array(readFileSync(f)).buffer);

test('every recording can be played in pieces: packets of 20 ms, none over two pages', () => {
  for (const f of files('public/audio')) {
    const p = open(f);
    assert.ok(p.count * 960 >= p.end && p.count * 960 - p.end < 1920, `${f}: ${p.count} packets for ${p.end} samples`);
    assert.ok(p.duration > 0.05, f);
  }
});
test('a piece cut out is a sound file of its own with the same packets', async () => {
  const p = open('public/audio/v2/world/air_summit.opus'),
    from = 40 * 48000;
  let piece = null;
  const decoder = {
    sampleRate: 48000,
    decodeAudioData: async b => {
      piece = new Packed(b);
      const length = piece.count * 960 - piece.skip;
      return { numberOfChannels: 2, copyFromChannel: (to, _, from) => { for (let i = 0; i < to.length && from + i < length; i++) to[i] = from + i; }, getChannelData: () => new Float32Array(1) };
    },
  };
  const [l, r] = await p.unpack(decoder, from, 96000);
  assert.equal(l.length, 96000);
  assert.equal(r[95999] - r[0], 95999);
  const first = (from - l[0]) / 960, // the packet it begins with
    bytes = (q, i) => Buffer.from(q.bytes.subarray(q.at[i * 2], q.at[i * 2 + 1]));
  assert.ok(l[0] > 20 * 960, 'enough packets before it to forget a wrong start');
  for (let i = 0; i < piece.count; i++) assert.ok(bytes(piece, i).equals(bytes(p, first + i)));
});
