// Lengths, heights and speeds in the player's own units. Everything the screens write down goes through here.
import { settings } from '../settings.js';
settings.define({ 'ride.units': 'kmh' }); // or 'mph': then miles and feet too
const { round } = Math,
  miles = () => settings.get('ride.units') === 'mph',
  spaced = n => String(n).replace(/\B(?=(\d{3})+$)/g, '\u00a0'); // whole numbers. Not `toLocaleString`: asked the first time it stands still for 10 ms, in the middle of the ride
export const paced = v => round(v * (miles() ? 2.236936 : 3.6)), // from metres a second
  pace = () => (miles() ? 'mph' : 'km/h'),
  up = m => round(miles() ? m / 0.3048 : m),
  short = () => (miles() ? 'ft' : 'm'),
  high = m => `${spaced(up(m))} ${short()}`,
  metres = m => {
    if (miles()) return m < 160 ? `${round(m / 3.048) * 10} ft` : `${(m / 1609.344).toFixed(1)} mi`;
    return m < 1000 ? `${round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`;
  };
