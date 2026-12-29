// The day as the ring of the game (src/ui.js): noon above, midnight below, the sun where it is. A tap on it lays the day out as a line; the sun is drawn along it.
import { make } from './show.js';
import { say } from './say.js';
const { sin, cos, acos, PI, min, max, floor } = Math,
  R = PI / 180;
/** Sunrise and sunset by the clock of the place, some minutes true. The day is the shortest of the winter, as in the game. */
export function day({ lat, lon, hours = Math.round(lon / 15) }) {
  const tilt = -23.44 * R,
    half = acos(min(max((sin(-0.83 * R) - sin(lat * R) * sin(tilt)) / (cos(lat * R) * cos(tilt)), -1), 1)) / R / 15,
    noon = 12 + hours - lon / 15;
  return [noon - half, noon + half];
}
export const clock = h => `${String(floor(h + 1e-6)).padStart(2, '0')}:${String(floor((h % 1) * 60 + 1e-6)).padStart(2, '0')}`;
export class DayRing {
  touched = false;
  constructor(at, { about, hour, set }) {
    this.set = set;
    const [rise, set_] = day(about),
      spot = (t, r = 32) => { const a = (t / 24) * 2 * PI + PI / 2; return `${(38 + r * cos(a)).toFixed(2)} ${(38 + r * sin(a)).toFixed(2)}`; }, // prettier-ignore
      arc = (from, to, name) => `<path class="${name}" d="M${spot(from)}A32 32 0 ${(to - from + 24) % 24 > 12 ? 1 : 0} 1 ${spot(to)}"/>`;
    this.spot = spot;
    this.ring = make('button', { type: 'button', id: 'ring', ariaLabel: say.map.hour, ariaExpanded: 'false', innerHTML: `<svg viewBox="0 0 76 76" aria-hidden="true">${arc(set_ + 0.6, rise + 23.4, 'night')}${arc(rise, set_, 'light')}<circle r="4.8"/></svg><b></b>` });
    this.line = make('input', { type: 'range', min: 6, max: 21, step: 0.25, value: hour, ariaLabel: say.map.hour });
    this.line.style.setProperty('--rise', `${((rise - 6) / 15) * 100}%`);
    this.line.style.setProperty('--set', `${((set_ - 6) / 15) * 100}%`);
    this.light = [rise, set_];
    at.append(make('div', { id: 'line' }, this.line), this.ring);
    this.ring.addEventListener('click', () => this.open(!at.classList.contains('on')));
    this.open = on => {
      at.classList.toggle('on', on);
      this.ring.ariaExpanded = String(on);
      this.line.inert = !on;
      if (on) this.line.focus({ preventScroll: true });
    };
    this.line.inert = true;
    addEventListener('pointerdown', e => at.contains(e.target) || this.open(false));
    this.line.addEventListener('input', () => ((this.touched = true), this.to(+this.line.value)));
    this.to(hour);
  }
  to(hour) {
    this.hour = hour;
    this.line.setAttribute('aria-valuetext', clock(hour));
    this.ring.querySelector('b').textContent = clock(hour);
    const sun = this.ring.querySelector('circle'), [x, y] = this.spot(hour).split(' '); // prettier-ignore
    sun.setAttribute('cx', x);
    sun.setAttribute('cy', y);
    const light = hour > this.light[0] && hour < this.light[1];
    this.ring.classList.toggle('dark', !light);
    this.line.classList.toggle('dark', !light);
    this.set(hour);
  }
}
