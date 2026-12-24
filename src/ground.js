// The real Les 2 Alpes surface on the CPU. The terrain shader evaluates the same cubic
// B-spline over the same numbers, so what you see is what you ride.
export class Ground {
  constructor(meta, heights, control) {
    Object.assign(this, { w: meta.width, h: meta.height, step: meta.step, west: meta.west, north: meta.north });
    this.data = heights;
    this.control = control; // control: RGBA bytes at half the height resolution
    this.cw = this.w >> 1;
    this.ch = this.h >> 1;
    this.wx = new Float64Array(4);
    this.wz = new Float64Array(4);
    this.dx = new Float64Array(4);
    this.dz = new Float64Array(4);
    this.s = { y: 0, gx: 0, gz: 0 };
  }
  sample(x, z) {
    // height and slope; returns a shared object
    const { w, h, step, data, wx, wz, dx, dz, s } = this;
    const u = Math.min(Math.max((x - this.west) / step - 0.5, 1), w - 3),
      v = Math.min(Math.max((z - this.north) / step - 0.5, 1), h - 3);
    const i = Math.floor(u),
      j = Math.floor(v);
    weights(u - i, wx);
    weights(v - j, wz);
    slopes(u - i, dx);
    slopes(v - j, dz);
    let y = 0,
      gx = 0,
      gz = 0;
    for (let r = 0; r < 4; r++) {
      const o = (j - 1 + r) * w + i - 1,
        a = data[o],
        b = data[o + 1],
        c = data[o + 2],
        d = data[o + 3];
      const row = a * wx[0] + b * wx[1] + c * wx[2] + d * wx[3];
      y += row * wz[r];
      gz += row * dz[r];
      gx += (a * dx[0] + b * dx[1] + c * dx[2] + d * dx[3]) * wz[r];
    }
    s.y = y;
    s.gx = gx / step;
    s.gz = gz / step;
    return s;
  }
  height(x, z) {
    return this.sample(x, z).y;
  }
  normal(x, z, out) {
    const s = this.sample(x, z);
    return out.set(-s.gx, 1, -s.gz).normalize();
  }
  surface(x, z, k) {
    // k: 0 groomed, 1 rock, 2 trees, 3 glacier -> 0..1
    const i = Math.min(Math.max(Math.floor((x - this.west) / (2 * this.step)), 0), this.cw - 1);
    const j = Math.min(Math.max(Math.floor((z - this.north) / (2 * this.step)), 0), this.ch - 1);
    return this.control[(j * this.cw + i) * 4 + k] / 255;
  }
}
function weights(t, o) {
  const s = 1 - t;
  o[0] = (s * s * s) / 6;
  o[1] = (3 * t * t * t - 6 * t * t + 4) / 6;
  o[2] = (3 * s * s * s - 6 * s * s + 4) / 6;
  o[3] = (t * t * t) / 6;
}
function slopes(t, o) {
  const s = 1 - t;
  o[0] = (-s * s) / 2;
  o[1] = (3 * t * t - 4 * t) / 2;
  o[2] = (-3 * s * s + 4 * s) / 2;
  o[3] = (t * t) / 2;
}
