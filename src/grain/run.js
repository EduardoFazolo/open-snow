import { RideSnow, ground } from './ride.js';
// The big snow box: a board cuts through the snow at any speed. Keys 1 to 5: speed. Space: hard stop, again: go on. S: slow motion. Drag: look round.
const q = new URLSearchParams(location.search),
  chip = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }),
  timed = chip.features.has('timestamp-query'),
  device = await chip.requestDevice({ requiredFeatures: timed ? ['timestamp-query'] : [], requiredLimits: { maxStorageBufferBindingSize: 1 << 27, maxStorageBuffersPerShaderStage: 8 } }),
  canvas = document.getElementById('c'), ctx = canvas.getContext('webgpu'), format = navigator.gpu.getPreferredCanvasFormat();
device.addEventListener('uncapturederror', e => console.error(e.error.message));
ctx.configure({ device, format, alphaMode: 'opaque' });
const snow = new RideSnow(device, format), SLOPE = 0.33, HZ = snow.hz, TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t, sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); },
  norm = a => { const l = Math.hypot(...a); return a.map(v => v / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
snow.down = [0, -9.81 * Math.cos(SLOPE), -9.81 * Math.sin(SLOPE)]; snow.zen = [0, Math.cos(SLOPE), Math.sin(SLOPE)];
const sun = norm([-0.82, 0.42, -0.36]);
/** The rider: rides linked turns at a set speed, or stops as hard as snow allows. */
const ride = { x: 0, z: 0, v: 14, want: 14, phase: 0, way: 0, yaw: 0, lean: 0, y: null, stop: 0, side: 1, t: 0,
  step(dt) {
    this.t += dt; const g = 9.81;
    if (this.stop) { this.stop += dt; const k = sm(0, 0.4, this.stop); this.v = Math.max(0, this.v - 8.6 * k * dt); this.way *= Math.exp(-dt * 0.8); const y0 = this.yaw; this.yaw = this.way + this.side * 1.42 * k; this.turn = (this.yaw - y0) / dt; this.lean += (-this.side * mix(0.55, 0.28, sm(8, 0, this.v)) - this.lean) * Math.min(1, dt * 9); }
    else { this.v += clamp(this.want - this.v, -6 * dt, 7 * dt); const v = Math.max(this.v, 2), A = mix(0.8, 0.36, sm(5, 40, v)), R = Math.max(7, (v * v) / 12.5), wave = TAU * A * R, p = (this.phase += (TAU * v * dt) / wave), w0 = this.way, y0 = this.yaw; this.way += clamp(A * Math.sin(p) - this.way, -3 * dt, 3 * dt); const k = (this.way - w0) / dt / v, lean = Math.atan((v * v * k) / g); this.lean += (clamp(lean, -1, 1) - this.lean) * Math.min(1, dt * 14); const slip = this.lean * (this.drift ?? mix(0.55, 0.28, sm(6, 35, v))); this.yaw += (this.way + slip - this.yaw) * Math.min(1, dt * 14); this.turn = (this.yaw - y0) / dt; }
    this.x += Math.sin(this.way) * this.v * dt; this.z -= Math.cos(this.way) * this.v * dt;
  },
  pose() {
    const { x, z, yaw, lean, v } = this, T0 = [Math.sin(yaw), 0, -Math.cos(yaw)], R0 = [Math.cos(yaw), 0, Math.sin(yaw)], h = (u, s) => ground(x + T0[0] * u + R0[0] * s, z + T0[2] * u + R0[2] * s), far = 0.6 + v * 0.035, way = this.way, m = i => ground(x + (Math.sin(way) * far * i) / 4, z - (Math.cos(way) * far * i) / 4), dips = [-4, -3, -2, -1, 0, 1, 2, 3, 4].map(m), up = (h(0.7 + v * 0.015, 0) - h(-0.7 - v * 0.015, 0)) / (1.4 + v * 0.03), side = (h(0, 0.4) - h(0, -0.4)) / 0.8, y = dips.reduce((a, b, i) => a + b * (5 - Math.abs(i - 4)), 0) / 25;
    const nose = this.nose ?? (this.stop ? 0.02 : mix(0.13, 0.06, sm(4, 35, v))), T = norm([T0[0], up + nose, T0[2]]), flat = norm([R0[0], side, R0[2]]), n = norm(cross(flat, T)), c = Math.cos(lean), s = Math.sin(lean), N = n.map((q, i) => q * c + flat[i] * s), S = norm(cross(T, N)), deep = this.dip ?? mix(0.075, 0.03, sm(4, 33, v)) * (this.stop ? mix(1, 1.25, sm(0, 0.5, this.stop)) : 1);
    const at = [x, y - deep, z], old = this.last, V = [Math.sin(this.way) * v, 0, -Math.cos(this.way) * v]; V[1] = old && this.t > old.t ? clamp((at[1] - old.y) / (this.t - old.t), -6, 6) : 0; this.last = { y: at[1], t: this.t }; return { at, T, S, N, V, turn: -(this.turn ?? 0) };
  } };
const size = v => (v < +(q.get('fine') ?? 3) ? 0.025 : v < +(q.get('mid') ?? 21) ? 0.05 : 0.1);
const cam = { yaw: 0, pitch: 0, far: 4.4, high: 1.9, way: 0, x: null, y: 0, z: 0 };
const eyes = (w, h, dt) => {
  const p = ride.last ?? { y: 0 }; if (cam.x === null) { cam.way = ride.way; cam.x = ride.x; cam.z = ride.z; cam.y = ground(ride.x, ride.z); } cam.way += (ride.way * 0.85 - cam.way) * Math.min(1, dt * 3.5); cam.x = ride.x; cam.z = ride.z; cam.y += (ground(ride.x, ride.z) - cam.y) * Math.min(1, dt * 9);
  const a = cam.way + cam.yaw, dir = [Math.sin(a), 0, -Math.cos(a)], far = cam.far, eye = [cam.x - dir[0] * far * Math.cos(cam.pitch), 0, cam.z - dir[2] * far * Math.cos(cam.pitch)]; eye[1] = Math.max(cam.y + cam.high + Math.sin(cam.pitch) * far, ground(eye[0], eye[2]) + 0.45);
  const aim = [cam.x + dir[0] * 1.6, cam.y + 0.35, cam.z + dir[2] * 1.6], back = norm(eye.map((v, i) => v - aim[i])), right = norm(cross(snow.zen, back)), up = cross(back, right); return { eye, right, up, back, w, h, tanY: Math.tan((71 * Math.PI) / 360) };
};
snow.start(0, 0);
const stamps = timed && device.createQuerySet({ type: 'timestamp', count: 4 }), sums = timed && device.createBuffer({ size: 256, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
let busy = false, ms = [0, 0], count = [0, 0], sharp = +(q.get('sharp') ?? 1.5), board;
export function frame(steps = HZ / 60, shown = true) {
  const w = Math.round(innerWidth * Math.min(devicePixelRatio, sharp)), h = Math.round(innerHeight * Math.min(devicePixelRatio, sharp)); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const e = device.createCommandEncoder(), t = timed && !busy && shown && steps > 0, mark = i => (t ? { querySet: stamps, beginningOfPassWriteIndex: i, endOfPassWriteIndex: i + 1 } : undefined);
  snow.cell = size(ride.v * (ride.stop ? 2 : 1)); if (steps || !board) snow.run(e, steps, () => { ride.step(1 / HZ); return (board = ride.pose()); }, sun, mark(0));
  if (shown) snow.draw(e, eyes(w, h, steps / HZ), sun, ctx.getCurrentTexture().createView(), board, mark(2)); else eyes(w, h, steps / HZ);
  let back; if (t) { back = device.createBuffer({ size: 48, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }); e.resolveQuerySet(stamps, 0, 4, sums, 0); e.copyBufferToBuffer(sums, 0, back, 0, 32); e.copyBufferToBuffer(snow.L, 12, back, 32, 4); e.copyBufferToBuffer(snow.Y, 12, back, 36, 4); busy = true; }
  device.queue.submit([e.finish()]);
  back?.mapAsync(GPUMapMode.READ).then(() => { const r = back.getMappedRange(), a = new BigInt64Array(r, 0, 4); ms = [Number(a[1] - a[0]) / 1e6, Number(a[3] - a[2]) / 1e6]; count = [...new Uint32Array(r, 32, 2)]; back.destroy(); busy = false; });
}
const SPEEDS = [20, 50, 80, 120, 150], bar = document.getElementById('b'), text = document.getElementById('t'), pace = kmh => { ride.want = kmh / 3.6; ride.stop = 0; }, halt = () => (ride.stop ? (ride.stop = 0) : ((ride.stop = 1e-4), (ride.side = Math.sign(ride.lean) || 1)));
let slow = 1;
window.run = { snow, device, ride, cam, frame, pace, halt, set jump(kmh) { pace(kmh); ride.v = kmh / 3.6; }, get ms() { return ms; }, get count() { return count; }, ready: true };
const buttons = [...SPEEDS.map(v => [`${v} km/h`, () => pace(v), () => !ride.stop && Math.abs(ride.want * 3.6 - v) < 1]), ['Hard stop', halt, () => ride.stop > 0], ['Slow motion', () => (slow = slow === 1 ? 0.15 : 1), () => slow !== 1]].map(([name, act, on]) => { const b = document.createElement('button'); b.textContent = name; b.onclick = () => (act(), b.blur()); bar.append(b); return { b, on }; });
onkeydown = e => { const n = +e.key; if (n >= 1 && n <= 5) pace(SPEEDS[n - 1]); if (e.key === ' ') { e.preventDefault(); halt(); } if (e.key === 's') slow = slow === 1 ? 0.15 : 1; };
let look = null; canvas.onpointerdown = e => { canvas.setPointerCapture(e.pointerId); look = [e.clientX, e.clientY]; }; canvas.onpointermove = e => { if (!look) return; cam.yaw += (e.clientX - look[0]) * 0.006; cam.pitch = clamp(cam.pitch + (e.clientY - look[1]) * 0.005, -0.4, 1.2); look = [e.clientX, e.clientY]; }; canvas.onpointerup = () => (look = null); canvas.onwheel = e => (cam.far = clamp(cam.far * Math.exp(e.deltaY * 0.001), 1.6, 14));
if (!q.has('test')) { let last = performance.now(), left = 0, mean = 8, a = 0, b = 0, n = 0; ride.v = ride.want = 50 / 3.6;
  const loop = t => { const dt = Math.min((t - last) / 1000, 0.05); last = t; left += dt * slow; const k = Math.min(Math.floor(left * HZ), 16); left = Math.min(left - k / HZ, 1 / HZ); frame(k); mean += (dt * 1000 - mean) * 0.03; a += (ms[0] - a) * 0.05; b += (ms[1] - b) * 0.05;
    if (n++ % 12 === 0) { text.innerHTML = `${(ride.v * 3.6).toFixed(0)} km/h, ${(1000 / mean).toFixed(0)} pictures a second. Snow ${a.toFixed(1)} ms, picture ${b.toFixed(1)} ms, ${(count[0] + count[1]).toLocaleString('en')} grains<br>Keys 1 to 5: speed. Space: hard stop and go. S: slow motion. Drag: look round. Wheel: distance`; for (const x of buttons) x.b.className = x.on() ? 'on' : ''; } requestAnimationFrame(loop); }; requestAnimationFrame(loop); }
