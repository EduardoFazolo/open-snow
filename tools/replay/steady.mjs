// The camera's record of a ride as json, for steady.py.   node tools/replay/steady.mjs <film id> <out.json>
import fs from 'node:fs';
import { decodeRide } from '../../src/replay/format.js';
const r = decodeRide(new Uint8Array(fs.readFileSync(`public/films/own/${process.argv[2]}.firn`))),
  h = r.tracks.headOrientation,
  q = [];
for (let i = 0; i < h.values.length; i += 4) q.push([...h.values.slice(i, i + 4)]);
fs.writeFileSync(process.argv[3], JSON.stringify({ lens: r.lens, from: r.source.from_ ?? 0, hz: h.hz, q }));
