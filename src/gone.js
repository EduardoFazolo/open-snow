// A point thrown away (`Discard`, `alphaTest`) shows nothing, but the chip does not stop there: it goes on and works out bark, snow and light for it, because its neighbours might still ask how far
// a number moves from dot to dot, and that takes all four points of a little square. Where nothing asks for that any more, the program may just as well end at once. A rule for every material.

/** What only comes out right while the neighbours go on too. */
const SLOPE = /\b(textureSample|textureSampleBias|textureSampleCompare|dpdx\w*|dpdy\w*|fwidth\w*)\s*\(/,
  LOOP = /\b(for|while|loop)\b\s*[({]/;

/** flow: what a program of a point does; codes: the functions it may call. The same flow, but over as soon as the point is thrown away, if nobody misses it. */
export function ended(flow, codes = '') {
  const first = flow.indexOf('discard;'), loop = flow.search(LOOP); // in a loop the lines above come after it too
  if (first < 0 || !/\breturn output;\s*$/.test(flow)) return flow;
  const rest = flow.slice(loop < 0 ? first : Math.min(first, loop)), all = codes.replace(/\/\/.*$/gm, '').split(/(?=\bfn\s+\w+\s*\()/).map(text => [/^fn\s+(\w+)/.exec(text)?.[1], text]).filter(([name]) => name),
    calls = (text, names) => [...text.matchAll(/\b(\w+)\s*\(/g)].some(([, name]) => names.has(name)), asks = new Set();
  for (let n = -1; n < asks.size; ) { n = asks.size; for (const [name, text] of all) if (SLOPE.test(text) || calls(text.slice(text.indexOf('(')), asks)) asks.add(name); }
  return SLOPE.test(rest) || calls(rest, asks) ? flow : flow.replaceAll('discard;', 'discard; return output;');
}

/** Must stand before the first program is written. */
export function gone({ backend }) {
  const make = backend.createNodeBuilder.bind(backend);
  backend.createNodeBuilder = (object, renderer) => {
    const builder = make(object, renderer), write = builder._getWGSLFragmentCode.bind(builder);
    builder._getWGSLFragmentCode = data => write({ ...data, flow: ended(data.flow, data.codes) });
    return builder;
  };
}
