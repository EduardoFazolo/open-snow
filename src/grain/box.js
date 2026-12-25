import { GrainSnow } from './sim.js';
// A box of snow to try with the mouse. Left: push. Right or Shift: grab and lift. Wheel: size of the hand. Drag beside the snow: look round. R: fresh snow.
const q = new URLSearchParams(location.search),
  chip = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }),
  timed = chip.features.has('timestamp-query'),
  device = await chip.requestDevice({ requiredFeatures: timed ? ['timestamp-query'] : [], requiredLimits: { maxStorageBufferBindingSize: 1 << 27 } }),
  canvas = document.getElementById('c'),
  ctx = canvas.getContext('webgpu'),
  format = navigator.gpu.getPreferredCanvasFormat();
device.addEventListener('uncapturederror', e => console.error(e.error.message));
ctx.configure({ device, format, alphaMode: 'opaque' });
const snow = new GrainSnow(device, { format }),
  deep = +(q.get('deep') ?? 9),
  fresh = () => snow.fill((x, z) => 3 + deep + 1.3 * Math.sin(x * 0.11) * Math.cos(z * 0.09) + 0.5 * Math.sin(z * 0.27 + x * 0.1));
fresh();
let yaw = 0.7, pitch = 0.55, far = 62, aim = 9;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  norm = a => { const l = Math.hypot(...a); return a.map(v => v / l); };
const eyes = () => {
  const mid = [32, aim, 32], back = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)], eye = mid.map((v, i) => v + back[i] * far),
    right = norm(cross([0, 1, 0], back)), up = cross(back, right), f = 1 / Math.tan(0.42), a = canvas.width / canvas.height;
  return { eye, right, up, back, f, a };
};
const sun = norm([-0.75, 0.42, 0.35]);
const hand = { r: 5, on: false, hold: false, at: [32, 14, 32], was: null, high: 14 };
const ray = (e, y) => { const c = eyes(), x = ((e.clientX / innerWidth) * 2 - 1) * (c.a / c.f), v = (1 - (e.clientY / innerHeight) * 2) / c.f, d = [0, 1, 2].map(i => c.right[i] * x + c.up[i] * v - c.back[i]), t = (y - c.eye[1]) / d[1]; return c.eye.map((o, i) => o + d[i] * t); };
let look = null, sharp = +(q.get("sharp") ?? 1.5);
canvas.oncontextmenu = e => e.preventDefault();
canvas.onpointerdown = e => { canvas.setPointerCapture(e.pointerId); const p = ray(e, 3 + deep); if (p[0] < 1 || p[0] > 63 || p[2] < 1 || p[2] > 63) { look = [e.clientX, e.clientY]; return; }
  hand.hold = e.button === 2 || e.shiftKey; hand.on = true; hand.shut = 1; hand.y0 = e.clientY; hand.high = 3 + deep + (hand.hold ? -1 : 1.5); hand.at = ray(e, hand.high); hand.want = [...hand.at]; };
canvas.onpointermove = e => { if (look) { yaw -= (e.clientX - look[0]) * 0.006; pitch = Math.min(1.4, Math.max(0.12, pitch + (e.clientY - look[1]) * 0.005)); look = [e.clientX, e.clientY]; return; }
  if (!hand.on) return; if (hand.hold) { hand.want[0] += e.movementX * 0.06 * Math.cos(yaw); hand.want[2] -= e.movementX * 0.06 * Math.sin(yaw); hand.want[1] -= e.movementY * 0.06; } else hand.want = ray(e, hand.high); };
