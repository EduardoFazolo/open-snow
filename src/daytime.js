// Where the sun and moon really are over the mountain, by local clock time.
// The map's north is the north of the survey's grid (for a conic one: its middle parallel and meridian), some degrees beside true north, so every bearing is counted from there.
// Checked in the reference films: the shadow of the camera falls within half a degree of where this puts it.
import { mountain } from './mountain.js';
const { latitude, longitude: LON, hours = Math.round(LON / 15), grid } = mountain, // hours: how far the clock goes before UTC in winter
  LAT = (latitude * Math.PI) / 180,
  R = Math.PI / 180,
  GRID = grid ? Math.sin(grid.parallel * R) * (LON - grid.meridian) : 0;
const dayOfYear = d =>
  Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 0)) / 864e5);
export function sunAt(hour, date = new Date(2026, 11, 24)) {
  // degrees; azimuth clockwise from the map's north
  const n = dayOfYear(date),
    b = (2 * Math.PI * (n - 81)) / 364,
    eot = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b);
  const dec = -23.44 * R * Math.cos((2 * Math.PI * (n + 10)) / 365.25),
    solar = hour - hours + LON / 15 + eot / 60,
    H = (solar - 12) * 15 * R;
  const y = Math.sin(LAT) * Math.sin(dec) + Math.cos(LAT) * Math.cos(dec) * Math.cos(H),
    e = -Math.cos(dec) * Math.sin(H),
    no = Math.sin(dec) * Math.cos(LAT) - Math.cos(dec) * Math.sin(LAT) * Math.cos(H);
  return { elevation: Math.asin(y) / R, azimuth: (Math.atan2(e, no) / R - GRID + 360) % 360 };
}
export class DayTime {
  hour = 10.5;
  rate = 1 / 3600;
  held = 0;
  speed = 0; // rate: game hours per real second. The clock runs in real time; the player turns the sky by hand
  constructor(hour) {
    if (hour !== undefined) this.hour = hour;
  }
  /** held: -1, 0 or 1 while the player turns the sky. It gathers speed and glides to a stop, like a heavy dial. */
  update(dt) {
    this.speed += (this.held * 2.4 - this.speed) * (1 - Math.exp(-dt * (this.held ? 1.6 : 3.2)));
    this.hour = (((this.hour + (this.speed + this.rate) * dt) % 24) + 24) % 24;
  }
  get label() {
    const m = Math.floor(this.hour * 60);
    return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  }
}
