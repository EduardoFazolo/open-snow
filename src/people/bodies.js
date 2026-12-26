// Works out the bodies of the people in the village while the game loads: every corner in every pose, from the corners once and the bones of each pose
// (public/people/street.bin, tools/rider/street.mjs). Written behind the poses of the runs in the same two maps, so walking costs the picture nothing new.
/** The head of the file, and each body: rows(name, first, places, turns) fills them in from row `first` on. */
export class Bodies {
  constructor(bytes, toHalf, fromHalf) {
    const size = new Uint32Array(bytes, 0, 1)[0], head = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 4, size)));
    Object.assign(this, { bytes, base: 4 + size, toHalf, fromHalf, head, rows: 2 * head.walk + head.loaded + head.free, metres: head.metres });
    const { walk, loaded, free } = head;
    // Where each way to move begins, and between which two poses one stands.
    this.go = { loaded: 0, free: walk };
    this.stand = { loaded: 2 * walk, free: 2 * walk + loaded };
  }
  fill(name, first, places, turns) {
    // Gives back which corners are the face of somebody without goggles.
    const { head, bytes, base, toHalf, fromHalf } = this, b = head.bodies.find(b => b.name === name), n = b.corners, B = b.bones,
      at16 = new Uint16Array(bytes, base + b.at, 6 * n), dir = new Int8Array(bytes, base + b.dir, 4 * n), bone = new Uint8Array(bytes, base + b.bone, 4 * n), much = new Uint8Array(bytes, base + b.much, 4 * n),
      poses = new Float32Array(bytes, base + b.poses, 8 * B * this.rows), at = Float32Array.from(at16, fromHalf), m = new Float32Array(12 * B);
    for (let row = 0; row < this.rows; row++) {
      for (let k = 0; k < B; k++) {
        const o = 8 * (row * B + k), [px, py, pz, x, y, z, w, s] = poses.subarray(o, o + 8), a = s ? 1 : 0;
        m.set([a * (1 - 2 * (y * y + z * z)), s * 2 * (x * y - w * z), a * 2 * (x * z + w * y), px, a * 2 * (x * y + w * z), s * (1 - 2 * (x * x + z * z)), a * 2 * (y * z - w * x), py, a * 2 * (x * z - w * y), s * 2 * (y * z + w * x), a * (1 - 2 * (x * x + y * y)), pz], 12 * k);
      }
      const hat = (row >= head.walk && row < 2 * head.walk) || row >= this.stand.free ? 3 : 0;
      for (let i = 0; i < n; i++) {
        const c = 6 * i + hat, X = at[c], Y = at[c + 1], Z = at[c + 2], u = dir[4 * i], v = dir[4 * i + 1], w = dir[4 * i + 2];
        let x = 0, y = 0, z = 0, a = 0, b = 0, d = 0;
        for (let j = 4 * i; j < 4 * i + 4; j++) {
          const h = much[j] / 255, o = 12 * bone[j];
          if (!h) continue;
          x += h * (m[o] * X + m[o + 1] * Y + m[o + 2] * Z + m[o + 3]), y += h * (m[o + 4] * X + m[o + 5] * Y + m[o + 6] * Z + m[o + 7]), z += h * (m[o + 8] * X + m[o + 9] * Y + m[o + 10] * Z + m[o + 11]);
          a += h * (m[o] * u + m[o + 1] * v + m[o + 2] * w), b += h * (m[o + 4] * u + m[o + 5] * v + m[o + 6] * w), d += h * (m[o + 8] * u + m[o + 9] * v + m[o + 10] * w);
        }
        const o = 4 * ((first + row) * n + i), l = Math.abs(a) + Math.abs(b) + Math.abs(d) || 1;
        (places[o] = toHalf(x)), (places[o + 1] = toHalf(y)), (places[o + 2] = toHalf(z));
        (a /= l), (b /= l);
        if (d < 0) [a, b] = [(1 - Math.abs(b)) * (a < 0 ? -1 : 1), (1 - Math.abs(a)) * (b < 0 ? -1 : 1)];
        (turns[o] = Math.round(a * 127)), (turns[o + 1] = Math.round(b * 127));
      }
    }
    return new Uint8Array(bytes, base + b.face, n);
  }
}
