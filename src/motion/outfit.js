// A second set of clothes without a second model. The shell is painted from sixteen flat fields; an outfit is a dye per field, told apart
// for boots and gloves. 'own' is the everyday one. 'film' is what the rider of the helmet films wears, with a board drawn here.
import * as THREE from 'three/webgpu';

const lin = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
// what each field is painted with (sRGB), from public/rider/dye.png, bottom row first
const PAINT = [[48, 59, 70], [80, 95, 107], [59, 66, 73], [233, 96, 37], [232, 95, 36], [231, 228, 217], [88, 99, 107], [28, 48, 68], [53, 49, 47], [72, 89, 87], [188, 148, 102], [53, 47, 47], [85, 88, 83], [135, 87, 66], [255, 188, 76], [34, 45, 57]];
const FILM = {
  body: { 0: [21, 21, 23], 1: [27, 27, 30], 2: [24, 24, 26], 3: [19, 19, 21], 4: [20, 20, 22], 5: [33, 33, 36], 6: [30, 30, 32], 8: [18, 18, 19], 9: [23, 23, 25], 10: [42, 40, 38], 11: [22, 22, 23], 14: [30, 30, 31], 15: [17, 17, 18] },
  boot: { 0: [20, 20, 21], 1: [27, 27, 30], 2: [24, 24, 26], 3: [28, 26, 27], 6: [44, 44, 45], 8: [17, 17, 18], 9: [34, 20, 21], 10: [58, 58, 59], 15: [16, 16, 17] },
  glove: { 0: [44, 31, 23], 8: [19, 17, 16], 9: [226, 164, 26], 10: [226, 164, 26], 15: [24, 20, 18] },
};
/** 48 dyes to multiply the paint with: body, boots, gloves. */
export function dyes(name) {
  const out = [];
  for (const part of ['body', 'boot', 'glove'])
    for (let i = 0; i < 16; i++) {
      const to = name === 'film' && FILM[part][i];
      out.push(to ? new THREE.Vector3(...to.map((c, k) => lin(c / 255) / lin(PAINT[i][k] / 255))) : new THREE.Vector3(1, 1, 1));
    }
  return out;
}
/** The board of the films as it is on the day (r9 at 345 s, r3 at 700 s): grey-white, black patches worn into it with bits of red at their rims, most of them
 *  along the edges, snow stuck over half of it, a small red square by the nose, a thin black rim. */