canvas.onpointerup = () => { hand.on = false; look = null; };
canvas.onwheel = e => (hand.r = Math.min(9, Math.max(2, hand.r - Math.sign(e.deltaY) * 0.4)));
onkeydown = e => e.key === 'r' && fresh();
const stamps = timed && device.createQuerySet({ type: 'timestamp', count: 6 }), sums = timed && device.createBuffer({ size: 48, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
let awake = 0, ms = [0, 0, 0], busy = false, script = null, clock = 0;
const HZ = snow.hz;
export function step(dt) { 
  clock += dt;
  if (script) script(clock, snow.hands, dt);
  else { const h = snow.hands[0]; if (hand.on) { const go = hand.want.map((v, i) => Math.max(-0.3, Math.min(0.3, (v - hand.at[i]) * 0.12))); hand.at = hand.at.map((v, i) => v + go[i]); Object.assign(h, { at: [...hand.at], go, r: hand.r, kind: hand.hold ? 2 + 0.6 * (hand.shut = Math.max(0, hand.shut - dt * 3)) : 1 }); } else h.kind = 0; }
}
let depth;
export function frame(steps = HZ / 60, shown = true) {
  const w = Math.round(innerWidth * Math.min(devicePixelRatio, sharp)), h = Math.round(innerHeight * Math.min(devicePixelRatio, sharp));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; depth?.destroy(); depth = null; }
  depth ??= device.createTexture({ size: [w, h], format: 'depth32float', usage: GPUTextureUsage.RENDER_ATTACHMENT });
  const t = timed && !busy && steps > 0 && shown, mark = i => (t ? { querySet: stamps, beginningOfPassWriteIndex: i, endOfPassWriteIndex: i + 1 } : undefined), e = device.createCommandEncoder();
  snow.run(e, steps, () => step(1 / HZ), mark(0));
  if (shown) {
    snow.shape(e, mark(2));
    const c = eyes(), v = new Float32Array(28); v.set([...c.right, c.a / c.f, ...c.up, 1 / c.f, ...c.back, h / 2, ...sun, 0, ...c.eye, 0, ...snow.size, 3 + deep, ...(H => (H ? [...H.at, H.r * 0.94] : [0, 0, 0, 0]))(snow.hands.find(h => h.kind === 1))]);
    const p = e.beginRenderPass({ colorAttachments: [{ view: ctx.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store' }], depthStencilAttachment: { view: depth.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' }, ...(t ? { timestampWrites: mark(4) } : {}) });
    snow.draw(p, v); p.end();
  }
  let back; if (t) { back = device.createBuffer({ size: 64, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }); e.resolveQuerySet(stamps, 0, 6, sums, 0); e.copyBufferToBuffer(sums, 0, back, 0, 48); e.copyBufferToBuffer(snow.L, 12, back, 48, 4); busy = true; }
  device.queue.submit([e.finish()]);
  back?.mapAsync(GPUMapMode.READ).then(() => { const r = back.getMappedRange(), a = new BigInt64Array(r, 0, 6); ms = [0, 2, 4].map(i => Number(a[i + 1] - a[i]) / 1e6); awake = new Uint32Array(r, 48, 1)[0]; back.destroy(); busy = false; });
}
window.box = { snow, device, fresh, frame, step, hand, get ms() { return ms; }, get awake() { return awake; }, set script(f) { script = f; clock = 0; }, view(y, p, f, a = 9) { yaw = y; pitch = p; far = f; aim = a; }, ready: true };
if (!q.has('test')) { let last = performance.now(), left = 0, since = 0, slow = 0, still = 0, was = '', mean = 8, a = 0, b = 0; const text = document.getElementById('t');
  const loop = t => { const dt = Math.min((t - last) / 1000, 0.05); last = t; left += dt; const n = Math.min(Math.floor(left * HZ), 16); left = Math.min(left - n / HZ, 1 / HZ); const now = [yaw, pitch, far, aim, innerWidth, innerHeight, sharp, snow.fills].join(); still = awake || hand.on || now !== was ? 0 : still + 1; was = now; if (still < 40) frame(n); mean += (dt * 1000 - mean) * 0.03; if (!q.has('sharp') && (since += 1) > 45) { if (mean > 12 && sharp > 1 && (slow += 1) > 1) { sharp = Math.max(1, sharp - 0.25); slow = 0; } since = mean > 12 ? 0 : 30; } a += (ms[0] - a) * 0.03; b += (ms[1] + ms[2] - b) * 0.03;
    text.innerHTML = `${snow.count.toLocaleString('en')} grains, ${awake.toLocaleString('en')} awake, ${(1000 / mean).toFixed(0)} pictures a second. Snow physics ${a.toFixed(2)} ms a picture, drawing ${b.toFixed(2)} ms<br>Left mouse: push. Right mouse or Shift: grab and lift. Wheel: size of the hand. Drag beside the snow: look round. R: fresh snow`; requestAnimationFrame(loop); }; requestAnimationFrame(loop); }
