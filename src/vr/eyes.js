import { DepthTexture, HalfFloatType, Matrix4, NearestFilter, PerspectiveCamera, RedFormat, FloatType, RenderTarget, Vector4 } from 'three/webgpu';
import { SHARP } from '../graphics.js';
import { cameraProjectionMatrixInverse, dot, float, screenUV, smoothstep, vec4 } from 'three/tsl';
import { enclose, place, project } from './lenses.js';

// Only at the rim, let more of the ground use the colour it already knows. The
// angle is from the optical axis, not the centre of a lopsided picture. A fresh
// point, a moving shadow or an edge uncovered this instant still paints at once.
function rim(rough) {
  const ray = cameraProjectionMatrixInverse.mul(vec4(screenUV.x.mul(2).sub(1), float(1).sub(screenUV.y.mul(2)), 1, 1)).toVar();
  const tan2 = dot(ray.xy, ray.xy).div(ray.z.pow2());
  return rough.div(smoothstep(0.48, 1.15, tan2).mul(3).add(1)).toVar();
}

// The screen becomes the left eye. Exchange only what lasts into the next picture.
// Keep the same nodes (including those read by the resting ground), all the programs
// and every temporary surface. The two drawings go to the GPU in order (onesend.js).
function memories({ aa, clouds }, snow) {
  const changes = [], free = [];
  const pair = (o, initial) => {
    for (let [k, other] of Object.entries(initial)) changes.push(() => {
      const left = o[k]; o[k] = other; other = left;
    });
  };
  if (aa.rests) {
    const colour = () => {
      const target = new RenderTarget(1, 1, { depthBuffer: false, type: HalfFloatType });
      target.texture.isStorageTexture = true;
      free.push(() => target.dispose());
      return target;
    };
    const depth = new RenderTarget(1, 1, { depthBuffer: false, depthTexture: new DepthTexture(), count: 0 });
    free.push(() => { depth.depthTexture.dispose(); depth.dispose(); });
    const past = colour(), next = colour();
    pair(aa, { _historyRenderTarget: past, _resolveRenderTarget: next, _jitterIndex: (aa._jitterIndex + 127) % 128, _was: null, _awake: 3, _lit: null });
    pair(aa._historyTextureNode, { value: past.texture });
    pair(aa._textureNode, { value: next.texture });
    const r = aa._reprojection;
    pair(r, { _previousDepthRenderTarget: depth });
    pair(r.previousDepthNode, { value: depth.depthTexture });
    for (const node of [r.previousCameraViewMatrix, r.previousCameraWorldMatrix, r.previousCameraProjectionMatrix, r.previousCameraProjectionMatrixInverse]) pair(node, { value: new Matrix4() });
    pair(aa._squares, { shade: null, lensWas: null });
  }
  for (const layer of snow.layers) {
    if (layer.eye) pair(layer.eye, { was: null });
    if (layer.air) pair(layer.air, { last: null });
  }
  const glare = snow.glare, open = snow.device.createTexture({ size: [1, 1], format: 'r32float', usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING });
  pair(glare, { open, shown: false, last: null });
  pair(glare.opening, { value: Object.assign(glare.own(open, NearestFilter), { type: FloatType, format: RedFormat }) });
  free.push(() => open.destroy());
  pair(clouds, { before: new Matrix4(), key: null, size: null, pics: null, views: null, stood: null, fresh: true, kept: 0, walks: 0, owed: 1, last: null, gone: [0, 0] });
  pair(clouds.uTiles, { value: new Vector4(1, 1, 1, 1) });
  for (const s of clouds.sheets) for (const node of [s.far, s.picture, s.tile]) pair(node, { value: node.value });
  const swap = () => { for (const change of changes) change(); };
  return { swap, dispose() {
    swap();
    aa._squares?.shade?.destroy();
    for (const t of clouds.pics ?? []) t.destroy();
    swap();
    for (const release of free) release();
  } };
}

function use(camera, { view, terrain, clouds, aa }, snow) {
  view.camera = terrain.shape.camera = clouds.cam = snow.cam = camera;
  if (!aa.rests) return;
  const r = aa._reprojection;
  aa.camera = r.camera = camera;
  r.cameraWorldMatrix.value = camera.matrixWorld;
  r.cameraViewMatrix.value = camera.matrixWorldInverse;
  r.cameraProjectionMatrixInverse.value = camera.projectionMatrixInverse;
}

