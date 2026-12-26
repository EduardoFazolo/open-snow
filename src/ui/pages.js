/**
 * What the settings page shows. Whoever owns a choice puts its rows here when his file is loaded; the page (settings.js beside this) only draws them.
 * page('Sound', 1, [{ name: 'sound.music', label: 'Music', kind: 'slider' }]); every name is declared with `settings.define` by the same owner.
 * kind: 'slider' (from, to, step; 0 to 1 without them), 'switch', 'choice' (choices: [[value, 'Words'], ...]), or 'own' with draw(element), for a part that draws itself.
 * hint: one short line under it. when: () => boolean, else the row is left out.
 */
export const PAGES = new Map(); // title: { title, order, rows }
export function page(title, order, rows) {
  const p = PAGES.get(title) ?? { title, order, rows: [] };
  p.rows.push(...rows);
  p.order = Math.min(p.order, order);
  PAGES.set(title, p);
}
export const pages = () => [...PAGES.values()].sort((a, b) => a.order - b.order);
