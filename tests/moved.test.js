// What the browser kept under the game's first name comes along under the new one (src/moved.js).
import assert from 'node:assert/strict';
import test from 'node:test';
import { movedSettings } from '../src/moved.js';

/** As the browser's own store: what it keeps stands as keys on it, its functions do not. */
const store = kept => {
  const s = Object.create({
    getItem(k) { return Object.hasOwn(this, k) ? this[k] : null; }, // prettier-ignore
    setItem(k, v) { this[k] = String(v); }, // prettier-ignore
    removeItem(k) { delete this[k]; }, // prettier-ignore
  });
  return Object.assign(s, kept);
};

test('old settings move over once, newer ones win, everything else stays', () => {
  const s = store({ 'firnline-settings': '{"a":1}', 'firnline-snow': 'x', 'firnline-look': 'old', 'open-snow-look': 'new', other: '1' });
  movedSettings(s);
  assert.deepEqual({ ...s }, { 'open-snow-settings': '{"a":1}', 'open-snow-shaped': 'x', 'open-snow-look': 'new', other: '1' });
  movedSettings(s);
  assert.equal(s.getItem('open-snow-settings'), '{"a":1}');
});

test('a window that may keep nothing does not stop the game', () => {
  movedSettings(new Proxy({}, { ownKeys() { throw Error('no'); } })); // prettier-ignore
});
