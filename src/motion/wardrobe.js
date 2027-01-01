// The wardrobe: garments, fabrics and outfits, all of them numbers. Nothing that draws or moves cloth knows any of these names,
// so a new jacket, a new fabric or a new mix is a few lines here and costs nothing until it is worn.
//
// A cut changes the one sewn model, section by section, at heights along that section (metres): legs from the ankle 0 to the hip 0.86, sleeves from the wrist 0
// to 0.56, trunk, hood and seat from the hips 0 up. Each line is [height, value], soft in between:
//   wide, x, z: times wider (all round, along the toes, along the board)   plus: metres wider   drop: metres lower   back: metres taken in behind
// The centre and crown in head coordinates. Keep with crown and headStart in model.py.
export const HELMET = { z: -0.025, top: 0.142 };
const all = v => [[0, v]];
/** A jacket from a few plain numbers, metres: long (below the usual hem), wide, hem (wider still at the hem), sleeve. back: how much closer it is cut over the seat. loose: how far it may fly. */
export const jacket = ({ long = 0.05, wide = 0, hem = 0, sleeve = 0, cuff = 0, back = 0.025, loose = 1 } = {}) => ({
  loose,
  trunk: { back: [[0.08, back], [0.3, 0]], drop: [[-0.1, long], [0.16, 0]], plus: [[-0.1, wide + hem], [0.12, wide], [0.3, wide], [0.44, 0]] },
  sleeves: { plus: [[0.02, cuff], [0.09, sleeve], [0.42, sleeve], [0.56, 0]] },
});
/** Trousers: wide, knee (how much closer round knee and calf), hem (over the boot, on top of wide), long (how far down the boot), seat (how low it hangs),
 *  spare: how much more cloth than leg, so that it bags at the knee (0.05: a twentieth), stack: as much again low down, where it gathers on the boot. */
export const trousers = ({ wide = 0.026, hem = 0.002, knee = 0.006, long = 0.028, seat = 0, spare = 0.05, stack = 0.4, loose = 1 } = {}) => ({
  loose, spare, stack,
  legs: { plus: [[0.045, wide + hem], [0.13, wide + hem / 2], [0.3, wide - knee], [0.44, wide - knee], [0.6, wide], [0.68, 0]], drop: [[0.04, long], [0.2, 0]] },
  seat: { drop: [[-0.16, seat], [0, 0]], x: [[-0.16, 1 + 3.9 * seat], [0, 1]] },
});
// The rider of the helmet films: a jacket over the hips, thick sleeves, trousers with a low seat. His shadow shows two legs with light between them.
const LOW = [[-0.1, 0.07], [0.22, 0]];
const filmJacket = { loose: 1.2, sleeves: { wide: [[0.04, 1], [0.16, 1.18]] }, trunk: { back: [[0.08, 0.022], [0.3, 0]], x: all(1.05), z: [[-0.1, 1.01], [0.22, 1.05]], drop: LOW }, hood: { x: all(1.02), z: [[-0.1, 0.98], [0.22, 1.02]], drop: LOW } };
const filmTrousers = { loose: 1.2, spare: 0.05, stack: 0.4, legs: { wide: [[0.05, 1], [0.13, 1.12], [0.2, 1.12], [0.62, 1.22]], plus: [[0.045, 0.01], [0.14, 0.006], [0.3, 0], [0.6, 0]], drop: [[0.04, 0.02], [0.2, 0]] }, seat: { x: [[-0.16, 1.05], [0, 1]], z: [[-0.16, 1.1], [0, 1]], drop: [[-0.16, 0.06], [0, 0]] } };