export class Eyes {
  constructor(game, hooks, screen) {
    this.game = game;
    this.hooks = hooks;
    this.screen = screen;
    const { cam, terrain, view, aa, clouds } = game;
    this.eyes = [false, true].map(secondEye => Object.assign(new PerspectiveCamera(71, 1, cam.near, cam.far), { secondEye, previous: new Matrix4() }));
    this.saved = cam.clone();
    this.scale = game.size.scene;
    // Begin cloud sampling at the same instant in both eyes, even when the
    // desktop was already looking at this sky on a different clock.
    Object.assign(clouds, { walks: 0, owed: 1, last: null, fresh: true, stood: null });
    clouds.gone.fill(0);
    if (terrain.rest) {
      this.rest = terrain.rest;
      this.rest.visible = false;
      terrain.resting(aa, rim);
    }
    // three.js visits a frame pass once per reference. Both eyes are the SAME animation
    // frame (bones and moving objects must only advance once), but need these passes twice.
    this.passes = [view, terrain.shape, ...(aa.rests ? [aa] : [])];
    for (const pass of this.passes) {
      const right = {};
      pass.onReference(() => this.right ? right : pass);
    }
    aa.setSize?.(1, 1);
    aa._was = null;
  }
  resize(width, height) {
    const { renderer, size, aa, graphics } = this.game, { whole, newSnow } = this.hooks;
    if (renderer.domElement.width === width && renderer.domElement.height === height && this.width === width && this.height === height) return;
    this.width = width; this.height = height;
    renderer.setDrawingBufferSize(width, height, 1);
    size.share = size.grow = aa.grow = Math.min(1, Math.sqrt(SHARP[graphics.get('sharp')].most / (width * height)));
    whole.value = +(size.share === 1);
    newSnow.share = Math.min(size.share, 0.75) * size.flying;
    this.game.sharp(size.scene);
  }
  draw(pose, seat, now) {
    const { game, screen, hooks, saved, eyes } = this, { terrain, cam, view, clouds, renderer } = game, { first, second, newSnow } = hooks;
    if (!pose.views.length) return;
    const views = pose.views;
    for (const v of views) {
      const eye = eyes[+(v.eye === 'right')];
      project(eye, v.projectionMatrix);
      place(eye, seat, v.transform);
      eye.pictureTime = now;
      eye.image = screen.view(v);
    }
    const { width, height } = eyes[+(views[0].eye === 'right')].image.viewport;
    if (!width || !height) return;
    this.resize(width, height);
    saved.copy(cam, false);
    place(cam, seat, pose.transform);
    const looking = views.length === 2 ? eyes : [eyes[+(views[0].eye === 'right')]];
    enclose(cam, looking);
    try {
      first(height);
      terrain.camera(cam); // rings, distant squares, walls and street lamps chosen once
      terrain.mark(view.scene);
      // The same handfuls fly in front of both eyes. Each measures the same allowance,
      // and the busier eye decides how much may be drawn in the next picture.
      const cloudy = clouds.dirty, { powder } = newSnow, allowance = powder.each;
      let next = 1;
      for (const eye of looking) {
        if ((this.right = eye.secondEye)) {
          this.other ??= memories(game, newSnow);
          this.other.swap();
          clouds.dirty = cloudy;
          clouds.gone[0] += clouds.uMoved.value.x; clouds.gone[1] += clouds.uMoved.value.z;
          clouds.select();
        }
        try {
          use(eye, game, newSnow);
          terrain.lens(eye, height * view.getResolutionScale());
          const vp = terrain.viewProj.value;
          vp.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse);
          terrain.prevViewProj.value.copy(eye.previous);
          eye.previous.copy(vp);
          newSnow.look.follow(eye.position, newSnow.near.mid, newSnow.mid?.mid, newSnow.wide.mid, newSnow.vast.mid);
          const { corner } = newSnow.powder.now, shade = newSnow.look.shadeAt.value;
          shade.x = corner.x - eye.position.x; shade.y = corner.z - eye.position.z;
          powder.each = allowance;
          screen.draw(eye.image, () => second(eye));
          next = Math.min(next, powder.each);
        } finally {
          if (this.right) this.other.swap();
          this.right = false;
          eye.image = null;
        }
      }
      powder.each = next;
      renderer.backend.device.queue.submit([]);
    } finally {
      cam.copy(saved, false);
      use(cam, game, newSnow);
    }
  }
  dispose() {
    const { game, screen } = this, { aa, terrain } = game;
    if (this.rest) {
      terrain.rest.removeFromParent();
      terrain.rest.material.dispose();
      terrain.rest = this.rest;
      this.rest.visible = true;
    }
    for (const pass of this.passes) delete pass.updateReference;
    this.other?.dispose();
    if (aa._squares) {
      aa._squares.kept = [];
      if (aa._squares.plain) aa._squares.plain.kept = [];
    }
    aa.setSize?.(1, 1);
    aa._was = null;
    screen.dispose();
    game.size.scene = this.scale;
    game.resize();
  }
}
