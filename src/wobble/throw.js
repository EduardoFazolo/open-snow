import * as THREE from 'three/webgpu';
// What throws snow into the air: the edge of his board, a landing, a fall, a boot. Port of splash, plough and kick of wobble-fx (MIT, see LICENSE); there a ball ploughs, here a board on edge does.
const V3 = THREE.Vector3, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), rnd = Math.random, some = n => Math.floor(n) + (rnd() < n % 1 ? 1 : 0);
const HALF = 0.72, EDGE = 0.125; // of the board, metres
// A fall throws 20 000 grains in one picture. Sines and powers of chance are looked up: worked out for every grain they held that picture up. SIN[i]: of i / TURN of a circle, SIN[i + TURN / 4]: its cosine.
const TURN = 8192, SIN = Float32Array.from({ length: TURN * 1.25 }, (_, i) => Math.sin((i / TURN) * 2 * Math.PI)), powers = {}, power = g => (powers[g] ??= Float32Array.from({ length: 4096 }, (_, i) => ((i + 0.5) / 4096) ** g));
export class Throw {
  grains = 1; // how much of everything
  dust = 1;
  high = 1; // how much higher it flies: through his own eyes the low part of it lies under the picture
  /** powder: what carries it. height(x, z): the snow, metres above the sea. */
  constructor(powder, height) { Object.assign(this, { powder, height }); }
  /** One picture's worth of the board's way. was, now: { at, T, S, N } as vectors, V: his speed, G: straight away from the mountain, soft: how much loose snow lies there (0..1), bank: how high the snow stands that he shoves before him. */
  board(was, now, V, G, dt, soft, bank = 0) {
    const { powder } = this, fast = V.length();
    if (!(dt > 0) || fast < 0.4) return;
    const { N, S, T } = now, o = G.clone().multiplyScalar(N.dot(G)).sub(N), tilt = o.length(), across = V.dot(S), along = Math.abs(V.dot(T));
    if (tilt > 1e-3) o.divideScalar(tilt); else o.copy(S).multiplyScalar(Math.sign(across) || 1);
    // The loaded edge is the low one. It throws to the side its base faces, and where the board slides to.
    const slides = V.clone().addScaledVector(T, -V.dot(T)), side = -Math.sign(o.dot(S)) || 1, out = o.clone().multiplyScalar(0.35 + tilt).addScaledVector(slides, 0.12).normalize(),
      stir = Math.min(9, Math.abs(across) + along * (0.05 + 0.6 * tilt)), low = side * EDGE;
    const edge = (u, k) => { const a = (p, t, s) => p.clone().addScaledVector(t, u).addScaledVector(s, low); return a(was.at, was.T, was.S).lerp(a(now.at, now.T, now.S), k); };
    const above = (p, by) => { p.y = Math.max(p.y, this.height(p.x, p.z) + by); return p; }; // a board that lies deep throws over the edge of its own groove: dust that began under the snow was gone at once
    if (bank > 0.05) this.#tumbles(edge, slides, V, G, dt, bank);
    let deep = 0;
    const depths = [-0.55, -0.2, 0.15, 0.5].map(u => { const p = edge(u, 1), d = clamp(this.height(p.x, p.z) - p.y, 0, 0.3); deep += d / 4; return d; });
    if (deep < 0.004) return;
    const much = Math.min(1.6, deep / 0.07) * soft, f = Math.min(7, 0.9 + 0.62 * stir), pace = Math.min(2.4, stir * 0.55), skid = Math.min(1, Math.abs(across) / 5), low1 = (1 - 0.25 * skid) * this.high, haze = 1 - 0.5 * skid, goes = 0.4 + 0.52 * skid; // goes: how much of his speed it takes along: sliding sideways the whole board shoves it, so it flies ahead of him while he slows down. sideways he shoves a wall of snow ahead of him, with a little less dust
    this.now = { deep, much, stir, tilt, across, along, soft, f };
    const one = (name, rate, lift, side1) => {
      for (let i = some(rate * (1 + 0.35 * skid) * much * pace * dt * this.grains); i > 0; i--) {
        const u = -HALF + 2 * HALF * rnd() ** 0.8, d = depths[Math.min(3, Math.floor(((u + HALF) / (2 * HALF)) * 4))]; // more towards the tail, where all of the snow has gone by
        if (d < 0.004) continue;
        const p = edge(-u, rnd()), away = f * (0.25 + side1 * rnd() ** 1.6), up = f * lift * low1 * rnd() * (0.6 + 0.8 * rnd()), stray = (rnd() - 0.5) * 0.3 * f, w = 0.04 + 0.08 * rnd();
        powder.throw(name, p.x + out.x * w, this.height(p.x + out.x * w, p.z + out.z * w) + 0.02 * rnd() - 0.01, p.z + out.z * w, V.x * goes + out.x * away + G.x * up + T.x * stray, 0.25 + V.y * goes + out.y * away + G.y * up + T.y * stray, V.z * goes + out.z * away + G.z * up + T.z * stray);
      }
    };
    one('grain', 15000, 0.74, 0.62);
    one('clump', 420, 0.62, 0.7);
    for (let i = some(56 * much * Math.min(stir, 5) * haze * dt * this.dust); i > 0; i--) {
      const p = above(edge(-HALF + 2 * HALF * rnd(), rnd()).addScaledVector(out, 0.08).addScaledVector(G, 0.05), 0.03), way = V.clone().multiplyScalar(goes).addScaledVector(out, f * (0.18 + 0.46 * rnd())).addScaledVector(G, f * low1 * (0.14 + 0.62 * rnd() ** 1.6));
      powder.lump(p, way, 0.06 + 0.09 * rnd(), skid * (0.5 + 0.5 * rnd()));
    }
    // What the edge planes off without a throw: low dust all along it, and the air he drags with him.
    const least = powder.now.cell * 1.9;
    if (much > 0.02) for (const u of [-0.5, 0, 0.5]) powder.push(above(edge(u, 0).addScaledVector(out, 0.1).addScaledVector(G, 0.06), 0.04), above(edge(u, 1).addScaledVector(out, 0.1).addScaledVector(G, 0.06), 0.04), Math.max(0.17, least), V.clone().multiplyScalar(goes + 0.02).addScaledVector(out, f * 0.42).addScaledVector(G, f * 0.3 * low1), 0.5, Math.min(0.5, dt * much * pace * 3.2 * haze * this.dust));
    if (fast > 3) powder.push(was.at.clone().addScaledVector(G, 0.9), now.at.clone().addScaledVector(G, 0.9), Math.max(0.42, least), V.clone().multiplyScalar(0.3), 0, 0);
  }
  /** The bank he shoves runs over: pieces break off its top and roll and fly on ahead of him, the more the faster he slides. */
  #tumbles(edge, slides, V, G, dt, bank) {
    const { powder } = this, fast = slides.length(), much = (bank / 0.35) * Math.min(1.5, fast / 7), D = slides.clone().divideScalar(Math.max(fast, 1e-3));
    if (much < 0.03) return;
    const top = () => { const p = edge(-HALF * 1.1 + 2.2 * HALF * rnd(), rnd()).addScaledVector(D, 0.16 + bank * (0.3 + 0.8 * rnd())); p.y = this.height(p.x, p.z) + bank * (0.55 + 0.4 * rnd()); return p; },
      way = (on, up) => V.clone().multiplyScalar(0.84 + 0.12 * rnd()).addScaledVector(D, on * (0.2 + rnd() ** 1.5)).addScaledVector(G, up * (0.15 + rnd() ** 1.4) * this.high).add(new V3((rnd() - 0.5) * 0.8, 0, (rnd() - 0.5) * 0.8));
    for (const [name, n, on, up] of [['clump', 420, 1.3 + 0.16 * fast, 0.9 + 0.17 * fast], ['grain', 17000, 1 + 0.3 * fast, 0.8 + 0.26 * fast]])
      for (let i = some(n * much * dt * this.grains); i > 0; i--) { const p = top(), v = way(on, up); powder.throw(name, p.x, p.y, p.z, v.x, v.y, v.z); }
    for (let i = some(30 * much * dt * this.dust); i > 0; i--) powder.lump(top(), way(0.8 + 0.25 * fast, 0.7 + 0.24 * fast), 0.06 + 0.1 * rnd(), 0.5 + 0.5 * rnd());
  }
  /** Something heavy lands: a crown that opens outwards, torn into tongues, with clumps on it and dust below. */
  splash(at, radius, strong, amount, V, sun, G) {
    const { powder } = this, phase = rnd() * 6.283, tongues = Float32Array.from({ length: 1024 }, (_, i) => { const a = (i / 1024) * 6.283; return Math.max(0.12, 0.6 + 0.26 * Math.sin(a * 5 + phase) + 0.2 * Math.sin(a * 9 + phase * 3.1) + 0.15 * Math.sin(a * 17 + phase * 1.7) + 0.1 * Math.sin(a * 31 + phase * 5.3)); }),
      toSun = Math.atan2(sun.z, sun.x), sx = Math.cos(toSun), sz = Math.sin(toSun), gx = -G.x / G.y, gz = -G.z / G.y, hill = (x, z) => gx * x + gz * z;
    const ring = (count, name, speed, gather, rise, spread, room, apart) => {
      const often = power(gather);
      for (let i = some(count * this.grains); i > 0; i--) {
        const a = (rnd() * TURN) | 0, c = SIN[a + TURN / 4], s = SIN[a];
        if (rnd() < apart * (0.5 - 0.5 * (c * sx + s * sz))) continue; // on the shaded side it would only hide the bright crown behind it
        const fast = speed * strong * tongues[a >> 3] * often[(rnd() * 4096) | 0], up = ((rise + spread * (rnd() + rnd() - 1)) * (TURN / 2 / Math.PI)) | 0, r = radius * (0.82 + room * (rnd() + rnd() - 1)), h = fast * SIN[up + TURN / 4];
        powder.throw(name, at.x + c * r, at.y + hill(c * r, s * r) + 0.03 * rnd(), at.z + s * r, V.x + c * h, V.y + fast * SIN[up] + hill(c * h, s * h), V.z + s * h);
      }
    };
    ring(46000 * amount, 'grain', 6.4, 0.42, 1.17, 0.16, 0.12, 0.55);
    ring(22000 * amount, 'grain', 3.6, 0.8, 0.95, 0.5, 0.3, 0.75);
    ring(640 * amount, 'clump', 4.4, 0.55, 1.12, 0.3, 0.2, 0);
    const p = at.clone(); p.y += 0.02;
    powder.push(p, p, radius * 1.4, V.clone().setY(V.y + 1.2 * strong), 3.4 * strong, 0.5 * amount * this.dust);
    const n = Math.round((20 + 76 * amount) * this.dust);
    for (let i = 0; i < n; i++) {
      const a = phase + ((i + 0.8 * rnd()) / n) * 6.283, c = Math.cos(a), s = Math.sin(a), up = 0.62 + 0.62 * rnd(), fast = Math.min(strong * (1.8 + 2.9 * rnd() ** 1.3), 2.7 / Math.cos(up)), h = Math.cos(up) * fast;
      if (Math.cos(a - toSun) < -0.35 - 0.5 * rnd()) continue;
      powder.lump(new V3(at.x + c * radius, at.y + hill(c * radius, s * radius) + 0.04, at.z + s * radius), new V3(V.x + c * h, V.y + Math.sin(up) * fast + hill(c * h, s * h), V.z + s * h), radius * (0.12 + 0.2 * rnd() ** 1.6));
    }
  }
  /** A body strikes the snow while it flies along: a wave of it goes ahead with him and comes down over him. hit: how hard (0..1.5). */
  wave(at, V, hit, soft, G) {
    const { powder } = this, fast = V.length(), much = hit * (0.6 + 0.4 * soft);
    const way = (keep, lift) => { const a = rnd() * 6.283, out = (0.5 + 0.2 * fast) * (0.3 + rnd()); return new V3(V.x * keep + Math.cos(a) * out, V.y * keep, V.z * keep + Math.sin(a) * out).addScaledVector(G, (0.9 + 0.26 * fast) * (0.25 + rnd()) * lift); };
    const from = r => { const a = rnd() * 6.283, x = at.x + Math.cos(a) * r * rnd(), z = at.z + Math.sin(a) * r * rnd(); return new V3(x, this.height(x, z) + 0.05, z); };
    for (let i = some(30 * much * this.dust); i > 0; i--) powder.lump(from(0.4), way(0.65 + 0.5 * rnd(), 1), 0.1 + 0.16 * rnd(), 0.6 + 0.4 * rnd());
    for (const [name, n] of [['clump', 150], ['grain', 5000]])
      for (let i = some(n * much * this.grains); i > 0; i--) { // from and way once more, in bare numbers
        const a = (rnd() * TURN) | 0, b = (rnd() * TURN) | 0, r = 0.45, x = at.x + SIN[a + TURN / 4] * r * rnd(), z = at.z + SIN[a] * r * rnd(), keep = 0.6 + 0.65 * rnd(), out = (0.5 + 0.2 * fast) * (0.3 + rnd()), up = (0.9 + 0.26 * fast) * (0.25 + rnd()) * 1.1;
        powder.throw(name, x, this.height(x, z) + 0.05, z, V.x * keep + SIN[b + TURN / 4] * out + G.x * up, V.y * keep + G.y * up, V.z * keep + SIN[b] * out + G.z * up);
      }
  }
  /** Something round goes through: a fallen body, a ball. */
  plough(at, V, radius, dt, G, lumps = 1) { // lumps: how many clumps fly with the powder; a ball pushed slowly breaks hardly any loose
    const { powder } = this, fast = Math.hypot(V.x, V.z), deep = this.height(at.x, at.z) - (at.y - radius), small = Math.min(1, (radius / 0.3) ** 2 * 3);
    if (fast < 0.15 || deep <= 0.004) return;
    const nx = V.x / fast, nz = V.z / fast, much = Math.min(1.6, (deep / radius) * 1.8) * dt, hill = (x, z) => -(G.x * x + G.z * z) / G.y, y = this.height(at.x, at.z), round = a => { const c = Math.cos(a), s = Math.sin(a); return [nx * c - nz * s, nz * c + nx * s]; };
    const spray = (rate, name, lift, side) => {
      for (let i = some(rate * much * small * Math.min(2.4, fast) * this.grains); i > 0; i--) {
        const [ox, oz] = round((rnd() - 0.5) * 2.7), out = Math.min(fast, 9) * (0.25 + side * rnd() ** 1.6), up = Math.min(fast, 9) * lift * rnd() * (0.6 + 0.8 * rnd()), w = radius * (0.72 + 0.3 * rnd()), vx = V.x * 0.42 + ox * out, vz = V.z * 0.42 + oz * out;
        powder.throw(name, at.x + ox * w, y + hill(ox * w, oz * w) + 0.03 * rnd(), at.z + oz * w, vx, 0.25 * small + up + hill(vx, vz), vz);
      }
    };
    spray(15000, 'grain', 0.72, 0.62);
    spray(260 * lumps, 'clump', 0.55, 0.62);
    for (let i = some(Math.min(fast, 9) * much * 56 * this.dust); i > 0; i--) {
      const [ox, oz] = round((rnd() < 0.5 ? -1 : 1) * (0.55 + 0.75 * rnd())), out = Math.min(fast, 9) * (0.18 + 0.42 * rnd()), vx = V.x * 0.4 + ox * out, vz = V.z * 0.4 + oz * out;
      powder.lump(new V3(at.x + ox * radius, y + hill(ox * radius, oz * radius) + 0.03, at.z + oz * radius), new V3(vx, Math.min(fast, 9) * (0.14 + 0.66 * rnd() ** 1.6) + hill(vx, vz), vz), radius * (0.18 + 0.24 * rnd()));
    }
  }
  /** A boot comes down and scuffs a little snow forward. */
  kick(x, y, z, heading) {
    const hx = Math.sin(heading), hz = -Math.cos(heading);
    for (let i = 0; i < 420; i++) {
      const a = rnd() * 6.283, out = 0.1 + 0.05 * rnd(), fast = 0.25 + 0.75 * rnd() ** 2, c = Math.cos(a), s = Math.sin(a) * 1.6;
      this.powder.throw(i % 7 ? 'grain' : 'clump', x + c * out, y + 0.01, z + s * out, c * fast + hx * 0.35, 0.35 + rnd(), s * fast + hz * 0.35);
    }
  }
}
