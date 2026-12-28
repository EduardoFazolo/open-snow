// Shader programs of things that make their own in their constructor (the snow of src/wobble/). Made there, the page waits for one after the other: 13 s on a
// first start, when the computer knows none of them. Here the constructor runs once for show, on a graphics chip that only listens: what it asks for is asked of
// the real one, all side by side. Then it runs for good and is handed the finished programs. There is no list to keep: a new program is covered by itself.
const STUCK = 15000, // milliseconds without a single program finished: go on as if nobody had asked
  MAKERS = ['createRenderPipeline', 'createComputePipeline'];

/** Stands for anything: it can be asked, called and measured, and nothing comes of it. own: what it does answer. */
const nobody = (own = {}) =>
  new Proxy(function () {}, {
    get: (_, k) => (k in own ? own[k] : k === Symbol.toPrimitive ? () => 0 : typeof k === 'symbol' ? undefined : nobody()),
    set: () => true,
    apply: () => nobody(),
  });

/** new Thing(renderer), with all its programs made side by side before. Whatever goes wrong with that, it is made as without it. */
export async function ahead(renderer, Thing, stuck = STUCK) {
  const { device } = renderer.backend,
    modules = new Map(), // label and code -> module
    names = new Map(), // module -> number
    asked = new Map(), // description -> what becomes of it
    made = new Map(), // description -> program
    module = d => {
      const k = d.label + '\n' + d.code;
      if (!modules.has(k)) names.set(modules.set(k, device.createShaderModule(d)).get(k), names.size + 1);
      return modules.get(k);
    },
    same = (maker, d) => maker + JSON.stringify(d, (_, v) => (names.has(v) ? 'module ' + names.get(v) : v));
  let heard = () => {};
  const ask = (maker, d) => {
    const k = same(maker, d);
    if (!asked.has(k)) asked.set(k, device[maker + 'Async'](d).then(p => made.set(k, p), () => {}).then(() => heard())); // a broken one: the constructor gets it as before, with its message
    return nobody();
  };
  try {
    const chip = nobody({ createShaderModule: module, ...Object.fromEntries(MAKERS.map(m => [m, d => ask(m, d)])) });
    new Thing(nobody({ backend: nobody({ device: chip }) }));
  } catch (e) {
    console.warn('No warm start for', Thing.name, e);
  }
  let timer;
  const quiet = new Promise(done => (heard = () => (clearTimeout(timer), (timer = setTimeout(done, stuck)))));
  heard();
  await Promise.race([Promise.all(asked.values()), quiet]);
  clearTimeout(timer);
  heard = () => {};
  // Only while the constructor runs, in one go: nobody else asks meanwhile.
  const ready = { createShaderModule: d => modules.get(d.label + '\n' + d.code), ...Object.fromEntries(MAKERS.map(m => [m, d => made.get(same(m, d))])) };
  try {
    for (const k in ready) {
      const make = device[k].bind(device);
      device[k] = d => ready[k](d) ?? make(d);
    }
    return new Thing(renderer);
  } finally {
    for (const k in ready) delete device[k];
  }
}
