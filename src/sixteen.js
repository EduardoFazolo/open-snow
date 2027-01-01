// A height is a whole number of 16 bits. Where the chip can (`texture-formats-tier1`: Chrome on computers) it lies in one channel, and four neighbours come with one read; elsewhere as two bytes in two channels, which takes two.
// The programs are written for one or the other, so this has to be known before any of them: the chip is asked right here. ?heights=2 says two bytes everywhere, to compare.
const asked = /[?&]heights=2\b/.test(globalThis.location?.search ?? '') ? null : await globalThis.navigator?.gpu?.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null);
export const inOne = !!asked?.features.has('texture-formats-tier1');
/** What that is called for the chip. */
export const format = inOne ? 'r16unorm' : 'rg8unorm';
/** WGSL: the number in what was read at one point. */
export const number = v => (inOne ? `round(${v}.r * 65535.0)` : `(${v}.r * 255.0 + ${v}.g * 65280.0)`);
/** WGSL: four neighbours at once. The sampler has to be one that mixes nothing (`exact` in src/terrain-view.js). */
export const gathered = (tex, sm, uv) => (inOne ? `round(textureGather(0, ${tex}, ${sm}, ${uv}) * 65535.0)` : `(textureGather(0, ${tex}, ${sm}, ${uv}) * 255.0 + textureGather(1, ${tex}, ${sm}, ${uv}) * 65280.0)`);
