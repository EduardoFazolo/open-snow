/**
 * Every pad, whatever the browser makes of it, as the browser's own standard layout: 18 buttons (17: the touchpad of a PlayStation pad), four half pairs of axes.
 * Chrome and Edge know almost all of them (they put them in order themselves). Safari does too, without the touchpad. Firefox knew no DualSense before
 * version 153, and a pad on a new cable or a new kernel may come raw anywhere: then the numbers below say what lies where.
 * The numbers are those of Chromium's own tables (device/gamepad/gamepad_standard_mappings_*.cc) and Firefox's (dom/gamepad/GamepadRemapping.cpp).
 */
export const BUTTONS = 18,
  PLACES = BUTTONS + 8; // b0..b17, then a0- a0+ a1- a1+ ... a3+
export const slot = place => (place[0] === 'b' ? +place.slice(1) : BUTTONS + 2 * +place[1] + (place[2] === '+' ? 1 : 0));
export const place = i => (i < BUTTONS ? 'b' + i : `a${(i - BUTTONS) >> 1}${(i - BUTTONS) & 1 ? '+' : '-'}`);
// buttons: which raw button stands at each standard place (-1: none). sticks: the raw axes. pull: the raw axes of the two triggers, resting at -1.
// cross: one axis that goes round (hat), or two (hats), or none, when the four are buttons.
const SONY = { buttons: [1, 2, 0, 3, 4, 5, 6, 7, 8, 9, 10, 11, -1, -1, -1, -1, 12, 13], sticks: [0, 1, 2, 5], pull: [3, 4], hat: 9 },
  SONY_LINUX = { buttons: [0, 1, 3, 2, 4, 5, 6, 7, 8, 9, 11, 12, -1, -1, -1, -1, 10, -1], sticks: [0, 1, 3, 4], pull: [2, 5], hats: [6, 7] },
  XPAD = { buttons: [0, 1, 2, 3, 4, 5, -1, -1, 6, 7, 9, 10, -1, -1, -1, -1, 8, -1], sticks: [0, 1, 3, 4], pull: [2, 5], hats: [6, 7] },
  XBOX_AIR = { buttons: [0, 1, 3, 4, 6, 7, -1, -1, 10, 11, 13, 14, -1, -1, -1, -1, 12, -1], sticks: [0, 1, 2, 5], pull: [3, 4], hat: 9 },
  XBOX_AIR_LINUX = { ...XBOX_AIR, sticks: [0, 1, 2, 3], pull: [5, 4], hats: [6, 7], hat: undefined },
  STEAM = { buttons: [2, 3, 4, 5, 6, 7, -1, -1, 10, 11, 13, 14, 15, 16, 17, 18, 12, -1], sticks: [0, 1, 2, 3], pull: [7, 6] },
  DECK = { buttons: [3, 4, 5, 6, 7, 8, -1, -1, 11, 12, 14, 15, 16, 17, 18, 19, 13, -1], sticks: [0, 1, 2, 3], pull: [9, 8] };