export function whiteDeck() {
  const w = 512, h = 2560, c = new OffscreenCanvas(w, h), g = c.getContext('2d');
  let s = 20251202;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0), s / 2 ** 32);
  // a torn shape: corners at uneven distances, with a few splinters round it
  const torn = (x, y, r, color, long = 1.3) => {
    g.fillStyle = color;
    const n = 26, lean = rnd() * 6.3, one = rnd() * 6.3, two = rnd() * 6.3;
    g.beginPath();
    for (let j = 0; j < n; j++) {
      const a = (j / n) * 6.283, q = r * (0.72 + 0.26 * Math.sin(2 * a + one) + 0.2 * Math.sin(3 * a + two) + (rnd() - 0.5) * 0.3), px = Math.cos(a) * q * long, py = Math.sin(a) * q;
      g.lineTo(x + Math.cos(lean) * px - Math.sin(lean) * py, y + Math.sin(lean) * px + Math.cos(lean) * py);
    }
    g.fill();
    for (let j = 0; j < 5; j++) {
      const a = rnd() * 6.3, d = r * (1 + rnd() * 0.7), q = r * (0.05 + rnd() * 0.12);
      g.fillRect(x + Math.cos(a) * d, y + Math.sin(a) * d, q * 1.6, q);
    }
  };
  const black = () => `rgb(${20 + rnd() * 12},${20 + rnd() * 11},${23 + rnd() * 12})`, red = () => `rgb(${128 + rnd() * 34},${14 + rnd() * 14},${20 + rnd() * 14})`;
  g.fillStyle = '#a9acb0';
  g.fillRect(0, 0, w, h);
  for (let k = 0; k < 90; k++) {
    g.globalAlpha = 0.16;
    torn(rnd() * w, rnd() * h, 30 + rnd() * 90, rnd() < 0.5 ? '#9ea2a8' : '#c2c4c7', 2);
  }
  g.globalAlpha = 1;
  for (let k = 0; k < 46; k++) {
    const edge = rnd() < 0.62, x = edge ? (rnd() < 0.5 ? rnd() * 90 : w - rnd() * 90) : 90 + rnd() * (w - 180), y = rnd() * h, r = 16 + rnd() ** 1.6 * 62;
    if (rnd() < 0.55) torn(x + (rnd() - 0.5) * r * 1.8, y + (rnd() - 0.5) * r * 1.8, r * (0.45 + rnd() * 0.5), red());
    torn(x, y, r, black(), 1.2 + rnd() * 0.8);
  }
  for (const [y, k] of [[250, 1], [h - 250, -1]]) {
    for (let i = 0; i < 9; i++) torn(rnd() * w, y - k * (120 + rnd() * 110), 26 + rnd() * 34, i % 3 ? black() : red(), 1.6);
    g.fillStyle = '#17181b';
    g.fillRect(w * 0.62 - 44, y - 44, 88, 88);
    g.fillStyle = '#a3161f';
    g.fillRect(w * 0.62 - 35, y - 35, 70, 70);
    g.strokeStyle = '#e4e4e4';
    g.lineWidth = 9;
    g.beginPath();
    g.arc(w * 0.62 - 9, y - 9, 15, 0.8, 5.4);
    g.arc(w * 0.62 + 9, y + 9, 15, 3.9, 8.5);
    g.stroke();
  }
  // red hatching between the bindings
  g.strokeStyle = '#8f1a20';
  g.lineWidth = 7;
  for (let i = 0; i < 9; i++) {
    g.beginPath();
    g.moveTo(w - 100, h * 0.43 + i * 15);
    g.lineTo(w - 24, h * 0.43 + i * 15 + 34);
    g.stroke();
  }
  // snow pressed onto the deck: soft lumps, thin at their rims
  for (let k = 0; k < 210; k++) {
    const x = rnd() * w, y = rnd() * h, r = 24 + rnd() ** 2 * 80, soft = g.createRadialGradient(x, y, r * 0.2, x, y, r);
    soft.addColorStop(0, `rgba(204,208,213,${0.45 + rnd() * 0.45})`);
    soft.addColorStop(0.7, 'rgba(200,204,210,.3)');
    soft.addColorStop(1, 'rgba(200,204,210,0)');
    g.fillStyle = soft;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.strokeStyle = '#17181b';
  g.lineWidth = 16;
  g.strokeRect(0, 0, w, h);
  const t = new THREE.CanvasTexture(c);
  t.flipY = false;
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 4;
  return t;
}

const { smoothstep: smooth } = THREE.MathUtils;
/** The film rider's clothes are cut wide and long: trousers with a low seat, a jacket over the hips, thick sleeves. Changes the shell where it
 *  hangs on its bones: 12 numbers a corner, place first, bone at 9. Legs run from the ankle (0) to the hip (0.86), arms from the wrist to 0.56. */
