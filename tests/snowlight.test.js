import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// Pitch-black patches on the snow, 26 December: on ground that turns away from the sun the shadow of the lumps was 0/0. Some graphics cards hide that, so the very line of the shader is worked out here.
const faulty = line => {
  const js = new Function('rise', 'd0', 'dark', `const max=Math.max, smoothstep=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);}; ${line} return dark;`), bad = [];
  for (let rise = -3; rise <= 3; rise += 0.01) for (const d0 of [0.01, 0.02, 0.04]) for (const dark of [0, 0.3, 1]) { const v = js(rise, d0, dark); if (!(v >= 0 && v <= 1)) bad.push([rise, d0, dark, v]); }
  return bad.length;
};
test('the shadow of the lumps is a number on every slope', () => {
  const line = readFileSync('src/snow/chop.js', 'utf8').match(/let none=.*?;\s*dark=.*?;/)?.[0];
  assert.ok(line, 'the line is gone from src/snow/chop.js: look where it went');
  assert.equal(faulty(line), 0);
  assert.ok(faulty(line.replace('/max(1.0-none,0.05)', '/(1.0-none)')) > 0, 'the old line must fail here');
});
