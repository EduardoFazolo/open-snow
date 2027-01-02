import { test } from 'node:test';
import assert from 'node:assert/strict';

// In a file of its own: there is one set of settings a page, and here the page is a Quest's.
globalThis.document = {};
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
  userAgent: 'Mozilla/5.0 (X11; Linux x86_64; Quest 2) AppleWebKit/537.36 (KHTML, like Gecko) OculusBrowser/42.0.0.0.0 Chrome/148.0.0.0 VR Safari/537.36',
  platform: 'Linux x86_64', maxTouchPoints: 0, userAgentData: { mobile: false },
} });
const { worn, handheld, graphics, maps, SHARP } = await import('../src/graphics.js');

test('the browser inside a headset calls itself a computer, and is treated like the phone it is', () => {
  assert.ok(worn);
  assert.ok(handheld);
  assert.equal(graphics.level, 'least', 'the level below Low is its own');
  assert.equal(maps, 0);
  assert.ok(!graphics.unknown, 'nobody tries Ultra there first');
  assert.ok(SHARP.least.most <= 1e6, 'there are two eyes to paint');
});