export function loose(data) {
  for (let j = 0; j < data.length; j += 12) {
    const bone = data[j + 9], x = data[j], y = data[j + 1], z = data[j + 2];
    if (bone === 3 || bone === 5) {
      const wide = 1 + 0.12 * smooth(y, 0.05, 0.13) + 0.1 * smooth(y, 0.2, 0.62); // his shadow shows two legs with light between them
      data[j] = x * wide;
      data[j + 2] = z * wide;
    } else if (bone === 7 || bone === 9) {
      const wide = 1 + 0.18 * smooth(y, 0.04, 0.16);
      data[j] = x * wide;
      data[j + 2] = z * wide;
    } else if (bone === 13) {
      const low = smooth(-y, 0, 0.16);
      data[j] = x * (1 + 0.35 * low);
      data[j + 1] = y - 0.09 * low;
      data[j + 2] = z * (1 + 0.1 * low);
    } else if (bone === 14 || bone === 16 || bone === 17) {
      const low = 1 - smooth(y, -0.1, 0.22), wide = 1.05 - (bone === 17 ? 0.03 : 0);
      data[j] = x * wide;
      data[j + 1] = y - 0.07 * low; // the coat ends at the hips
      data[j + 2] = z * (wide - 0.04 * low);
    }
  }
}
/** How each outfit is cut from the one model. The everyday jacket reaches well over the hips; the trousers are wide from the seat down and fall over the boot. */
export function cut(name, data) {
  if (name === 'film') return loose(data);
  for (let j = 0; j < data.length; j += 12) {
    const bone = data[j + 9], x = data[j], y = data[j + 1], z = data[j + 2];
    if (bone === 14 || bone === 16) data[j + 1] -= 0.05 * (1 - smooth(y, -0.1, 0.16));
    else if (bone === 3 || bone === 5) {
      const l = Math.hypot(x, z) || 1, wide = 1 + ((0.026 * (1 - smooth(y, 0.5, 0.68)) - 0.008 * (1 - smooth(y, 0.045, 0.1))) * smooth(l, 0.03, 0.07)) / l;
      data[j] = x * wide;
      data[j + 2] = z * wide;
      data[j + 1] = y - 0.02 * (1 - smooth(y, 0.04, 0.2));
    }
  }
}
/** The camera on top of the helmet, with its foot. Added at the end, where the head is. */
export function helmetCamera(data, index) {
  const old = data.length / 12, corners = [], faces = [];
  for (const [cx, cy, cz, sx, sy, sz] of [[0.02, 0.175, 0, 0.028, 0.016, 0.018], [0.022, 0.213, 0, 0.018, 0.024, 0.036]])
    for (const axis of [0, 1, 2])
      for (const side of [-1, 1]) {
        const at = old + corners.length / 12, a = (axis + 1) % 3, b = (axis + 2) % 3, c = [cx, cy, cz], s = [sx, sy, sz];
        for (const [p, q] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          const v = [...c], n = [0, 0, 0];
          v[axis] += side * s[axis];
          v[a] += p * s[a];
          v[b] += q * s[b];
          n[axis] = side;
          corners.push(...v, ...n, 0.875 + 0.01 * p, 0.875 + 0.01 * q, 1, 15, 15, 0);
        }
        faces.push(...(side > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map(k => at + k));
      }
  const more = new Float32Array(data.length + corners.length), all = new Uint16Array(index.length + faces.length);
  more.set(data);
  more.set(corners, data.length);
  all.set(index);
  all.set(faces, index.length);
  return { data: more, index: all };
}
/** Closes the sleeves on the inside and fills the wrists. Seen along his own arm one looked through the open cuff at the snow. The lids belong to the forearms and
 *  come before `at` in the index, where the parts end that a rider sees of himself. */
export function closedCuffs(data, index, at) {
  const old = data.length / 12, corners = [], faces = [], N = 12, R = 0.056;
  for (const bone of [7, 9]) {
    const first = old + corners.length / 12;
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * 2 * Math.PI, r = i === N ? 0 : R; // the last one is the middle, a little deeper
      corners.push(Math.cos(a) * r, i === N ? 0.03 : 0.012, Math.sin(a) * r, 0, -1, 0, 0.125 + 0.05 * Math.cos(a) * (r / R), 0.125 + 0.05 * Math.sin(a) * (r / R), 0.12, bone, bone, 0);
    }
    for (let i = 0; i < N; i++) faces.push(first + N, first + i, first + ((i + 1) % N));
    // Glove and sleeve both end at the joint, so a bent wrist opened a wedge between them. A round wrist about the joint fills it at any bend.
    const ball = old + corners.length / 12, B = 0.047, rows = 6;
    for (let k = 0; k <= rows; k++) {
      const up = -0.27 + (k / rows) * (0.27 + Math.PI / 2), y = Math.sin(up), c = Math.cos(up);
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * 2 * Math.PI, x = Math.cos(a) * c, z = Math.sin(a) * c;
        corners.push(B * x, B * y, B * z, x, y, z, 0.03 + (0.19 * i) / N, 0.03 + (0.12 * k) / rows, 0.3, bone === 7 ? 11 : 12, bone === 7 ? 11 : 12, 0);
        if (k && i) {
          const q = ball + k * (N + 1) + i, p = q - N - 1;
          faces.push(p - 1, q, p, p - 1, q - 1, q);
        }
      }
    }
  }
  const more = new Float32Array(data.length + corners.length), total = index.length + faces.length, all = more.length / 12 > 65535 ? new Uint32Array(total) : new Uint16Array(total);
  more.set(data);
  more.set(corners, data.length);
  all.set(index.subarray(0, at));
  all.set(faces, at);
  all.set(index.subarray(at), at + faces.length);
  return { data: more, index: all, at: at + faces.length };
}
