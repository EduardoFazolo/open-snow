// A chip that cannot read 32-bit numbers smoothly (a phone's): no program of the snow may ask it to.
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.GPUBuffer ??= class {};
globalThis.GPUTexture ??= class {};
const { chip, fit } = await import('../src/wobble/job.js');

const read = 'let h = textureSampleLevel(heights, smooth1, uv, 1.5).r + textureSampleLevel(crystals, smooth1, uv, 0.0).r;';
test('a chip that can keeps its program to the letter', () => {
  chip.smooth = true;
  assert.equal(fit(read), read);
});
test('one that cannot puts the heights together itself, and only those', () => {
  chip.smooth = false;
  const code = fit(read);
  chip.smooth = true;
  assert.match(code, /tall\(heights, smooth1, uv, 1\.5\)/);
  assert.match(code, /textureSampleLevel\(crystals/);
  assert.equal(code.split('fn tall(').length, 2);
});
