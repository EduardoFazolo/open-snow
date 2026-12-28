import { settings } from '../settings.js';
import { page } from './pages.js';
// How many pictures a second he really sees, large at the upper left, and the slowest moment of the last ten seconds beside it. On and off: settings, Graphics.
settings.define({ 'graphics.fps': true });
page('Graphics', 3, [{ name: 'graphics.fps', label: 'Show FPS', kind: 'switch' }]);
const css = `
#fps{position:absolute;left:32px;top:62px;display:flex;align-items:baseline;gap:.32em;font-weight:800;font-size:34px;line-height:1;font-variant-numeric:tabular-nums;pointer-events:none}
#fps b{font:inherit}#fps span{font-size:15px;font-weight:700}#fps small{font-size:14px;font-weight:600;opacity:.8;margin-left:.6em}
#fps[hidden],[data-mode=title] #fps,[data-mode=map] #fps{display:none}`; // over the title and the mountain from above it stood in the way of words
/** tick(time) after every picture. now: pictures in the last second; low: the slowest single picture of the last ten seconds; 0 as long as nothing is known. */
export class Meter {
  now = 0;
  low = 0;
  #took = [];
  #all = 0;
  #last = 0;
  clear() { this.#took.length = 0; this.#all = this.#last = this.now = this.low = 0; }
  tick(t) {
    const d = t - this.#last, took = this.#took;
    if (this.#last && d > 0 && d < 1000) { took.push(d); this.#all += d; while (this.#all > 10000) this.#all -= took.shift(); } // longer: the page lay in the background
    this.#last = t;
  }
  /** Over all of the last ten seconds. */
  get whole() { return this.#took.length > 3 ? Math.round((1000 * this.#took.length) / this.#all) : 0; }
  read() {
    const took = this.#took; let n = 0, ms = 0;
    while (n < took.length && ms < 1000) ms += took[took.length - ++n];
    this.now = n > 3 ? Math.round((1000 * n) / ms) : 0; this.low = n > 3 ? Math.round(1000 / Math.max(...took)) : 0;
    return this;
  }
}
/** may: false in checks, whose pictures are compared. */
export function showFps(ui, may = true) {
  const m = new Meter(), el = Object.assign(document.createElement('div'), { id: 'fps' });
  document.head.append(Object.assign(document.createElement('style'), { textContent: css }));
  el.innerHTML = '<b>–</b><span>FPS</span><small></small>'; ui.el.append(el);
  settings.on('graphics.fps', v => { el.hidden = !(v && may); });
  setInterval(() => { if (el.hidden) return; m.read(); el.firstChild.textContent = m.now || '–'; el.lastChild.textContent = m.low ? `slowest ${m.low}` : ''; }, 500);
  return m;
}
