// The entrances of all lifts, without a browser: which have a queue, how it fits, and why the others have none. node tools/check/queue_plan.mjs
import { world } from '../../tests/lifts.world.js';
const { gates, none } = await world();
const f = x => x.toFixed(1);
for (const g of gates) console.log(g.name.padEnd(28), g.door ? 'door ' : g.hall ? 'hall ' : g.sideways ? 'side ' : 'open ', g.foot ? 'on foot' : 'on skis', `${g.files} files, ${g.rows} rows, every ${f(g.line.every)} s, needs ${f(g.need ?? 0)}, picks up at ${f(g.sit ?? 0)} m, at ${f(g.x)} ${f(g.z)}`);
for (const n of none) console.log('none:', n.name, '-', n.why);