// The sewing patterns: where a garment is put together. Heights as in the cuts; a turn is once round the section, 0 at the toes side, 0.25 towards the tail, 0.5 at the heels side.
const ring = (y, kind = 'stitch', from = -0.5, to = 0.5) => ({ kind, at: [[from, y], [0, y], [to, y]] }), line = (turn, y0, y1, kind = 'seam', turn1 = turn) => ({ kind, at: [[turn, y0], [turn1, y1]] });
/** Shell jacket: front zip, side panels, yoke, hand and chest pockets, sleeves of two halves with an elbow piece. */
const SHELL_JACKET = {
  coat: {
    lines: [line(0, -0.11, 0.55, 'zip'), line(0.2, -0.11, 0.3), line(-0.2, -0.11, 0.3), line(0.34, -0.11, 0.36), line(-0.34, -0.11, 0.36), { at: [[0.27, 0.4], [0.38, 0.35], [0.5, 0.335], [0.62, 0.35], [0.73, 0.4]] }, ring(-0.078), ring(0.075, 'seam', 0.2, 0.34), ring(0.075, 'seam', -0.34, -0.2), line(0.1, 0.095, 0.24, 'zip', 0.13), line(-0.1, 0.095, 0.24, 'zip', -0.13)],
    patches: [{ turn: 0.075, y: 0.3, wide: 0.1, high: 0.035, slant: 0.01 }],
  },
  arm: { lines: [line(0.5, 0, 0.6), line(0.06, 0, 0.6), { at: [[0.06, 0.2], [0.28, 0.235], [0.5, 0.2]] }, { at: [[0.06, 0.34], [0.28, 0.31], [0.5, 0.34]] }, ring(0.03)], patches: [] },
  hood: { lines: [line(0.42, 0.25, 0.55), line(-0.42, 0.25, 0.55), ring(0.52)], patches: [] },
};
/** Trousers: side and inner seam, knee piece, seat seam, a pocket with a flap on the thigh. */
const CARGO = { leg: { lines: [line(0.25, 0, 0.86), line(-0.25, 0, 0.86), { at: [[-0.25, 0.5], [0, 0.535], [0.25, 0.5]] }, { at: [[-0.25, 0.33], [0, 0.3], [0.25, 0.33]] }, ring(0.075), ring(0.2, 'seam')], patches: [{ turn: 0.25, y: 0.6, wide: 0.13, high: 0.15 }, { turn: 0.25, y: 0.665, wide: 0.14, high: 0.045 }] } };
/** Gloves, laid flat: x across the hand in metres (thumb side positive), y along it, 0 at the wrist, the fingertips at -0.17. back and palm. */
const FINGERS = [0.0395, 0.0135, -0.0125, -0.0372], flat = (kind, ...at) => ({ kind, at });
const GLOVE = {
  back: {
    lines: [...[-0.1015, -0.08, -0.066, -0.0525].map(y => flat('stitch', [-0.046, y], [0.046, y])), ...FINGERS.flatMap(x => [flat('stitch', [x - 0.0085, -0.1], [x - 0.0075, -0.17]), flat('stitch', [x + 0.0085, -0.1], [x + 0.0075, -0.17]), flat('seam', [x - 0.013, -0.128], [x + 0.013, -0.128])])],
    patches: [], // the padding is modelled
  },
  palm: {
    lines: [flat('seam', [0.018, -0.028], [0.027, -0.06], [0.047, -0.088]), flat('seam', [-0.06, -0.096], [0.06, -0.096]), ...FINGERS.map(x => flat('seam', [x - 0.014, -0.146], [x + 0.014, -0.146]))],
    patches: [{ x: -0.012, y: -0.066, wide: 0.058, high: 0.036 }],
  },
};
/** What is sewn on the gloves of this outfit. */
export const glovesOf = o => ({ ...{ back: NOTHING, palm: NOTHING }, ...(garment(o, 'gloves').pattern ?? GLOVE) });
const NOTHING = { lines: [], patches: [] };
/** What is sewn on this piece of him: coat, hood, arm0, arm1, leg0, leg1. The outer side of both legs has the pocket. */
export const patternOf = (o, piece) => {
  const kind = piece.replace(/\d$/, ''), p = (garment(o, kind === 'leg' ? 'trousers' : 'jacket').pattern ?? (kind === 'leg' ? CARGO : SHELL_JACKET))[kind] ?? NOTHING;
  if (kind !== 'leg' && kind !== 'arm') return p;
  const s = piece.endsWith('0') ? -1 : 1;
  return { lines: p.lines.map(l => ({ ...l, at: l.at.map(([t, y]) => [s * t, y]) })), patches: p.patches.map(q => ({ ...q, turn: s * q.turn })) };
};

