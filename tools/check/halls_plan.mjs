// Which stations get a hall and how it fits, without a browser: node tools/check/halls_plan.mjs
import { readFileSync } from 'node:fs';
import { Ground } from '../../src/ground.js';
import { plan } from '../../src/resort/halls.js';
const read = n => {
  const b = readFileSync(new URL('../../data/baked/' + n, import.meta.url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
};
const ground = new Ground(
    JSON.parse(Buffer.from(read('terrain.json'))),
    new Float32Array(read('height_2m.f32')),
    new Uint8Array(read('control_4m.rgba')),
  ),
  data = JSON.parse(Buffer.from(read('resort.json'))),
  v = new Float32Array(read('buildings.v.f32'));
const { halls, none } = plan(data.lifts, v, ground, data.gone),
  f = x => x.toFixed(1);
for (const h of halls) {
  console.log(
    `${h.lift.name} ${h.end ? 'top' : 'bottom'}: u ${f(h.ua)}..${f(h.ub)}, v ${f(h.rear)}..${f(h.front)}/${f(h.far)}, wheel at ${f(h.mid)},${f(h.wheel)}, half gauge ${f(h.gauge)}, rail on ${f(h.on)}, rope ${f(h.rope)}, floor ${f(h.floor)}, snow up to ${f(h.snow)}, ceiling ${f(h.ceil)}, roof ${f(h.house.roof)}, map end ${f((h.end ? h.lift.pts.at(-1) : h.lift.pts[0])[1])}, cuts ${h.cuts.map(c => f(c.from) + '-' + f(c.to)).join(' | ')}, out ${h.exit ? `at ${f(h.exit.u)},${f(h.exit.v)} towards ${h.exit.du},${h.exit.dv}, ${f(h.exit.inside)} m inside, ${f(h.exit.run)} in all, down ${f(h.exit.drop)}` : 'NONE'}`,
  );
  console.log(
    '   snow before the front:',
    [0, 2, 5, 10, 15, 20, 30, 45].map(d => f(ground.height(...h.place(h.mid, h.front + d)) - h.floor)).join(' '),
    ' left',
    [0, 4, 10].map(d => f(ground.height(...h.place(h.ua + 1, h.front + d)) - h.floor)).join(' '),
    'right',
    [0, 4, 10].map(d => f(ground.height(...h.place(h.ub - 1, h.front + d)) - h.floor)).join(' '),
  );
}
for (const n of none) console.log('no hall:', n.lift, n.end ? 'top' : 'bottom', n.why);
