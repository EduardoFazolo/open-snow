/**
 * What the settings page shows. Whoever owns a choice puts its rows here when his file is loaded; the page (settings.js beside this) only draws them.
 * page('Sound', 1, [{ name: 'sound.music', label: 'Music', kind: 'slider' }]); every name is declared with `settings.define` by the same owner.
 * kind: 'slider' (from, to, step; 0 to 1 without them; shown: value => words, else a number up to 100), 'switch', 'choice' (choices: [[value, 'Words'], ...]),
 * or 'own' with draw(element), for a part that draws itself: buttons, ranges and radios in it are reached by the arrows like all others. draw may return a function that is
 * called when the page goes. Without a label it gets the whole width. names: ['controls.keys'] says what "back to standard" gives back there.
 * An own part that wants every key for itself (the next key is the new one) listens in the capture phase and stops the event: then the page never sees it.
 * hint: one short line under it, or a function that gives one. when: () => boolean, else the row is left out. tried: value => ... after he moved it here himself.
 */
export const PAGES = new Map(); // title: { title, order, rows }
export function page(title, order, rows) {
  const p = PAGES.get(title) ?? { title, order, rows: [] };
  p.rows.push(...rows);
  p.order = Math.min(p.order, order);
  PAGES.set(title, p);
}
const shown = r => !r.when || !!r.when();
/** Only those with something to choose just now. */
export const pages = () => [...PAGES.values()].filter(p => p.rows.some(shown)).sort((a, b) => a.order - b.order);
