import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { SYSTEMS, system } from '../tools/check/systems.mjs';

const files = readdirSync(new URL('../src', import.meta.url), { recursive: true }).map(f => `src/${f.replaceAll('\\', '/')}`).filter(f => f.endsWith('.js'));
test('every file of the game belongs to a system, so that what it costs is never nobody\'s', () => assert.deepEqual(files.filter(f => system(f) === f), []));
test('every system has a file', () => assert.deepEqual(SYSTEMS.map(s => s[0]).filter(n => !files.some(f => system(f) === n)), []));
