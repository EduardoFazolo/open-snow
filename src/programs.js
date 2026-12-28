// The programs of the last start, asked for again as soon as the chip is there. The longest of them takes seconds, also when the browser knows it already, and the game can only ask for it once
// the whole mountain stands. So the start writes down what it asked the chip for, word for word, and the next one asks for all of it side by side while the maps still come in.
// Nothing old can get into the picture: a program is handed over only to whoever asks for exactly the same, letter by letter. What nobody asks for is let go and forgotten.
const MAKERS = ['createRenderPipeline', 'createComputePipeline'],
  LONG = 40000, // letters
  HANDS = 4, // programs at a time while the maps come in
  MORE = Math.max(HANDS, Math.round((globalThis.navigator?.hardwareConcurrency ?? 8) * 0.75)); // and afterwards. On all cores the page itself, which works out the mountain meanwhile, took half as long again

/** Listens to what is asked of this device, and has ready what `last` (from an earlier `end`) names. rest(): the maps are here. end() -> what to keep for the next start, or null when that is what was kept already. */
export function early(device, last = null) {
  const chip = Object.getPrototypeOf(device),
    real = (k, d) => chip[k].call(device, d),
    codes = [...(last?.codes ?? [])],
    number = new Map(codes.map((c, i) => [c, i])),
    parts = new WeakMap(), // module or layout -> how it is written down
    begun = new Map(), // program, written down -> what becomes of it
    ready = new Map(), // the same -> the program, once it is there
    asked = new Set();
  /** The names (`label`) are left out: they carry running numbers and change nothing. */
  const write = d =>
    JSON.stringify(d, function (k, v) {
      if (k === 'label' || (v === null && !Array.isArray(this))) return undefined;
      if (typeof v === 'number' && !Number.isFinite(v)) throw Error('a number JSON does not know');
      if (!v || typeof v !== 'object') return v;
      if (parts.has(v)) return parts.get(v);
      if (/ GPU/.test(Object.prototype.toString.call(v))) throw Error('a layout nobody has seen');
      return v;
    });
  const read = text =>
    JSON.parse(text, (_, v) => (v?.code$ !== undefined ? real('createShaderModule', { code: codes[v.code$] }) : v?.group$ ? real('createBindGroupLayout', v.group$) : v?.layout$ ? real('createPipelineLayout', v.layout$) : v));
  const note = (maker, d) => {
    try {
      const k = maker + write(d);
      asked.add(k);
      return k;
    } catch {
      return null; // cannot be written down: it is made as always
    }
  };
  const between = {
    createShaderModule(d) {
      const m = real('createShaderModule', d);
      if (!number.has(d.code)) number.set(d.code, codes.push(d.code) - 1);
      parts.set(m, { code$: number.get(d.code) });
      return m;
    },
  };
  for (const [k, name] of [['createBindGroupLayout', 'group$'], ['createPipelineLayout', 'layout$']]) // prettier-ignore
    between[k] = d => {
      const l = real(k, d);
      try {
        parts.set(l, { [name]: JSON.parse(write(d)) });
      } catch {}
      return l;
    };
  for (const maker of MAKERS) {
    between[maker] = d => ready.get(note(maker, d)) ?? real(maker, d);
    between[maker + 'Async'] = d => {
      const k = note(maker, d);
      return begin(k)?.then(p => p ?? real(maker + 'Async', read(k.slice(maker.length)))) ?? real(maker + 'Async', d);
    };
  }
  // Laid between the device and its class: others put their own in front for a while and take it away again with `delete` (src/ahead.js, src/warm.js).
  Object.setPrototypeOf(device, Object.assign(Object.create(chip), between));

  const size = text => [...text.matchAll(/"code\$":(\d+)/g)].reduce((n, [, i]) => n + codes[i]?.length, 0);
  /** What was kept, begun now. Called again it changes nothing. */
  const begin = text => {
    if (begun.has(text) || !waiting.delete(text)) return begun.get(text);
    const maker = MAKERS.find(m => text.startsWith(m));
    let made;
    device.pushErrorScope?.('validation'); // one that no longer fits this chip is nobody's business
    try {
      made = real(maker + 'Async', read(text.slice(maker.length)));
    } catch (e) {
      made = Promise.reject(e);
    }
    device.popErrorScope?.()?.catch(() => {});
    begun.set(text, made.then(p => (ready.set(text, p), p), () => null)); // prettier-ignore
    return begun.get(text);
  };
  const list = last?.programs ?? [],
    long = new Map(list.map(t => [t, size(t)])),
    waiting = new Set(list);
  list.slice(0, last?.first).forEach(begin);
  // The longest first: they decide when the last is done. All else as it was asked for.
  const next = [...waiting].sort((a, b) => (long.get(b) > LONG && long.get(b)) - (long.get(a) > LONG && long.get(a))),
    hand = async () => {
      while (next.length) await begin(next.shift());
    };
  for (let i = 0; i < HANDS; i++) hand();
  let first = 0; // so many are asked for while the maps come in
  return {
    /** The maps are here: from now on more at a time. */
    rest() {
      first = asked.size;
      for (let i = HANDS; i < MORE; i++) hand();
    },
    end() {
      Object.setPrototypeOf(device, chip);
      next.length = 0;
      waiting.clear();
      begun.clear();
      ready.clear();
      if (last && asked.size === last.programs.length && last.programs.every(t => asked.has(t))) return null;
      const used = new Map(),
        programs = [...asked].map(t => t.replace(/"code\$":(\d+)/g, (_, i) => `"code$":${used.get(+i) ?? used.set(+i, used.size).get(+i)}`));
      return { first, programs, codes: [...used.keys()].map(i => codes[i]) };
    },
  };
}
