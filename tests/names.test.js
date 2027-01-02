import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

// A number kept under the name of a method hides the method, without an error until somebody calls it: `ridden` in src/wobble/game.js
// stopped the warm start of everybody who had ridden here before, and the page stood still for 20 s.
const src = new URL('../src/', import.meta.url);
function covered(text) {
  const found = [];
  for (const part of text.split(/^(?=(?:export )?(?:default )?class )/m).filter(part => /^(export )?(default )?class /.test(part))) {
    const end = part.search(/^\}/m), body = end < 0 ? part : part.slice(0, end), name = part.match(/class (\w+)/)[1];
    for (const m of new Set([...body.matchAll(/^ {2}(?:async |\*)?(?!if|for|while|switch|return|constructor)(\w+)\([^\n]*\{/gm)].map(m => m[1])))
      if (new RegExp(`\\bthis\\.${m}\\s*(?:\\|\\||&&|\\?\\?|[-+*/])?=(?![=>])`).test(body)) found.push(`${name}.${m}`);
  }
  return found;
}
test('no class keeps a value under the name of one of its own methods', () => {
  for (const f of readdirSync(src, { recursive: true }).filter(f => f.endsWith('.js'))) assert.deepEqual(covered(readFileSync(new URL(f.replaceAll('\\', '/'), src), 'utf8')), [], f);
});
test('and one that does is found', () => assert.deepEqual(covered('export class Snow {\n  ridden(a) {\n  }\n  step() { this.ridden = 1; }\n}\n'), ['Snow.ridden']));
