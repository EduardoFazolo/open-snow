// Put the weather file of a film into its ride. node tools/replay/day.mjs <film id>
import { readFileSync, writeFileSync } from 'node:fs';
import { decodeRide, encodeRide } from '../../src/replay/format.js';
const id = process.argv[2], file = new URL(`../../public/films/own/${id}.firn`, import.meta.url), raw = readFileSync(file);
const ride = decodeRide(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
ride.weather = JSON.parse(readFileSync(new URL(`weather/${id}.json`, import.meta.url)));
writeFileSync(file, Buffer.from(encodeRide(ride)));
console.log('wrote the day into', id);
