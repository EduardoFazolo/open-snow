/**
 * The signs of keys and pad buttons, as small drawn shapes: nothing to load. `sign('b0', 'ps')` is the cross; a pair or a whole stick has one sign: 'a0' left and right, 'a1' up and down, 'aL' all of it, 'b14b15' the cross left and right.
 * `hint` turns a line made of keys, "<kbd>A</kbd><kbd>D</kbd> carve", into what lies there now, on the keys or on the pad in his hands.
 */
import { ACTIONS } from '../input.js';
const svg = (inner, w = 16) => `<svg viewBox="0 0 ${w} 16" width="${w}" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`,
  full = 'fill="currentColor" stroke="none"',
  PS = {
    b0: ['Cross', svg('<path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/>')],
    b1: ['Circle', svg('<circle cx="8" cy="8" r="5.2"/>')],
    b2: ['Square', svg('<rect x="3.3" y="3.3" width="9.4" height="9.4" rx=".6"/>')],
    b3: ['Triangle', svg('<path d="M8 2.7l5.7 9.8H2.3z"/>')],
  },
  TEXT = {
    xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS', 'RS'],
    ps: ['', '', '', '', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3'],
  },
  // two sheets, three lines: as printed on the pad
  VIEW = svg('<rect x="2" y="2.6" width="8" height="6.4" rx=".8"/><path d="M12.4 6.6h1.4v6.8H6v-1.6"/>'),
  MENU = svg('<path d="M3 4h10M3 8h10M3 12h10"/>'),
  ARM = ['M5.6 5.6V1h4.8v4.6L8 8z', 'M5.6 10.4V15h4.8v-4.6L8 8z', 'M5.6 5.6H1v4.8h4.6L8 8z', 'M10.4 5.6H15v4.8h-4.6L8 8z'],
  cross = on => svg(ARM.map((d, i) => `<path d="${d}" fill="currentColor" stroke="none" opacity="${on.includes(i) ? 1 : 0.26}"/>`).join('')),
  TIP = { '-0': 'M1 10l4-3.4v6.8z', '+0': 'M29 10l-4-3.4v6.8z', '-1': 'M15 .4l3 2.6h-6z', '+1': 'M15 19.6l3-2.6h-6z' },
  thumb = (letter, tips) => `<svg viewBox="0 0 30 20" width="30" height="20" aria-hidden="true"><circle cx="15" cy="10" r="6" fill="none" stroke="currentColor" stroke-width="1.5"/><text x="15" y="13.1" ${full} font-size="8.8" font-weight="800" text-anchor="middle">${letter}</text>${tips.map(t => `<path d="${TIP[t]}" ${full}/>`).join('')}</svg>`,
  WAYS = ['up', 'down', 'left', 'right'];
function drawn(p, kind) {
  if (p[0] === 'b') {
    const [i, j] = p.match(/\d+/g).map(Number);
    if (i >= 12 && i <= 15) return [`Cross pad ${WAYS[i - 12]}${j ? ' and ' + WAYS[j - 12] : ''}`, cross([i - 12, j - 12])];
    if (i === 17) return kind === 'ps' ? ['Touchpad', svg('<rect x="1" y="3" width="20" height="10" rx="2"/>', 22)] : ['Share', 'Share'];
    if (kind === 'ps' && PS[p]) return PS[p];
    const t = TEXT[kind][i] ?? 'Home';
    return [t, t === 'View' ? VIEW : t === 'Menu' ? MENU : t];
  }
  if (p === 'aL' || p === 'aR') return [p === 'aL' ? 'Left stick' : 'Right stick', thumb(p[1], ['-0', '+0', '-1', '+1'])];
  const n = +p[1], axis = n & 1, side = p[2], left = n < 2;
  return [`${left ? 'Left' : 'Right'} stick ${side ? WAYS[axis ? (side === '-' ? 0 : 1) : side === '-' ? 2 : 3] : axis ? 'up and down' : 'left and right'}`, thumb(left ? 'L' : 'R', side ? [side + axis] : ['-' + axis, '+' + axis])];
}
const kept = new Map();
/** The sign as HTML. */
export function sign(p, kind = 'xbox') {
  const id = kind + p;
  if (!kept.has(id)) {
    const [name, look] = drawn(p, kind);
    kept.set(id, `<kbd class="pad${look.length === 1 ? ' round' : look[0] === '<' ? ' drawn' : ''}" aria-label="${name}" title="${name}">${look}</kbd>`);
  }
  return kept.get(id);
}
export const spoken = (p, kind) => drawn(p, kind)[0];
const SHORT = { Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'Right Shift', ControlLeft: 'Ctrl', ControlRight: 'Right Ctrl', AltLeft: 'Alt', AltRight: 'Right Alt', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Escape: 'Esc', Minus: '-', Equal: '=', Comma: ',', Period: '.', Slash: '?', Semicolon: ';', Quote: "'", Backquote: '`', BracketLeft: '[', BracketRight: ']', Backslash: '\\' };
/** What is printed on a key. */
export const cap = code => SHORT[code] ?? code.replace(/^(Key|Digit)(?=.$)/, '').replace(/^Numpad/, 'Num ');
const CODES = { '?': ['Slash'], Space: ['Space'], Tab: ['Tab'], Shift: ['ShiftLeft'], '←': ['ArrowLeft'], '→': ['ArrowRight'], '↑': ['ArrowUp'], '↓': ['ArrowDown'] },
  MOUSE = { Left: 'take', Right: 'pull' },
  ORDER = { ride: ['ride', 'air', 'all'], lift: ['lift', 'all'], walk: ['walk', 'hands', 'all'], hands: ['hands', 'walk', 'all'], suit: ['suit', 'fly', 'walk', 'all'], fly: ['fly', 'all'] };
/** The action a key in a hint stands for, by its standard key: hints are written for the standard. where: what he is doing. */
export function means(text, where) {
  const code = CODES[text]?.[0] ?? (/^[A-Z]$/.test(text) ? 'Key' + text : null);
  if (!code) return null;
  for (const group of ORDER[where]) for (const [name, a] of Object.entries(ACTIONS)) if (a.in === group && a.keys.includes(code)) return [name, a.keys.indexOf(code)];
  return null;
}
const JOIN = { 'a0-a0+': 'a0', 'a1-a1+': 'a1', 'a2-a2+': 'a2', 'a3-a3+': 'a3' };
/** The keys of one line, as texts, in the signs of what he holds: a list of HTML, or null when there is nothing for it there and the line falls away. */
export function hint(texts, where, input, kind) {
  const pad = input.by === 'pad';
  if (!pad)
    return texts.map(t => {
      if (/^[ab](\d|L|R)/.test(t)) return null;
      const m = means(t, where), code = m && (input.bound(m[0])[m[1]] ?? input.bound(m[0])[0]);
      return `<kbd>${code ? cap(code) : t}</kbd>`;
    }).filter(Boolean);
  const places = texts.flatMap(t => {
    if (/^[ab](\d|L|R)/.test(t)) return [t];
    if (t === 'Wheel') return [...input.bound('size', 'pad').slice(0, 1), 'a3'];
    const m = MOUSE[t] ? [MOUSE[t]] : means(t, where);
    return m ? input.bound(m[0], 'pad').slice(0, 1) : [];
  });
  const joined = [];
  for (const p of places) {
    const two = JOIN[joined.at(-1) + p] ?? (/^b1[2-5]$/.test(p) && /^b1[2-5]$/.test(joined.at(-1)) ? joined.at(-1) + p : null);
    if (two) joined[joined.length - 1] = two;
    else if (!joined.includes(p)) joined.push(p);
  }
  return joined.length ? joined.map(p => sign(p, kind)) : null;
}
