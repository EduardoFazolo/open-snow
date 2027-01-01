// A localhost-only WebXR device. The game sees the same XRViews, spaces and projection layer
// as with a headset. The "display" here puts the two submitted layers on the monitor.
import { Euler, Matrix4, Quaternion, Vector3, WebGPUCoordinateSystem, WebGLCoordinateSystem } from 'three/webgpu';

export const width = 1440, height = 1584, rate = 72;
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
  getPreferredColorFormat() { return navigator.gpu.getPreferredCanvasFormat(); }
  createProjectionLayer({ colorFormat, textureUsage = GPUTextureUsage.RENDER_ATTACHMENT }) {
    const { device, screen } = this;
    const colorTexture = device.createTexture({ size: [width, height, 2], format: colorFormat, usage: textureUsage | GPUTextureUsage.COPY_SRC });
    this.session.present = () => {
      const e = device.createCommandEncoder(), texture = screen.getCurrentTexture();
      for (const i of [0, 1]) e.copyTextureToTexture({ texture: colorTexture, origin: [0, 0, i] }, { texture, origin: [i * width, 0] }, [width, height]);
      device.queue.submit([e.finish()]);
      device.queue.submit([]);
    };
    this.session.addEventListener('end', () => { colorTexture.destroy(); screen.unconfigure(); });
    return { textureWidth: width, textureHeight: height, textureArrayLength: 2, colorTexture, fixedFoveation: null };
  }
  getViewSubImage(layer, view) {
    return { colorTexture: layer.colorTexture, viewport: { x: 0, y: 0, width, height },
      getViewDescriptor: () => ({ dimension: '2d', baseArrayLayer: side(view), arrayLayerCount: 1 }) };
  }
}
class Layer {
  constructor(session, gl) {
    display(session, gl.canvas);
    const w = (this.framebufferWidth = 2 * width);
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
  getViewport(view) { return { x: side(view) * width, y: 0, width, height }; }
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
    if (!this.manual && !this.pending) this.pending = requestAnimationFrame(this.tick);
    return this.next;
  }
  cancelAnimationFrame(id) { this.callbacks.delete(id); }
  tick = t => {
    this.pending = null;
    if (this.ended || !this.callbacks.size) return;
    if (t < this.due - 0.5) { this.pending = requestAnimationFrame(this.tick); return; }
    this.due = Math.max(t, (this.due ?? t) + 1000 / rate);
    this.draw(t);
  };
  // In checks the driver calls this once per real animation frame, with a controlled clock.
  draw(t) {
    const { depthNear: n, depthFar: f } = this.renderState, head = this.head;
    const views = [-1, 1].map(sign => ({
      eye: sign === 1 ? 'right' : 'left',
      transform: { position: new Vector3(sign * 0.032, 0, 0).applyQuaternion(head.orientation).add(head.position), orientation: head.orientation },
      projectionMatrix: new Float32Array(new Matrix4().makePerspective((-1 + 0.1 * sign) * n, (1 + 0.1 * sign) * n, 1.12 * n, -1.08 * n, n, f, this.system).elements),
    }));
    const frame = { session: this, getViewerPose: () => ({ transform: head, views }), getPose: space => space };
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
