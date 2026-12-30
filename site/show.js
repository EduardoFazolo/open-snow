// Small things every page of the website needs: making elements, writing numbers as the game does, and a country by its letters.
export const LEVELS = ['green', 'blue', 'red', 'black'];
export function make(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k in e && k !== 'role' && k !== 'list') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat().filter(k => k || k === 0));
  return e;
}
const spaced = n => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, '\u00a0');
export const high = m => `${spaced(m)}\u00a0m`,
  long = m => (m < 1000 ? `${Math.round(m / 10) * 10}\u00a0m` : `${(m / 1000).toFixed(1)}\u00a0km`),
  far = km => `${km < 10 ? +km.toFixed(1) : spaced(km)}\u00a0km`,
  count = spaced;
let lands;
export const land = code => {
  try {
    return (lands ??= new Intl.DisplayNames('en', { type: 'region' })).of(code);
  } catch {
    return code;
  }
};
export const sign = (d, more = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${more}>${d}</svg>`;
export const SIGN = {
  find: sign('<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/>'),
  shut: sign('<path d="M6 6l12 12M18 6 6 18"/>'),
  me: sign('<circle cx="12" cy="12" r="6"/><path d="M12 2.5V6M12 18v3.5M2.5 12H6M18 12h3.5"/>'),
  back: sign('<path d="M14.5 5.5 8 12l6.5 6.5"/>'),
  down: sign('<path d="m7 10 5 5 5-5"/>'),
};
/** Kilometres by colour as one line, each colour as long as its share. */
export const bar = km => {
  const all = km.reduce((a, b) => a + b, 0) || 1;
  return make('div', { className: 'bar', ariaHidden: 'true' }, km.map((k, i) => k > 0 && make('i', { className: LEVELS[i], style: `flex:${Math.max(k / all, 0.02)}` })));
};
