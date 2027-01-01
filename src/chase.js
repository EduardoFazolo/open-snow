import * as THREE from 'three/webgpu';
import { spring } from './body.js';
import { MOST } from './motion/cork.js';
import { recoil } from './recoil.js';
// The camera that rides behind. It follows where you are going, not where the board points, a good half second later: first the
// rider swings across the picture, then the view comes round. It sinks with him when he is pressed down, looks for the landing
// while he flies, and never enters a house, a trunk or the snow.
const UP = new THREE.Vector3(0, 1, 0),
  V = () => new THREE.Vector3(),
  { clamp, lerp, smoothstep: smooth } = THREE.MathUtils,
  ease = (r, dt) => 1 - Math.exp(-r * dt),
  want = V(),
  d = V(),
  side = V(),
  goal = V(),
  head = V(),
  aim = V(),
  TURNS = [0, 0.4, -0.4, 0.75, -0.75, 1, -1],
  CORNERS = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ];
export class Chase {
  offset = V();
  at = V();
  hop = V(); // what is left of the last change of the point it looks at
  free = 1; // how much of the way back is open
  step = 0; // metres stepped aside for a trunk
  swing = 0; // radians the camera has gone round him because a wall stands behind
  way = 0;
  lift = 0; // metres raised to clear what lies between
  sides = new Map(); // trunk -> the side the camera passes it on
  throwV = 0;
  thrown = 0; // the picture is knocked by a hit and swings back
  rollV = 0;
  rolled = 0;
  fell = 0;
  aimed = V();
  seek = 0;
  round = 0; // the side a cork is seen from
  constructor(resort, ground) {
    Object.assign(this, { resort, ground });
  }
  /** A hit, 0..1. side: which way it throws. */
  knock(k, way = 0) {
    this.throwV -= 2.6 * k;
    this.rollV += way * 1.5 * k;
  }
  /** The swing of a hit dies out; in the air too, where the lens is not this one (src/wing/follow.js). */
  settle(dt) {
    recoil(this, 'thrown', 'throwV', 130, 15, dt);
    recoil(this, 'rolled', 'rollV', 60, 8, dt);
  }
  /** How far from a to b one can see before a wall is in the way, 0..1. The ground only lifts the lens. */
  open(a, b) {
    const { resort } = this,
      n = 9,
      B = resort.boxes;
    for (let i = 1; i <= n; i++) {
      const t = i / n,
        x = lerp(a.x, b.x, t),
        y = lerp(a.y, b.y, t),
        z = lerp(a.z, b.z, t);
      for (const k of resort.bg.get(Math.floor(x / 40) * 4096 + Math.floor(z / 40)) ?? []) {
        const c = Math.cos(B[k + 2]),
          s = Math.sin(B[k + 2]),
          dx = x - B[k],
          dz = z - B[k + 1];
        // eaves reach over the walls, and the lens needs room
        if (y < B[k + 5] + 0.7 && Math.abs(dx * c + dz * s) < B[k + 3] + 0.9 && Math.abs(dz * c - dx * s) < B[k + 4] + 0.9)
          return Math.max((i - 1) / n, 0);
      }
    }
    return 1;
  }
  /** Is this point inside a house? */
  inside(q) {
    const B = this.resort.boxes;
    for (const k of this.resort.bg.get(Math.floor(q.x / 40) * 4096 + Math.floor(q.z / 40)) ?? []) {
      const c = Math.cos(B[k + 2]),
        s = Math.sin(B[k + 2]),
        dx = q.x - B[k],
        dz = q.z - B[k + 1];
      if (q.y < B[k + 5] + 0.3 && Math.abs(dx * c + dz * s) < B[k + 3] + 0.35 && Math.abs(dz * c - dx * s) < B[k + 4] + 0.35)
        return true;
    }
    return false;
  }
  /** How far to step aside, in metres to the right, so that the trunks he passes do not come through the lens. Once a side is chosen
      for a trunk it stays chosen, however he weaves. */
  aside(at, cam, right) {
    const { resort, sides } = this,
      T = resort.trees,
      ex = cam.x - at.x,
      ez = cam.z - at.z,
      L = Math.hypot(ex, ez) || 1;
    let push = 0,
      last = -1;
    for (const id of sides.keys()) if (Math.hypot(T[id * 4] - at.x, T[id * 4 + 2] - at.z) > 11) sides.delete(id);
    for (const [i, j] of CORNERS) {
      const c = resort.cellAt(at.x + i * 7, at.z + j * 7);
      if (!c || c[0] === last) continue;
      last = c[0];
      for (let k = c[0]; k < c[1]; k++) {
        const dx = T[k * 4] - at.x,
          dz = T[k * 4 + 2] - at.z;
        if (dx * dx + dz * dz > 80) continue;
        const along = (dx * ex + dz * ez) / L,
          lat = dx * right.x + dz * right.z,
          room = 0.95 + T[k * 4 + 3] * 0.012;
        if (along < -4 || along > L + 1.2) continue;
        let way = sides.get(k);
        if (!way) {
          if (Math.abs(lat) > room) continue;
          sides.set(k, (way = lat > 0 ? -1 : 1));
        }
        // the camera has to be at least `room` beside it, on the chosen side
        const need = way > 0 ? Math.max(lat + room, 0) : Math.min(lat - room, 0);
        if (Math.abs(need) > Math.abs(push)) push = need;
      }
    }
    return Math.max(Math.min(push, 2.2), -2.2);
  }
  /** Nothing gets into the lens: slide it round a trunk, or out of a wall by the shortest way. */
  clear(q) {
    const { resort } = this,
      T = resort.trees,
      B = resort.boxes;
    let last = -1;
    for (const [i, j] of CORNERS) {
      const c = resort.cellAt(q.x + i, q.z + j);
      if (!c || c[0] === last) continue;
      last = c[0];
      for (let k = c[0]; k < c[1]; k++) {
        const dx = q.x - T[k * 4],
          dz = q.z - T[k * 4 + 2],
          R = 0.42 + T[k * 4 + 3] * 0.012,
          d2 = dx * dx + dz * dz;
        if (d2 > R * R || q.y > T[k * 4 + 1] + T[k * 4 + 3]) continue;
        const d = Math.sqrt(d2) || 1e-3;
        q.x += (dx / d) * (R - d);
        q.z += (dz / d) * (R - d);
      }
    }
    for (const k of resort.bg.get(Math.floor(q.x / 40) * 4096 + Math.floor(q.z / 40)) ?? []) {
      const c = Math.cos(B[k + 2]),
        s = Math.sin(B[k + 2]),
        dx = q.x - B[k],
        dz = q.z - B[k + 1],
        u = dx * c + dz * s,
        w = dz * c - dx * s,
        eu = B[k + 3] + 0.3 - Math.abs(u),
        ew = B[k + 4] + 0.3 - Math.abs(w),
        up = B[k + 5] + 0.3 - q.y;
      if (eu <= 0 || ew <= 0 || up <= 0) continue;
      if (up < eu && up < ew) q.y += up;
      else if (eu < ew) {
        q.x += c * Math.sign(u) * eu;
        q.z += s * Math.sign(u) * eu;
      } else {
        q.x -= s * Math.sign(w) * ew;
        q.z += c * Math.sign(w) * ew;
      }
    }
  }
  /** In a cabin: near the stations the lens stands behind him in the back corner, out on the line it glides through the rear window and flies along outside. */
  #cabin(play, dt, lens) {
    const { cam } = play,
      { room, s, matrix } = play.ride,
      far = Math.min(s - room.out, room.into - s), // a hall is left before the lens goes outside
      k = smooth(far / room.line.speed, 3.5, 10); // seconds from the station
    play.rider.forward(want).applyAxisAngle(UP, play.yaw);
    side.crossVectors(want, UP).normalize();
    d.copy(want).applyAxisAngle(side, clamp(play.pitch - 0.1, -1.2, 0.6));
    // inside, from the cabin's own corner
    head.set(...(room.stand ? [0.95, room.floor + 1.78, 1.2] : [0.32, room.floor + 1.5, 0.95])).applyMatrix4(matrix);
    // outside, round him as in riding
    goal.copy(play.at).addScaledVector(d, -room.view[0]).addScaledVector(side, room.view[1]);
    goal.y += room.view[2];
    goal.y = Math.max(goal.y, this.ground.height(goal.x, goal.z) + 0.8);
    cam.position.lerpVectors(head, goal, k);
    aim.copy(play.at).addScaledVector(d, 7).addScaledVector(side, room.view[1] * 0.35);
    aim.y += 1.5;
    aim.sub(cam.position).normalize().lerp(d, 1 - k).add(cam.position);
    cam.lookAt(aim);
    play.dir.copy(want);
    play.fresh = false;
    this.offset.subVectors(cam.position, play.at);
    if (Math.abs(lens - cam.fov) > 0.01) {
      cam.fov += (lens - cam.fov) * ease(2, dt);
      cam.updateProjectionMatrix();
    }
  }
  /** On foot, over his right shoulder. It turns with the mouse, exactly, and only its distance changes: nearer at once when a wall comes between, back slowly.
      Returns false where there is no room for it: then he looks through his own eyes. */
  foot(play, dt, anew) {
    const { cam, walker: w } = play,
      { ground } = this,
      cp = Math.cos(w.pitch);
    d.set(Math.sin(w.yaw) * cp, Math.sin(w.pitch), -Math.cos(w.yaw) * cp);
    head.set(w.pos.x, w.level - w.sink + 1.5, w.pos.z);
    goal.copy(head).addScaledVector(d, -2.7);
    goal.x += Math.cos(w.yaw) * 0.42;
    goal.z += Math.sin(w.yaw) * 0.42;
    goal.y += 0.12;
    goal.sub(head);
    const way = this.reach(head, goal);
    if (anew) (this.near = way), (this.over = 0);
    this.near = way < this.near ? way : this.near + (way - this.near) * ease(2.5, dt);
    if (this.near < (anew ? 0.36 : 0.26)) return false;
    // never under the snow, nor behind the edge of a bank
    let low = 0;
    for (const t of [0.5, 0.75, 1, 1.15]) {
      const k = t * this.near,
        x = head.x + goal.x * k,
        z = head.z + goal.z * k;
      low = Math.max(low, (Math.max(ground.height(x, z), play.hands.floor(x, z)) + 0.35 - head.y - goal.y * k) / Math.max(t, 0.75));
    }
    this.over += (low - this.over) * (anew ? 1 : ease(low > this.over ? 18 : 4, dt));
    const c = cam.position.copy(head).addScaledVector(goal, this.near);
    c.y += this.over;
    this.clear(c);
    c.y = Math.max(c.y, play.hands.floor(c.x, c.z) + 0.25);
    cam.rotation.set(w.pitch - Math.atan(this.over / 5), -w.yaw, 0, 'YXZ');
    return true;
  }
  /** How much of the way from a along v is free of walls, 0..1. Exact, so that it never jumps from one step of the way to the next. */
  reach(a, v) {
    const { resort } = this,
      B = resort.boxes,
      room = 0.32;
    let free = 1;
    for (const k of resort.bg.get(Math.floor(a.x / 40) * 4096 + Math.floor(a.z / 40)) ?? []) {
      const c = Math.cos(B[k + 2]),
        s = Math.sin(B[k + 2]),
        dx = a.x - B[k],
        dz = a.z - B[k + 1];
      let from = 0,
        to = free;
      for (const [p, q, half, last] of [
        [dx * c + dz * s, v.x * c + v.z * s, B[k + 3] + room],
        [dz * c - dx * s, v.z * c - v.x * s, B[k + 4] + room],
        [a.y, v.y, B[k + 5] + room, true], // a house has a roof and stands on the ground
      ]) {
        if (Math.abs(q) < 1e-6) {
          if (p > half || (!last && p < -half)) to = -1;
          continue;
        }
        const t0 = ((last ? (q > 0 ? -1e6 : half) : -Math.sign(q) * half) - p) / q,
          t1 = ((last ? (q > 0 ? half : -1e6) : Math.sign(q) * half) - p) / q;
        from = Math.max(from, t0);
        to = Math.min(to, t1);
      }
      if (from < to) free = Math.min(free, from);
    }
    return free;
  }
  update(play, dt, lens) {
    if (play.ride?.matrix) return this.#cabin(play, dt, lens);
    const snow = play.afoot ?? this.ground; // the snow one sees: with the mounds of the wind on it, or they hide his board from behind
    // While he tumbles he is where his hips are, on the board where the board is. The view passes from one to the other, it does not jump.
    if (play.fresh) this.hop.setScalar(0);
    this.hop.multiplyScalar(Math.exp(-5 * dt));
    const { cam, rider: r } = play,
      at = this.at.copy(play.at).add(this.hop),
      { ground } = this,
      speed = r.vel.length(),
      riding = !play.ride,
      down = r.grounded && riding,
      falling = !!play.falling;
    // Follow the way, look a little into the turn, tip with it.
    if (speed > 1.5 && riding) want.copy(r.vel);
    else if (Math.abs(r.input.steer) > 0.1 || !riding) r.forward(want);
    else want.copy(play.dir); // standing still: keep the view he stopped with
    want.y = Math.min(want.y * 0.62, 0.02 * Math.min(speed, 4)); // going up, look along the snow, not into the sky
    const fell = (this.fell += ((falling ? 1 : 0) - this.fell) * ease(falling ? 5 : 1.6, dt)); // 1 while he tumbles
    if (fell > 0.01) want.y = Math.max(want.y, -0.35 * Math.hypot(want.x, want.z)); // stay calm and level above it
    want.normalize();
    const much = play.swings ?? 1,
      lead = (play.sway = spring(play, 'sway', down && !falling ? r.edge * Math.min(speed / 9, 1) : 0, 4.2, dt)) * much;
    want.applyAxisAngle(UP, -lead * 0.2);
    play.dir.lerp(want, ease((1.5 + Math.min(speed, 20) * 0.08) * (falling ? 0.5 : 1), dt)).normalize();
    d.copy(play.dir).applyAxisAngle(UP, play.yaw);
    side.crossVectors(d, UP).normalize();
    d.applyAxisAngle(side, play.pitch);
    const pace = spring(play, 'pace', Math.min(speed / 25, 1.2), 1.5, dt),
      high = spring(play, 'high', down || !riding ? 0 : 0.35 + 0.8 * clamp((r.landing?.time ?? 0) / 1.6, 0, 1), 3.2, dt),
      over = spring(play, 'over', down && !falling ? r.danger : 0, 3, dt), // danger behind the lip: rise and look over it
      press = spring(play, 'press', down ? clamp(r.g - 1, -0.4, 2.5) : -0.35, 9, dt),
      // A trick in a long flight wants to be seen: nearer, lower, against the sky and not the snow, a little from the side he lies over to. Back before he lands.
      T = r.landing?.time ?? 0,
      lies = r.cork?.on ? r.cork.far / MOST : 0,
      show = Math.max(spring(play, 'show', !r.grounded && riding && r.trick && T > 0.38 ? Math.max(r.grab, lies) * smooth(r.air + T, 0.9, 1.5) : 0, 4, dt), 0);
    if (lies > 0.05) this.round += (r.cork.turn - this.round) * ease(4, dt);
    else if (r.grounded) this.round *= 1 - ease(4, dt);
    // Close behind and low when it runs, so that the ground rushes by. Pressed into a turn or a hollow, the lens sinks too.
    goal
      .copy(at)
      .addScaledVector(d, -(4.05 - 0.3 * pace + 0.7 * fell - 0.75 * show))
      .addScaledVector(side, lead * 0.62 + 1.1 * this.round * show);
    goal.y += 1.62 - 0.22 * pace + high * (1 - 0.8 * show) - 0.45 * show - 0.13 * press + 0.55 * fell + 1.5 * over;
    goal.y = Math.max(goal.y, snow.height(goal.x, goal.z) + 0.7);
    goal.sub(at);
    // Off a steep drop the hill behind him is high: come nearer instead of staying up there.
    {
      const L = goal.length();
      const most = 4.9 + 0.8 * fell + 0.8 * over - 1.3 * show;
      if (L > most) goal.multiplyScalar(most / L);
    }
    const anew = play.fresh;
    if (anew) {
      this.offset.copy(goal);
      this.step = this.fell = 0;
      this.sides.clear();
      this.thrown = this.throwV = this.rolled = this.rollV = this.seek = this.round = 0;
      play.fresh = false;
    } else this.offset.lerp(goal, ease(6, dt));
    this.settle(dt);
    // Walls and trunks: come closer at once, go back slowly. Too close, look over his head.
    head.copy(at);
    head.y += 1.35;
    // A wall right behind him: go round to where there is room, rather than press against his back.
    {
      const room = a => this.open(head, goal.copy(this.offset).applyAxisAngle(UP, a).add(at));
      if (anew || (this.look = (this.look ?? 0) - dt) < 0) {
        this.look = 0.15;
        if (room(this.way) < 0.8 || (this.way && room(0) > 0.95))
          this.way = this.inside(head) ? 0 : (TURNS.find(a => room(a) > 0.9) ?? 0);
      }
      this.swing = anew ? this.way : this.swing + (this.way - this.swing) * ease(this.way ? 2.6 : 1.1, dt);
    }
    // The board goes up and down over the mounds, the lens glides: one sees his legs work.
    const mound = 0.85 * (play.tracks?.wobble?.bumps.over ?? 0);
    if (play.knocked) this.knock(0.13 * play.knocked);
    cam.position.copy(this.offset).applyAxisAngle(UP, this.swing).add(at);
    cam.position.y -= mound;
    this.step += (this.aside(at, cam.position, side) - this.step) * ease(13, dt);
    cam.position.addScaledVector(side, this.step);
    const way = this.open(head, cam.position);
    if (anew) this.free = way;
    this.free += (way - this.free) * ease(way < this.free ? 16 : 1.8, dt);
    if (this.free < 0.995) {
      const back = goal.copy(cam.position);
      cam.position.lerpVectors(head, back, Math.max(this.free, 0.12));
      if (this.inside(cam.position)) cam.position.lerpVectors(head, back, Math.max((this.free = Math.min(way, this.free)), 0.12));
      cam.position.y += 0.75 * clamp((0.5 - this.free) / 0.4, 0, 1);
    }
    cam.position.y += this.thrown * much;
    this.clear(cam.position);
    // Over the snow and well clear of rock, whose blocks stand higher than the ground they lie on. It begins to rise before he takes it
    // over the lip: what counts is the highest ground between him and a little behind the lens.
    {
      const c = cam.position;
      let low = 0;
      for (const t of [0.45, 0.7, 0.85, 1, 1.2]) {
        const x = at.x + (c.x - at.x) * t,
          z = at.z + (c.z - at.z) * t,
          line = at.y + 1 + (c.y - at.y - 1) * t;
        low = Math.max(
          low,
          (snow.height(x, z) + 0.4 + 1.8 * Math.min(ground.surface(x, z, 1) * 1.6, 1) - line) / Math.max(t, 0.6),
        );
      }
      this.lift += (low - this.lift) * (anew ? 1 : ease(low > this.lift ? 13 : 2.2, dt));
      c.y += this.lift;
      c.y = Math.max(c.y, snow.height(c.x, c.z) + 0.4 + 0.5 * ground.surface(c.x, c.z, 1));
    }
    // In a long flight the eye goes to the snow that is coming.
    const land = r.landing;
    this.seek +=
      ((land && land.time < 3 && play.yaw * play.yaw < 0.04 ? 0.42 * clamp((r.air - 0.25) / 0.5, 0, 1) : 0) - this.seek) *
      ease(2.6, dt);
    aim.set(at.x + d.x * 7, at.y - mound + 1.5 - 0.6 * Math.abs(lead) - 0.9 * over + d.y * 6 + this.thrown * much * 0.97, at.z + d.z * 7);
    if (land) {
      const L = Math.hypot(land.x - at.x, land.z - at.z) || 1,
        k = 7 / Math.max(L, 7);
      this.aimed.set(at.x + (land.x - at.x) * k, at.y + 1.2 + (land.y - at.y) * k, at.z + (land.z - at.z) * k);
    }
    if (this.seek > 0.003) aim.lerp(this.aimed, this.seek);
    if (show > 0.01) aim.lerp(head.set(at.x, at.y + 1, at.z), 0.5 * show);
    if (fell > 0.01) aim.lerp(head.set(at.x, at.y + 0.5, at.z), 0.72 * fell); // he is what matters now
    if (Math.abs(this.swing) > 0.05) aim.lerp(head.set(at.x, at.y + 1.1, at.z), Math.min(Math.abs(this.swing) * 0.55, 0.85)); // beside him, look at him
    cam.lookAt(aim);
    // Hard snow and speed set the picture trembling, never shaking; what his legs do not swallow of rough ground he sees as well.
    const t = play.time,
      rough = down ? (Math.max(speed - 9, 0) / 24) * (0.3 + 0.6 * r.under.firm + 0.8 * r.skid) + 0.8 * r.rattle + 0.5 * clamp(r.g - 2, 0, 1.5) : 0;
    play.shake += (Math.min(rough, 1.3) - play.shake) * ease(5, dt);
    cam.rotateZ(
      -lead * Math.min(speed / 14, 1) * 0.1 +
        (this.rolled * 0.12 +
          (down ? r.stumbleSide * r.stumble * 0.085 * Math.sin(t * 7.5) : 0) +
          Math.sin(t * 23 + Math.sin(t * 7)) * 0.0014 * play.shake) *
          much,
    );
    cam.rotateX(Math.sin(t * 31 + 1.7 * Math.sin(t * 9)) * 0.0019 * play.shake * much);
    // The lens of the reference camera, and a little wider when it runs.
    const fov = lens + 9 * clamp((speed - 8) / 26, 0, 1);
    if (Math.abs(fov - cam.fov) > 0.01) {
      cam.fov += (fov - cam.fov) * ease(2, dt);
      cam.updateProjectionMatrix();
    }
  }
}
