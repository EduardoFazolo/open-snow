// A second set of clothes without a second model. The shell is painted from sixteen flat fields; an outfit is a dye per field, told apart
// for boots and gloves. 'own' is the everyday one. 'film' is what the rider of the helmet films wears, with a board drawn here.
import * as THREE from 'three/webgpu';

const lin = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
// what each field is painted with (sRGB), from public/rider/dye.png, bottom row first
const PAINT = [[48, 59, 70], [80, 95, 107], [59, 66, 73], [233, 96, 37], [232, 95, 36], [231, 228, 217], [88, 99, 107], [28, 48, 68], [53, 49, 47], [72, 89, 87], [188, 148, 102], [53, 47, 47], [85, 88, 83], [135, 87, 66], [255, 188, 76], [34, 45, 57]];
const FILM = {
  body: { 0: [21, 21, 23], 1: [27, 27, 30], 2: [24, 24, 26], 3: [19, 19, 21], 4: [20, 20, 22], 5: [33, 33, 36], 6: [30, 30, 32], 8: [18, 18, 19], 9: [23, 23, 25], 10: [42, 40, 38], 11: [22, 22, 23], 14: [30, 30, 31], 15: [17, 17, 18] },
  boot: { 0: [20, 20, 21], 1: [27, 27, 30], 2: [24, 24, 26], 3: [150, 20, 24], 6: [44, 44, 45], 8: [17, 17, 18], 9: [104, 17, 20], 10: [70, 70, 70], 15: [16, 16, 17] },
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
/** White deck, torn black and red flecks, dark rim. Drawn, not copied. */
export function whiteDeck() {
  const w = 512, h = 2560, c = new OffscreenCanvas(w, h), g = c.getContext('2d');
  let s = 20251202;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0), s / 2 ** 32);
  g.fillStyle = '#e9eaec';
  g.fillRect(0, 0, w, h);
  // Flecks gather in loose drifts and thin out between them.
  for (let k = 0; k < 26; k++) {
    const x = rnd() * w, y = rnd() * h, lean = rnd() * 6.3, red = rnd() < 0.42, size = 30 + rnd() * 110;
    for (let i = 0; i < 90; i++) {
      const far = rnd() ** 1.7 * size, a = rnd() * 6.3, px = x + Math.cos(a) * far + Math.cos(lean) * far * 0.8, py = y + Math.sin(a) * far + Math.sin(lean) * far * 1.5, r = 1 + rnd() ** 4 * 15 * (1 - far / size);
      g.fillStyle = red ? `rgba(${150 + rnd() * 40},${12 + rnd() * 16},${18 + rnd() * 14},${0.75 + rnd() * 0.25})` : `rgba(${14 + rnd() * 18},${14 + rnd() * 16},${18 + rnd() * 16},${0.7 + rnd() * 0.3})`;
      g.beginPath();
      for (let j = 0; j < 9; j++) {
        const t = (j / 9) * 6.283, q = r * (0.45 + rnd() * 0.9);
        g.lineTo(px + Math.cos(t) * q, py + Math.sin(t) * q * 1.3);
      }
      g.fill();
    }
  }
  g.strokeStyle = '#17181b';
  g.lineWidth = 14;
  g.strokeRect(0, 0, w, h);
  const t = new THREE.CanvasTexture(c);
  t.flipY = false;
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 4;
  return t;
}
