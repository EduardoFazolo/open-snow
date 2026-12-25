// 60 rides in four parts that run side by side.
import test from 'node:test';
import { rides } from '../tools/rider/watch.mjs';
test('real rides, part 1 of 4: random keys, jumps, stops, walking and lifts, at any frame rate', () => rides(0));