/** Maker and model out of the name a browser gives: "Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)" or "054c-0ce6-Wireless Controller". */
export function numbers(id = '') {
  const m = /vendor:\s*([0-9a-f]{4}).*product:\s*([0-9a-f]{4})/i.exec(id) ?? /^\s*([0-9a-f]{1,4})-([0-9a-f]{1,4})-/i.exec(id);
  return m ? [m[1].padStart(4, '0').toLowerCase(), m[2].padStart(4, '0').toLowerCase()] : ['', ''];
}
const PLAYSTATION = /dualsense|dualshock|playstation|\bps[345]\b/i;
/** Whose signs are printed on it: 'ps' or 'xbox'. Steam's pads carry the letters of an Xbox pad. */
export const signs = id => {
  const [maker] = numbers(id);
  return maker === '054c' || PLAYSTATION.test(id ?? '') || /^wireless controller/i.test(id ?? '') ? 'ps' : 'xbox';
};
/** What he would call it. */
export function called(id = '') {
  const [maker, model] = numbers(id);
  if (/dualsense/i.test(id) || (maker === '054c' && /^(0ce6|0df2|0e5f)$/.test(model))) return model === '0df2' ? 'DualSense Edge' : 'DualSense';
  if (/dualshock/i.test(id) || maker === '054c') return 'DualShock';
  if (signs(id) === 'ps') return 'PlayStation pad';
  if (maker === '28de' && model !== '11ff') return model === '1205' ? 'Steam Deck' : 'Steam Controller';
  return maker === '045e' || /xbox|xinput/i.test(id) ? 'Xbox pad' : 'Pad';
}
/** null: it already lies as it should, or nobody knows better. */
export function layout(pad) {
  if (pad.mapping === 'standard') return null;
  const [maker, model] = numbers(pad.id),
    axes = pad.axes.length;
  if (maker === '054c' || PLAYSTATION.test(pad.id ?? '')) {
    if (axes >= 10) return SONY;
    return axes === 8 ? (pad.buttons.length >= 14 ? { ...SONY, hat: undefined, hats: [6, 7] } : SONY_LINUX) : null;
  }
  if (maker === '28de' && model !== '11ff') return model === '1102' || model === '1142' ? STEAM : axes >= 10 ? DECK : null;
  if (maker === '045e' || model === '11ff') {
    if (/^(02e0|02fd|0b05|0b13|0b20|0b21|0b22)$/.test(model)) return axes >= 10 ? XBOX_AIR : axes === 8 ? XBOX_AIR_LINUX : null;
    return axes === 8 ? XPAD : null;
  }
  return null;
}
/** Reads the pad into out: buttons 0 to 1, then the four axes as they are (-1 to 1) from BUTTONS on. woken: which triggers have moved once; until then a raw one lies at 0, which would be half pressed. */
export function read(pad, how, out, woken) {
  const { buttons: B, axes: A } = pad;
  if (!how) {
    for (let i = 0; i < BUTTONS; i++) out[i] = B[i]?.value ?? 0;
    for (let i = 0; i < 4; i++) out[BUTTONS + i] = A[i] ?? 0;
    return out;
  }
  for (let i = 0; i < BUTTONS; i++) out[i] = B[how.buttons[i]]?.value ?? 0;
  for (let i = 0; i < 4; i++) out[BUTTONS + i] = A[how.sticks[i]] ?? 0;
  for (let i = 0; i < 2; i++) {
    const v = A[how.pull[i]] ?? 0;
    if (v) woken[i] = 1;
    if (woken[i]) out[6 + i] = (v + 1) / 2; // smooth; the button beside it only says yes or no
  }
  if (how.hats) {
    const x = A[how.hats[0]] ?? 0, y = A[how.hats[1]] ?? 0;
    out[12] = +(y < -0.5);
    out[13] = +(y > 0.5);
    out[14] = +(x < -0.5);
    out[15] = +(x > 0.5);
  } else if (how.hat !== undefined) {
    // eight ways round, -1 is up, clockwise to 1; at rest beyond that. Exactly 0 is a pad that has not spoken yet
    const v = A[how.hat] ?? 0, h = v && Math.abs(v) < 1.05 ? Math.round((v + 1) * 3.5) : -1;
    out[12] = +(h === 7 || h === 0 || h === 1);
    out[15] = +(h >= 1 && h <= 3);
    out[13] = +(h >= 3 && h <= 5);
    out[14] = +(h >= 5 && h <= 7);
  }
  return out;
}
const RIM = 0.95; // worn sticks never quite reach 1, least of all in the corners
/** A stick, both ways at once: nothing inside a round dead zone, gentle near the middle, all of it at the rim. Writes how far each half is pushed, from out[at] on: left, right, up, down. */
export function stick(x, y, dead, out, at) {
  const far = Math.hypot(x, y),
    t = Math.min(Math.max((far - dead) / (RIM - dead), 0), 1),
    k = far > 0 ? (t * (0.55 + 0.45 * t * t)) / far : 0;
  out[at] = Math.max(-x * k, 0);
  out[at + 1] = Math.max(x * k, 0);
  out[at + 2] = Math.max(-y * k, 0);
  out[at + 3] = Math.max(y * k, 0);
}
