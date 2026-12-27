// What kind of snow lies where, as a map of the whole resort, without a browser, in some ten seconds (src/snow/state.js):
//   node tools/check/snowstate.mjs <out.png> [hour 10.5] [clear|misty|bright|sea|snowing] [minutes of snowfall 0] [x,z,metres across]
// One colour a kind, shaded by the slope. The kinds, and how much of the mapped ground each one covers, are written out.
import { writeFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import { world } from '../../tests/snowworld.js';
const [out, hour = 10.5, day = 'clear', minutes = 0, box] = process.argv.slice(2);
if (!out) throw Error('node tools/check/snowstate.mjs <out.png> [hour] [day] [minutes of snowfall] [x,z,metres]');
const { ground, state } = world(), snow = state(), [cx, cz, across] = (box ?? '0,-1600,14800').split(',').map(Number), W = 1000, H = box ? 1000 : 800, step = across / W;
snow.step(0, { hour: +hour, day, x: cx, z: cz });
for (let t = 0; t < minutes * 60; t += 0.5) snow.step(0.5, { hour: +hour, snowing: 1, day: 'snowing', x: cx, z: cz });
const KINDS = [
  ['black or polished ice on a way', [60, 20, 90], s => s.way && s.ice > 0.45],
  ['wet road', [70, 74, 82], s => s.bare > 0.5],
  ['new snow over 25 cm', [255, 255, 255], s => s.new > 0.25],
  ['new snow 8 to 25 cm', [226, 236, 255], s => s.new > 0.08],
  ['new snow 1 to 8 cm', [196, 214, 250], s => s.new > 0.01],
  ['packed snow on ways', [214, 150, 90], s => s.way],
  ['scraped or frozen ice', [20, 90, 230], s => s.ice > 0.45],
  ['half icy', [90, 165, 240], s => s.ice > 0.18 && s.run],
  ['slush', [240, 120, 150], s => s.wet > 0.45],
  ['groomed ribs', [60, 190, 110], s => s.ribs > 0.35],
  ['ridden-out run with heaps', [240, 205, 70], s => s.run && s.loose > 0.015],
  ['firm run', [150, 215, 130], s => s.run],
  ['trodden', [190, 120, 70], s => s.hard > 0.6 && s.loose < 0.05 && s.low],
  ['wind-scoured', [120, 110, 150], s => s.hard > 0.38 && s.loose < 0.1 && s.windy],
  ['sun crust', [235, 160, 110], s => s.hard > 0.35 && !s.glacier],
  ['loaded lee', [180, 235, 240], s => s.loose > 0.2],
  ['settled powder', [208, 216, 224], () => true],
];
const SHADES = 7, raw = Buffer.alloc((W + 1) * H), many = KINDS.map(() => 0);
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
  const x = cx + (i + 0.5 - W / 2) * step, z = cz + (j + 0.5 - H / 2) * step;
  if (x < ground.west || z < ground.north || x >= ground.west + 2 * ground.w || z >= ground.north + 2 * ground.h) continue;
  const { y, gx, gz } = ground.sample(x, z), rock = ground.surface(x, z, 1) > 0.55, tree = ground.surface(x, z, 2) > 0.4, g = ground.surface(x, z, 0), s = snow.at(x, z);
  Object.assign(s, { run: g > 0.4, way: snow.near(x, z).way > 0.2 && g < 0.35, low: y < 1950, windy: y > 1950 && s.ice > 0.03 && s.ice < 0.31 && s.wet < 0.1, glacier: ground.surface(x, z, 3) > 0.5 });
  const k = KINDS.findIndex(([, , is]) => is(s)), light = Math.min(Math.max((1 + 0.7 * gx + 0.7 * gz) / Math.hypot(1, gx, gz), 0.45), 1.1) * (rock ? 0.55 : tree ? 0.8 : 1);
  many[k]++;
  raw[j * (W + 1) + 1 + i] = 1 + k * SHADES + Math.min(Math.floor((light / 1.1) * SHADES), SHADES - 1);
}
const chunk = (type, data) => { const b = Buffer.concat([Buffer.from(type), data]), o = Buffer.alloc(b.length + 8); o.writeUInt32BE(data.length); b.copy(o, 4); o.writeUInt32BE(crc32(b), b.length + 4); return o; }, head = Buffer.alloc(13);
head.writeUInt32BE(W, 0); head.writeUInt32BE(H, 4); head[8] = 8; head[9] = 3;
const colours = Buffer.from([0, 0, 0, ...KINDS.flatMap(([, rgb]) => Array.from({ length: SHADES }, (_, i) => rgb.map(c => Math.min((c * 1.1 * (i + 0.7)) / SHADES, 255))).flat())]);
writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('PLTE', colours), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]));
const all = many.reduce((a, b) => a + b);
KINDS.forEach(([name, rgb], k) => many[k] && console.log(`${((100 * many[k]) / all).toFixed(1).padStart(5)} %  rgb(${rgb})  ${name}`));