/** How a cloth looks and behaves.
 *  weave: which of the three scanned cloths (1 fine, 2 twill, 3 leather), grain: how strongly it shows, size: how often it repeats
 *  rough: added to the roughness, fuzz: soft light along the outline
 *  folds: how deep they get, quilt: height of filled tubes in metres, tubes: how many to a metre
 *  crisp: how sharply it creases and stays creased, metres high, sheen: how much light it throws back, sewn: how much the seams pull it together, thin: how much sun shines through it
 *  stiff: how much it resists bending and crumpling, weight: heavy cloth cares less for the wind, snow: how much sticks
 *  thick: how far its hems, cuffs and collar stand out where it is turned in and sewn, metres */
const fabric = o => ({ weave: 1, grain: 1.48, size: 1, rough: 0, fuzz: 0, folds: 1, quilt: 0, tubes: 0, crisp: 0.0016, sheen: 0.8, sewn: 1, thin: 0.5, stiff: 1, weight: 1, snow: 1, thick: 0.003, ...o });
export const FABRICS = {
  shell: fabric({ rough: 0.12, folds: 0.65, crisp: 0.0015, sheen: 0.35 }),
  twill: fabric({ weave: 2, grain: 2.25, rough: 0.13, fuzz: 0.05, folds: 1, crisp: 0.00095, sheen: 0.25, thin: 0.25, stiff: 0.35 }),
  leather: fabric({ weave: 3, sheen: 0.3, thin: 0, thick: 0.004 }),
  softshell: fabric({ rough: 0.12, folds: 0.8, crisp: 0.0006, sheen: 0.2 }),
  fleece: fabric({ weave: 3, grain: 2.6, size: 0.6, rough: 0.3, fuzz: 0.5, folds: 0.45, crisp: 0.0003, sheen: 0, sewn: 0.6, thin: 0.15, stiff: 1.6, weight: 1.6, snow: 1.35, thick: 0.005 }),
  denim: fabric({ weave: 2, grain: 2, size: 1.4, rough: 0.2, folds: 1.15, crisp: 0.0018, sheen: 0, sewn: 1.4, thin: 0.05, stiff: 2.6, weight: 2.2, snow: 1.2, thick: 0.004 }),
  down: fabric({ weave: 1, grain: 0.5, rough: 0, folds: 0.35, crisp: 0.0011, sheen: 1, thin: 0.2, quilt: 0.014, tubes: 13, stiff: 3, weight: 1.3, thick: 0.008 }),
};

