// 200 falls, in four parts that run side by side: how long does the board stay above the hips while he lies on the snow?
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkBoards } from '../tools/rider/falls.mjs';
test('the board comes down in falls 100 to 149', () => checkBoards(assert, 100, 150));
