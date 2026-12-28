import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { decodeRide } from '../src/replay/format.js';
import { along, kinds } from '../src/resort/props.js';
const read = f => decodeRide(new Uint8Array(fs.readFileSync(f))), own = 'public/films/own/'; // his own films only lie in his own checkout
const lists = ['public/films/demo.firn', ...(fs.existsSync(own) ? fs.readdirSync(own).filter(f => f.endsWith('.firn')).map(f => own + f) : [])].map(f => read(f).props).filter(Boolean); // prettier-ignore
test('every thing has a model and a place inside its area', () => {
  for (const { things, clear } of lists)
    for (const o of things) {
      const name = o.type === 'person' ? 'person-' + (o.pose === 'ride' && o.skis ? 'ski' : (o.pose ?? 'stand')) : o.type;
      assert.ok(
        kinds[name] ||
          ['net', 'slats', 'terrace', 'crowd', 'deckchairs', 'banner', 'boards', 'barriers', 'tracks', 'pole', 'band'].includes(
            name,
          ),
        name,
      );
      for (const [x, z] of o.pts ?? o.way?.map(w => w.slice(1)) ?? [[o.x, o.z]]) {
        assert.ok(Number.isFinite(x) && Number.isFinite(z));
        // what is strung along the lift goes on up the mountain, past the area where everything was placed by hand
        const far = ['banner', 'boards', 'net', 'tracks', 'barriers', 'stick', 'cap'].includes(name) ? 550 : 0;
        assert.ok(x > clear[0] - 60 && x < clear[2] + far && z > clear[1] - 60 && z < clear[3] + far, `${name} ${x} ${z}`);
      }
    }
});
test('people on the move go at human speeds, without jumps', () => {
  for (const { things } of lists)
    for (const { way } of things.filter(o => o.way)) {
      const a = {},
        b = {};
      for (let t = way[0][0] - 1; t < way.at(-1)[0] + 1; t += 0.1) {
        along(way, t, a);
        along(way, t + 0.1, b);
        assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 1.6, `${Math.hypot(a.x - b.x, a.z - b.z) * 10} m/s at ${t}`);
      }
    }
});