// Dyes. The model is painted from sixteen flat fields; an outfit has a dye for each field, told apart for each part of him.
export const PARTS = ['gear', 'jacket', 'trousers', 'gloves', 'boots', 'head'];
/** Which fields the plain names mean on each part. */
const FIELDS = {
  jacket: { main: [3, 4], patch: [0], lining: [9], trim: [11, 2], zip: [14] },
  trousers: { main: [1], patch: [0, 15], seams: [11] },
  gloves: { main: [0], palm: [8, 15], cuff: [9, 10] },
  boots: { main: [0, 1, 9], sole: [2, 8, 15], laces: [10, 6] },
  head: { helmet: [5], mask: [1], strap: [8, 9] },
  gear: {},
};
/** The same on skis: what the fields of src/motion/skigear.js are there. */
const ON_SKIS = {
  gear: { base: [8], side: [9], binding: [15], clamp: [5], shaft: [1], grip: [0], basket: [3] },
  boots: { shell: [5], cuff: [9], sole: [15], liner: [8], strap: [0], buckle: [6] },
};
const DARK = { 0: [21, 21, 23], 1: [27, 27, 30], 2: [24, 24, 26], 3: [19, 19, 21], 4: [20, 20, 22], 5: [33, 33, 36], 6: [30, 30, 32], 8: [18, 18, 19], 9: [23, 23, 25], 10: [42, 40, 38], 11: [22, 22, 23], 14: [30, 30, 31], 15: [17, 17, 18] };
/** An outfit: for each part its cut, fabric and colours ({ main: '#rrggbb', ... } or fields: { field: [r, g, b] }); deck: which board; extras; snow: what lies on him at the start, metres. */
export const OUTFITS = {
  // Colours as cloth really has them: the strongest orange gives back half of the red light, a dark cloth 3 %. The paint of the model is far lighter: in the sun it burnt out, jacket like neon, trousers like foil.
  own: {
    jacket: { cut: jacket(), fabric: 'shell', main: '#bd4819', patch: '#a53d15', lining: '#26282b', zip: '#8f8a7c' },
    trousers: { cut: trousers({ wide: 0.01, hem: 0.002, knee: 0.005, long: 0.002, spare: 0.03, stack: 0.2 }), fabric: 'twill', main: '#25272c', patch: '#1f2125', seams: '#1a1b1e' },
    gloves: { fabric: 'leather', main: '#26282b', palm: '#1d1e20', cuff: '#34373a' },
    boots: { main: '#26282c', sole: '#1d1e20' },
    head: { mask: '#2e343a', strap: '#303438' },
    // What he goes on when he skis: which ski and poles (src/motion/skigear.js), how they are painted, and his other boots.
    skis: {
      model: 'allround', poles: 'own', print: { top: '#17191c', band: '#bd4819', line: '#d9d4c6', quiet: '#2c3f45' },
      gear: { base: '#16171a', side: '#1b1c1f', binding: '#1c1d20', clamp: '#a53d15', shaft: '#2a2d31', grip: '#17181a', basket: '#26282b' },
      boots: { shell: '#2a2c30', cuff: '#3a3d42', sole: '#141517', liner: '#1a1b1d', strap: '#1b1c1e', buckle: '#8d9298' },
    },
    snow: 0.003,
  },
  film: {
    jacket: { cut: filmJacket, fabric: 'shell', fields: DARK },
    trousers: { cut: filmTrousers, fabric: 'twill', fields: DARK },
    gloves: { fabric: 'leather', fields: { 0: [44, 31, 23], 8: [19, 17, 16], 9: [226, 164, 26], 10: [226, 164, 26], 15: [24, 20, 18] } },
    boots: { fields: { 0: [20, 20, 21], 1: [27, 27, 30], 2: [24, 24, 26], 3: [28, 26, 27], 6: [44, 44, 45], 8: [17, 17, 18], 9: [34, 20, 21], 10: [58, 58, 59], 15: [16, 16, 17] } },
    head: { fields: DARK }, gear: { fields: DARK },
    deck: 'white', camera: true, alone: true, snow: 0.011,
  },
  // Three that have nothing in common, to prove the point.
  baggy: { jacket: { cut: jacket({ long: 0.13, wide: 0.02, hem: 0.012, sleeve: 0.016, cuff: 0.004, loose: 1.2 }), fabric: 'shell', main: '#5d6b3c', patch: '#2b3120', lining: '#22241f', zip: '#d8d2bd' }, trousers: { cut: trousers({ wide: 0.045, long: 0.035, seat: 0.05, stack: 0.2, loose: 1.2 }), fabric: 'denim', main: '#c2b59a', patch: '#a2957b' }, gloves: { fabric: 'leather', main: '#8a5a2e' }, head: { helmet: '#23262b', mask: '#5d6b3c' } },
  slim: { jacket: { cut: jacket({ long: 0.01, wide: -0.004, sleeve: -0.003 }), fabric: 'fleece', main: '#d9d3c4', patch: '#7a5238', lining: '#7a5238', zip: '#7a5238' }, trousers: { cut: trousers({ wide: 0.004, hem: 0.004, long: 0.01 }), fabric: 'softshell', main: '#23262c', patch: '#1a1c21' }, gloves: { fabric: 'fleece', main: '#7a5238' }, head: { helmet: '#7f1d22', mask: '#d9d3c4' } },
  puffy: { jacket: { cut: jacket({ long: 0.03, wide: 0.014, sleeve: 0.012, cuff: 0.002 }), fabric: 'down', main: '#1f5fa8', patch: '#143c6b', lining: '#101a28', zip: '#f0c419' }, trousers: { cut: trousers({ wide: 0.03, long: 0.025, seat: 0.02 }), fabric: 'shell', main: '#1b1d22', patch: '#101114' }, gloves: { fabric: 'shell', main: '#f0c419' }, head: { helmet: '#f0c419', mask: '#1b1d22' } },
};
/** A name from the list above, or an outfit of one's own; what it leaves out is the everyday one's. */
export const outfit = o => (typeof o === 'string' ? (OUTFITS[o] ?? OUTFITS.own) : (o ?? OUTFITS.own));
export const garment = (o, part) => ({ ...(OUTFITS.own[part] ?? {}), ...(outfit(o)[part] ?? {}) });
export const fabricOf = (o, part) => { const f = garment(o, part).fabric; return typeof f === 'object' ? fabric(f) : (FABRICS[f] ?? FABRICS.shell); };

