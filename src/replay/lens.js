import { Fn, If, screenUV, uniform, vec2 } from 'three/tsl';
import { Vector2, Vector4 } from 'three';
// A film replay is seen through the film's own lens: straight lines bend a little and the edges take in more than a flat picture can.
// Record: { F, k1, k2, cx, cy } in pixels of a 1280 x 720 picture. A point r (in focal lengths) from the middle looks r (1 + k1 r2 + k2 r4) radians away from it.
const on = uniform(0),
  bend = uniform(new Vector4()), // F, k1, k2 over a picture 720 high
  centre = uniform(new Vector2()),
  half = uniform(new Vector2(1, 1)), // of the flat picture, tangents
  shape = uniform(1);
const angle = (l, r) => Math.min(r * (1 + l.k1 * r * r + l.k2 * r ** 4), 1.35);
export const lens = {
  now: null,
  changed: null, // told when the lens goes on or off
  /** The lens to look through, or null for the game's own flat one. */
  set(l, cam) {
    const was = this.now;
    this.now = l?.F ? l : null;
    on.value = +!!this.now;
    if (!was !== !this.now) this.changed?.();
    if (!this.now) return;
    const a = cam.aspect;
    let w = 0,
      h = 0;
    for (const u of [-1, 0, 1])
      for (const v of [-1, 0, 1]) {
        const x = (u * 360 * a - (l.cx - 640)) / l.F,
          y = (v * 360 - (l.cy - 360)) / l.F,
          r = Math.hypot(x, y),
          k = r ? Math.tan(angle(l, r)) / r : 1;
        w = Math.max(w, Math.abs(x * k));
        h = Math.max(h, Math.abs(y * k));
      }
    h = Math.max(h, w / a) * 1.01;
    half.value.set(h * a, h);
    bend.value.set(l.F, l.k1, l.k2, 0);
    centre.value.set(l.cx - 640, l.cy - 360);
    shape.value = a;
    this.fov = (Math.atan(h) * 360) / Math.PI;
    if (Math.abs(cam.fov - this.fov) > 1e-4) {
      cam.fov = this.fov;
      cam.updateProjectionMatrix();
    }
  },
};
/** Where on the screen something in this direction shows (camera space, -z ahead), 0..1 from the top left. Only through a film's lens. */
export function onScreen(x, y, z, out) {
  const l = lens.now,
    goal = Math.atan2(Math.hypot(x, y), -z),
    side = Math.max(Math.hypot(x, y), 1e-6);
  let low = 0,
    high = 1.6;
  for (let i = 0; i < 18; i++) {
    const r = (low + high) / 2;
    if (angle(l, r) < goal) low = r;
    else high = r;
  }
  out.x = 0.5 + ((low * x * l.F) / side + l.cx - 640) / (720 * shape.value);
  out.y = 0.5 + ((-low * y * l.F) / side + l.cy - 360) / 720;
}
/** Where in the flat picture this pixel of the screen looks. */
export const through = Fn(() => {
  const p = screenUV.toVar();
  If(on.greaterThan(0.5), () => {
    const d = p.sub(0.5).mul(vec2(shape.mul(720), 720)).sub(centre).div(bend.x).toVar(),
      r2 = d.dot(d).toVar(),
      r = r2.sqrt().max(1e-5),
      t = r.mul(r2.mul(bend.y).add(r2.mul(r2).mul(bend.z)).add(1)).min(1.35);
    p.assign(d.mul(t.tan().div(r)).div(half).mul(0.5).add(0.5));
  });
  return p;
});
