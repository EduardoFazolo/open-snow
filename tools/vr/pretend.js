// A localhost-only WebXR device. The game sees the same XRViews, spaces and projection layer
// as with a headset. The "display" here puts the two submitted layers on the monitor.
// As strict as a real one: while he wears it the window's own clock stands still (the checks
// ask `window.beat`, the one of the monitor), and every picture has a new surface that is gone afterwards.
import { Euler, Matrix4, Quaternion, Vector3, WebGPUCoordinateSystem, WebGLCoordinateSystem } from 'three/webgpu';

const dots = (n, share) => Math.round(n * share);
/** ?glass=2576x2696: as many dots an eye as SteamVR asks for with a Quest 2. */
export const [width, height] = /[?&]glass=(\d+)x(\d+)/.exec(globalThis.location?.search ?? '')?.slice(1).map(Number) ?? [1440, 1584], rate = 72;
const glass = [width, height];
const clock = fn => beat(fn);
let beat = null;
// `window.beat`: the clock of the monitor. The window gets no frames while the headset is worn. What asked for one gets it afterwards.
function hold(session) {
  const own = [window.requestAnimationFrame, window.cancelAnimationFrame], waiting = new Map();
  let id = 1e9;
  window.requestAnimationFrame = fn => (waiting.set(++id, fn), id);
  window.cancelAnimationFrame = n => waiting.delete(n) || own[1].call(window, n);
  session.addEventListener('end', () => {
    [window.requestAnimationFrame, window.cancelAnimationFrame] = own;
    for (const fn of waiting.values()) requestAnimationFrame(fn);
  });
}
// A real one answers with points that can only be read, not with three.js's own.
const Point = globalThis.DOMPointReadOnly ?? class { constructor(x, y, z, w = 1) { Object.assign(this, { x, y, z, w }); } };
const still = ({ position: p, orientation: q }) => ({ position: new Point(p.x, p.y, p.z), orientation: new Point(q.x, q.y, q.z, q.w) });
const side = view => +(view.eye === 'right');
const pose = (position, orientation) => ({ transform: { position, orientation } });
const controller = (handedness, x) => {
  const hand = pose(new Vector3(x, 1.13, -0.36), new Quaternion());
  return {
    handedness, targetRayMode: 'tracked-pointer', profiles: ['oculus-touch-v3'],
    gripSpace: hand, targetRaySpace: pose(hand.transform.position, new Quaternion().setFromEuler(new Euler(-0.26, 0, 0))),
    gamepad: { mapping: 'xr-standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 6 }, () => ({ value: 0, pressed: false })), hapticActuators: [{ pulse: async () => true }] },
  };
};
function display(session, canvas) {
  canvas.id = 'vr-display';
  canvas.width = 2 * width;
  canvas.height = height;
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;object-fit:contain;background:black;z-index:1000;cursor:move';
  session.canvas = canvas;
  document.body.append(canvas);
}
class Binding {
  constructor(session, device) {
    this.session = session;
    this.device = device;
    display(session, document.createElement('canvas'));
    this.screen = session.canvas.getContext('webgpu');
    this.screen.configure({ device, format: this.getPreferredColorFormat(), usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
  }
  getPreferredColorFormat() { return 'rgba8unorm'; } // not the one of a Mac's window
  createProjectionLayer({ colorFormat, textureUsage = GPUTextureUsage.RENDER_ATTACHMENT, scaleFactor = 1 }) {
    const { device, screen } = this, w = dots(width, scaleFactor), h = dots(height, scaleFactor);
    Object.assign(this.session.canvas, { width: 2 * w, height: h });
    const layer = { textureWidth: w, textureHeight: h, textureArrayLength: 2, fixedFoveation: null,
      next: () => device.createTexture({ label: 'headset', size: [w, h, 2], format: colorFormat, usage: textureUsage | GPUTextureUsage.COPY_SRC }) };
    this.session.present = () => {
      const { now } = layer;
      if (!now) return;
      const e = device.createCommandEncoder(), texture = screen.getCurrentTexture();
      for (const i of [0, 1]) e.copyTextureToTexture({ texture: now, origin: [0, 0, i] }, { texture, origin: [i * w, 0] }, [w, h]);
      device.queue.submit([e.finish()]);
      device.queue.submit([]);
      now.destroy();
      layer.now = null;
    };
    this.session.addEventListener('end', () => { layer.now?.destroy(); screen.unconfigure(); });
    return layer;
  }
  getViewSubImage(layer, view) {
    const { textureWidth: width, textureHeight: height } = layer;
    return { colorTexture: (layer.now ??= layer.next()), viewport: { x: 0, y: 0, width, height },
      getViewDescriptor: () => ({ dimension: '2d', baseArrayLayer: side(view), arrayLayerCount: 1 }) };
  }
}
class Layer {
  constructor(session, gl, { framebufferScaleFactor = 1 } = {}) {
    display(session, gl.canvas);
    const width = (this.width = dots(glass[0], framebufferScaleFactor)), height = dots(glass[1], framebufferScaleFactor), w = (this.framebufferWidth = gl.canvas.width = 2 * width);
    gl.canvas.height = height;
    this.framebufferHeight = height;
    // A real layer owns a framebuffer, independent of the window's drawing buffer.
    const image = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, image);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, w, height);
    this.framebuffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, image);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    session.present = () => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.framebuffer);
      gl.blitFramebuffer(0, 0, w, height, 0, 0, w, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      if (gl.getError()) throw Error('WebGL headset copy failed');
    };
    session.addEventListener('end', () => { gl.deleteFramebuffer(this.framebuffer); gl.deleteRenderbuffer(image); });
  }
  getViewport(view) { const { width, framebufferHeight: height } = this; return { x: side(view) * width, y: 0, width, height }; }
}
class Session extends EventTarget {
  frameRate = rate;
  supportedFrameRates = [rate];
  visibilityState = 'visible';
  inputSources = [controller('left', -0.29), controller('right', 0.29)];
  head = { position: new Vector3(0, 1.62, 0), orientation: new Quaternion() };
  renderState = { depthNear: 0.1, depthFar: 1000 };
  callbacks = new Map();
  next = 0;
  constructor(gpu, manual) {
    super();
    this.manual = manual;
    this.enabledFeatures = gpu ? ['local-floor', 'webgpu'] : ['local-floor'];
    this.system = gpu ? WebGPUCoordinateSystem : WebGLCoordinateSystem;
    this.space = new EventTarget();
    hold(this);
    const angles = new Euler(0, 0, 0, 'YXZ'), stop = new AbortController(), options = { signal: stop.signal };
    const right = this.inputSources[1], aim = right.targetRaySpace.transform, ahead = new Vector3(0, 0, -1), toward = new Vector3();
    window.addEventListener('mousemove', e => {
      angles.y -= e.movementX * 0.003;
      angles.x = Math.max(-1.5, Math.min(1.5, angles.x - e.movementY * 0.003));
      this.head.orientation.setFromEuler(angles);
      // In the desktop preview the controller points where the player looks.
      toward.copy(ahead).applyQuaternion(this.head.orientation).multiplyScalar(1.4).add(this.head.position);
      aim.orientation.setFromUnitVectors(ahead, toward.sub(aim.position).normalize());
    }, options);
    if (!manual) {
      window.addEventListener('contextmenu', e => {
        if (e.target !== this.canvas) return;
        e.preventDefault();
        right.gamepad.buttons[5].value = 1;
      }, options);
      window.addEventListener('click', e => {
        if (e.target === this.canvas) right.gamepad.buttons[0].value = 1;
      }, options);
    }
    window.addEventListener('keydown', e => { if (e.code === 'Escape') { e.stopImmediatePropagation(); this.end(); } }, { ...options, capture: true });
    this.addEventListener('end', () => stop.abort());
  }
  async requestReferenceSpace() { return this.space; }
  updateRenderState(options) { Object.assign(this.renderState, options); }
  requestAnimationFrame(fn) {
    this.callbacks.set(++this.next, fn);
    if (!this.manual && !this.pending) this.pending = clock(this.tick);
    return this.next;
  }
  cancelAnimationFrame(id) { this.callbacks.delete(id); }
  tick = t => {
    this.pending = null;
    if (this.ended || !this.callbacks.size) return;
    if (t < this.due - 0.5) { this.pending = clock(this.tick); return; }
    this.due = Math.max(t, (this.due ?? t) + 1000 / rate);
    this.draw(t);
  };
  /** In checks: lets the waiting picture stand until the mountain is ready for both eyes. */
  async ready(vr) {
    while (!vr.ready && !this.ended) {
      await new Promise(clock);
      this.draw(performance.now() - 1e7);
    }
  }
  // In checks the driver calls this once per real animation frame, with a controlled clock.
  draw(t) {
    const { depthNear: n, depthFar: f } = this.renderState, head = this.head;
    const views = [-1, 1].map(sign => ({
      eye: sign === 1 ? 'right' : 'left',
      transform: { position: new Vector3(sign * 0.032, 0, 0).applyQuaternion(head.orientation).add(head.position), orientation: head.orientation },
      projectionMatrix: new Float32Array(new Matrix4().makePerspective((-1 + 0.1 * sign) * n, (1 + 0.1 * sign) * n, 1.12 * n, -1.08 * n, n, f, this.system).elements),
    }));
    const frame = { session: this, getViewerPose: () => ({ transform: still(head), views: views.map(v => ({ ...v, transform: still(v.transform) })) }), getPose: space => ({ transform: still(space.transform) }) };
    const callbacks = [...this.callbacks.values()];
    this.callbacks.clear();
    for (const fn of callbacks) fn(t, frame);
    if (!this.manual) {
      const { buttons } = this.inputSources[1].gamepad;
      buttons[0].value = buttons[5].value = 0;
    }
    if (!this.ended) this.present?.();
  }
  async end() {
    if (this.ended) return;
    this.ended = true;
    cancelAnimationFrame(this.pending);
    this.callbacks.clear();
    this.canvas?.remove();
    this.dispatchEvent(new Event('end'));
  }
}

export function pretend({ gpu = true, manual = false } = {}) {
  if (!/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) throw Error('The pretended headset is local only');
  beat = window.beat = window.requestAnimationFrame?.bind(window);
  const xr = Object.assign(new EventTarget(), {
    isSessionSupported: async mode => mode === 'immersive-vr',
    async requestSession(mode, options = {}) {
      if (mode !== 'immersive-vr' || (this.session && !this.session.ended)) throw Error('No headset free');
      return (this.session = new Session(gpu && [...(options.optionalFeatures ?? []), ...(options.requiredFeatures ?? [])].includes('webgpu'), manual));
    },
  });
  Object.defineProperty(navigator, 'xr', { configurable: true, value: xr });
  Object.defineProperty(window, 'XRGPUBinding', { configurable: true, value: gpu ? Binding : undefined });
  Object.defineProperty(window, 'XRWebGLLayer', { configurable: true, value: Layer });
  return xr;
}
