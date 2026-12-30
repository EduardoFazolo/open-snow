import test from 'node:test';
import assert from 'node:assert/strict';
import { Folded, cut } from '../src/folded.js';

const dice = (s => () => (s = (s * 16807) % 2147483647))(11);
test('a folded map answers like the open one, cell for cell and piece for piece, and is small where it is even', () => {
  for (const [Kind, w, h, per] of [[Uint8Array, 131, 77, 4], [Float32Array, 200, 163, 2], [Uint16Array, 64, 8, 1]]) { // prettier-ignore
    const list = new Kind(w * h * per);
    for (let o = 0; o < list.length; o++) {
      const i = Math.floor(o / per) % w, j = Math.floor(o / per / w); // prettier-ignore
      list[o] = o % per === 1 ? 999 / 4 : i > 40 && i < 90 && j > 30 && (o % per === 0 || i + j < 100) ? dice() % 997 / 4 : 7;
    }
    const f = new Folded(list, w, per);
    for (let o = -3; o < list.length + 3; o++) assert.equal(f.at(o), list[o], `${o}`);
    assert.equal(f.at(NaN), undefined);
    for (let n = 0; n < 60; n++) {
      const [i0, i1] = [dice() % w, dice() % w].sort((a, b) => a - b), [j0, j1] = [dice() % h, dice() % h].sort((a, b) => a - b), box = [i0, i1, j0, j1]; // prettier-ignore
      assert.deepEqual(cut(f, w, per, ...box), cut(list, w, per, ...box));
    }
    if (per > 1) assert.ok(f.byteLength < list.byteLength * 0.6, `${f.byteLength} of ${list.byteLength}`);
  }
});
