// The streets read from the air (tools/resort/readstreets.py): what the file says must be possible.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { STREETS } from '../tools/resort/measured.mjs';

const { abs, cos, sin, hypot, max, min } = Math, read = STREETS.filter(m => !m.walk), name = m => `${m.name} from ${m.line[0]}`;
const file = readFileSync('data/baked/buildings.box.f32'), boxes = new Float32Array(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
const inHouse = (x, z) => { for (let i = 0; i < boxes.length; i += 6) { const dx = x - boxes[i], dz = z - boxes[i + 1], c = cos(boxes[i + 2]), s = sin(boxes[i + 2]); if (abs(dx * c + dz * s) < boxes[i + 3] && abs(dz * c - dx * s) < boxes[i + 4]) return true; } return false; };

test('the file is small and holds many streets', () => { assert.ok(statSync('mountains/les-2-alpes/survey/streets.json').size < 3e5); assert.ok(read.length > 200); });
test('lanes follow one another and are as wide as lanes are', () => {
  for (const m of read) { let last = -1; for (const [a, b, l, r] of m.lanes) { assert.ok(a >= last - 0.2 && b > a && b < m.long + 0.3, name(m)); assert.ok(r - l > 2.3 && r - l < 13 && l < 0 && r > 0, `${name(m)}: ${l} ${r}`); last = b; } }
});
test('no bay lies on a lane, none stands in a house, and each is as wide as a car needs', () => {
  for (const m of read) for (const [a, b, u, v, step, lean, along] of m.bays) {
    const at = `${name(m)}, bays at ${a}`;
    for (const [p, q, l, r] of m.lanes) if (min(b, q) - max(a, p) > 1) assert.ok(abs(u) > (u > 0 ? r : -l) - 0.11, at);
    if (along) assert.ok(step > 4.8 && step < 6.6, at); else assert.ok(step / hypot(1, lean) > 2 && step / hypot(1, lean) < 3.1, `${at}: ${step} leaning ${lean}`);
    for (let s = a + step / 2; s < b; s += step) assert.ok(!inHouse(...m.at(s + (lean * abs(v - u)) / 2, (u + v) / 2)), at);
  }
});
test('zebra crossings reach over the lane', () => { for (const m of read) for (const [a, u, b, v] of m.zebra) { assert.ok(v - u > 2 && v - u < 18 && abs(b - a) < 16, name(m)); assert.ok(u < 0.5 && v > -0.5, name(m)); } });
test('no kinks: the lane changes its width by no more than half a metre in ten metres', () => {
  for (const m of read) { const w = s => { const l = m.lane(s); return l ? l[3] - l[2] : NaN; }; for (let s = 1; s + 10 < m.long; s++) { const ten = Array.from({ length: 11 }, (_, k) => w(s + k)); if (ten.every(v => v > 0)) assert.ok(abs(ten[10] - ten[0]) < 0.56, `${name(m)} at ${s}: ${ten[0]} ${ten[10]}`); } }
});
test('no bay lies on a crossing', () => {
  for (const m of read) for (const [a, u, b, v] of m.zebra) for (const [p, q, i, o, step, lean] of m.bays) { const c = (i + o) / 2; if (c < u || c > v) continue; const z = a + ((b - a) * (c - u)) / (v - u); for (let s = p; s < q - 0.1; s += step) assert.ok(abs(s + step / 2 + (lean * abs(o - i)) / 2 - z) > step / 2, `${name(m)}: ${z}`); }
});
