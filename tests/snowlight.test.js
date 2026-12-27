import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// Pitch-black patches on the snow, 26 December: on ground that turns away from the sun the shadow of the lumps was 0/0. Some graphics cards hide that, so the very line of the shader is worked out here.
test('the shadow of the broken snow is a number on every slope, for every sun', () => {
  const code = readFileSync('src/snow/chop.js', 'utf8').split('const crumbs')[1], rise = code.match(/let rise=(.*?);/)?.[1], line = code.match(/dark=max\(dark,smoothstep\(.*?\)\);/)?.[0];
  assert.ok(rise && line, 'the lines are gone from src/snow/chop.js: look where they went');
  const f = new Function('sun', 'slope', `const max=Math.max, length=v=>Math.hypot(v.x,v.y), dot=(a,b)=>a.x*b.x+a.y*b.y, smoothstep=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};
    sun.xz={x:sun.x,y:sun.z}; slope.xz={x:slope.x,y:slope.z}; const flat=max(length(sun.xz),0.001), way={x:sun.x/flat,y:sun.z/flat}, rise=${rise}; let dark=0;
    for (const [o,own,d] of [[0.03,0,0.005],[0,0.03,0.09],[-0.04,0,0.02]]) { ${line} } return dark;`);
  for (let high = -90; high <= 90; high += 3) for (let lean = 0; lean <= 90; lean += 3) for (let turn = 0; turn < 360; turn += 30) {
    const h = high * Math.PI / 180, l = lean * Math.PI / 180, t = turn * Math.PI / 180, v = f({ x: Math.cos(h), y: Math.sin(h), z: 0 }, { x: Math.sin(l) * Math.cos(t), y: Math.cos(l), z: Math.sin(l) * Math.sin(t) });
    assert.ok(v >= 0 && v <= 1, `${high} ${lean} ${turn}: ${v}`);
  }
});