const soft = (x, a, b) => ((x = Math.min(1, Math.max(0, (x - a) / (b - a)))), x * x * (3 - 2 * x));
const curve = (rows, y, none) => {
  if (!rows) return none;
  let v = rows[0][1];
  for (let i = 1; i < rows.length; i++) v += (rows[i][1] - rows[i - 1][1]) * soft(y, rows[i - 1][0], rows[i][0]);
  return v;
};
const SECTION = { 3: ['trousers', 'legs'], 5: ['trousers', 'legs'], 13: ['trousers', 'seat'], 7: ['jacket', 'sleeves'], 9: ['jacket', 'sleeves'], 14: ['jacket', 'trunk'], 16: ['jacket', 'trunk'], 17: ['jacket', 'hood'] };
/** Cuts the model: 12 numbers a corner, place first, bone at 9. The nets of the cloth go through here too. */
export function cut(o, data) {
  const cuts = { jacket: garment(o, 'jacket').cut, trousers: garment(o, 'trousers').cut }, { slim = 0 } = garment(o, 'gloves');
  for (let j = 0; j < data.length; j += 12) {
    const bone = data[j + 9];
    // slim: how far the skin of the fingers goes in, metres, nothing where they meet the hand: thinner or thicker gloves than the modelled ones.
    if (slim && bone >= 18 && bone <= 25) {
      const thin = slim * soft(-data[j + 1], 0.1, 0.12);
      for (let k = 0; k < 3; k++) data[j + k] -= thin * data[j + 3 + k];
    }
    const to = SECTION[bone], s = to && cuts[to[0]][to[1]];
    if (!s) continue;
    const x = data[j], y = data[j + 1], z = data[j + 2], wide = curve(s.wide, y, 1), plus = curve(s.plus, y, 0);
    let more = 0;
    if (plus) { const l = Math.hypot(x, z) || 1; more = (plus * soft(l, 0.03, 0.07)) / l; }
    data[j] = x * (wide * curve(s.x, y, 1) + more) + curve(s.back, y, 0) * soft(-x, 0.02, 0.14);
    data[j + 1] = y - curve(s.drop, y, 0);
    data[j + 2] = z * (wide * curve(s.z, y, 1) + more);
  }
}

// what each field is painted with (sRGB), from public/rider/dye.png, bottom row first
const PAINT = [[48, 59, 70], [80, 95, 107], [59, 66, 73], [233, 96, 37], [232, 95, 36], [231, 228, 217], [88, 99, 107], [28, 48, 68], [53, 49, 47], [72, 89, 87], [188, 148, 102], [53, 47, 47], [85, 88, 83], [135, 87, 66], [255, 188, 76], [34, 45, 57]];
const lin = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), rgb = c => (typeof c === 'string' ? [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)) : c);
/** Sixteen dyes for each part, to multiply the paint with: [r, g, b] each. skis: he stands on them, with other boots. */
export function dyes(o, skis = false) {
  const out = [];
  for (const part of PARTS) {
    const other = skis && ON_SKIS[part], g = (other ? (outfit(o).skis ?? OUTFITS.own.skis)[part] : outfit(o)[part]) ?? {}, to = { ...g.fields };
    for (const [name, fields] of Object.entries(other || FIELDS[part])) if (g[name]) for (const f of fields) to[f] = rgb(g[name]);
    for (let i = 0; i < 16; i++) out.push(to[i] ? to[i].map((c, k) => lin(c / 255) / lin(PAINT[i][k] / 255)) : [1, 1, 1]);
  }
  return out;
}
