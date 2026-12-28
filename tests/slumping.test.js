import test from 'node:test';
import assert from 'node:assert/strict';
import { slumping, LEAST_HOLD } from '../src/wobble/field.wgsl.js';

test('sliding snow: whoever skips the noise holds at least as steep as everything the program can ask for', () => {
  // the smallest slope that anything holds: mix(holds + 2.2 firm², LEAST_HOLD, loose), holds from 0.8 on
  const holds = +slumping.match(/let holds = mix\(([\d.]+),/)[1], early = +slumping.match(/> ([\d.]+) \* A\.cell \* length\(o\)/)[1]; // prettier-ignore
  assert.ok(LEAST_HOLD <= holds && early < LEAST_HOLD && early > LEAST_HOLD - 0.001);
  assert.ok(slumping.indexOf('if (!steep)') < slumping.indexOf('wbLayered(w'), 'asked before the noise');
});
