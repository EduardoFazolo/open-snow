import { DepthTexture, HalfFloatType, Matrix4, NearestFilter, PerspectiveCamera, RedFormat, FloatType, RenderTarget, LinearSRGBColorSpace, NoToneMapping, Vector3, Vector4 } from 'three/webgpu';
import { LEVELS, SHARP, worn } from '../graphics.js';
import { cameraProjectionMatrixInverse, dot, float, length, screenUV, select, smoothstep, vec4 } from 'three/tsl';
import { rehearse } from '../warm.js';
import { enclose, place, project } from './lenses.js';
import { Waiting } from './wait.js';
import { Once } from './once.js';
import { Light } from './light.js';

// Only at the rim, let more of the ground use the colour it already knows. The
// angle is from the optical axis, not the centre of a lopsided picture. A fresh
// point, a moving shadow or an edge uncovered this instant still paints at once.
// In a headset by itself nothing rests round his feet either: a shadow that moves kept all awake there, and it is no longer painted (src/vr/light.js).
function rim(rider, rough, spot) {
  const ray = cameraProjectionMatrixInverse.mul(vec4(screenUV.x.mul(2).sub(1), float(1).sub(screenUV.y.mul(2)), 1, 1)).toVar();
  const tan2 = dot(ray.xy, ray.xy).div(ray.z.pow2());
  const need = rough.div(smoothstep(0.48, 1.15, tan2).mul(3).add(1)).toVar();
  return rider ? select(length(spot.xz.sub(rider)).lessThan(2.5), float(1), need) : need;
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

/** Is the landscape painted once for both eyes (src/vr/once.js)? In a headset by itself, and on a computer that was asked for the lowest level (?level=least). On localhost ?twice=1 and ?twice=0 choose, to compare. */
const asked = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(globalThis.location?.hostname) ? new URLSearchParams(location.search).get('twice') : null;

const AHEAD = new Vector3(), NOWHERE = { at: new Vector3(), yaw: 0 };

export class Eyes {
  constructor(game, hooks, screen) {
    this.game = game;
    this.hooks = hooks;
    this.screen = screen;
    const { cam, terrain, view, aa, clouds } = game;
    this.eyes = [false, true].map(secondEye => Object.assign(new PerspectiveCamera(71, 1, cam.near, cam.far), { secondEye, previous: new Matrix4() }));
    this.saved = cam.clone();
    this.scale = game.size.scene;
    if (aa.rests && (asked ? asked === '0' : worn || LEVELS.least)) this.once = this.half = new Once(game, hooks);
    if (this.once && LEVELS.least) this.light = new Light(game, hooks);
    this.chooses();
    // Begin cloud sampling at the same instant in both eyes, even when the
    // desktop was already looking at this sky on a different clock.
    Object.assign(clouds, { walks: 0, owed: 1, last: null, fresh: true, stood: null });
    clouds.gone.fill(0);
    if (terrain.rest) {
      this.rest = terrain.rest;
      this.rest.visible = false;
      terrain.resting(aa, rim.bind(null, LEVELS.least && terrain.rider));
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
  /** The lowest level has a cheaper way from the landscape to the two eyes. */
  chooses() {
    const was = this.once;
    if (this.light) this.once = this.game.graphics.level === 'least' ? this.light : this.half;
    if (was !== this.once) this.forget();
  }
  /** What was painted before is no longer worth looking at. */
  forget() { if (this.light) this.light.age = Infinity; }
  /** What goes on in the next picture (`sim` in src/main.js). One that paints a landscape for several has enough to do: the world moves in the one after it. Its light goes with the landscape, for there `newSnow.step` makes the camera's own of it. */
  get steps() {
    const { once } = this;
    if (!once?.holds || this.game.play.ride) return undefined;
    const lit = once.due();
    return { lit, world: !lit && once.age === 0 };
  }
  resize(width, height) {
    const { renderer, size, aa, graphics } = this.game, { whole, newSnow } = this.hooks;
    if (renderer.domElement.width === width && renderer.domElement.height === height && this.width === width && this.height === height) return;
    this.width = width; this.height = height;
    this.forget();
    renderer.setDrawingBufferSize(width, height, 1);
    size.share = size.grow = aa.grow = Math.min(1, Math.sqrt(SHARP[graphics.get('sharp')].most / (width * height)));
    whole.value = +(size.share === 1);
    newSnow.share = Math.min(size.share, 0.75) * size.flying;
    this.game.sharp(size.scene);
  }
  /** The view of each lens as the headset gives it. */
  look(pose, seat) {
    for (const v of pose.views) {
      const eye = this.eyes[+(v.eye === 'right')];
      project(eye, v.projectionMatrix);
      place(eye, seat, v.transform);
      if (!(eye.image = this.screen.view(v))) return [0, 0];
    }
    const { width, height } = this.eyes[+(pose.views[0].eye === 'right')].image.viewport;
    return [width, height];
  }
  /** The picture before the mountain is there. share: how far it has come. */
  wait(pose, share, line) {
    if (!pose.views.length) return;
    const first = !this.waiting, w = (this.waiting ??= new Waiting(this.game.renderer)), [width, height] = this.look(pose, NOWHERE);
    if (!width || !height) return;
    this.resize(width, height);
    if (first) {
      const { x, z } = AHEAD.set(0, 0, -1).applyQuaternion(this.eyes[0].quaternion), far = Math.hypot(x, z);
      if (far > 0.1) w.ahead.value.set(x / far, z / far);
    }
    w.share.value = share;
    if (line && line !== w.line) w.say((w.line = line));
    for (const v of pose.views) {
      const eye = this.eyes[+(v.eye === 'right')];
      this.screen.draw(eye.image, () => w.paint(eye));
      eye.image = null;
    }
    this.game.renderer.backend.device.queue.submit([]);
  }
  /** Goes once through a whole picture, and where it would draw it only asks for the programs: two eyes need some of their own, and a small chip takes seconds for one.
      Answers when they are there. Until then `wait`. */
  prepare(pose, seat, now) {
    const { renderer, terrain, resort, aa, cam, clouds, sky } = this.game, jobs = [], well = terrain.wellAt.value.clone();
    renderer.render = (scene, camera) => { jobs.push(rehearse(renderer, scene, camera)); };
    try {
      this.draw(pose, seat, now, true);
      if (this.once) this.draw(pose, seat, now, true, true); // the lifts
    } finally {
      delete renderer.render;
    }
    return Promise.all(jobs).then(() => {
      // What the rehearsal believes it has drawn is drawn now (as in src/warm.js), and nobody remembers a picture that never was.
      terrain.wellAt.value.copy(well);
      const forget = () => {
        aa.setSize?.(1, 1);
        aa._was = null;
        Object.assign(clouds, { owed: 1, last: null, fresh: true, stood: null });
      };
      this.forget();
      forget();
      if (this.other) this.other.swap(), forget(), this.other.swap();
      resort.castShadows(renderer, sky.key, cam.position, true);
    });
  }
  /** dry: only asked, not painted. Answers whether the headset gave a surface. */
  draw(pose, seat, now, dry = false, twice = !!this.game.play.ride) {
    const { game, screen, hooks, saved, eyes } = this, { terrain, cam, view, clouds, renderer } = game, { first, second, newSnow } = hooks;
    if (!pose.views.length) return;
    const views = pose.views;
    const [width, height] = this.look(pose, seat);
    for (const eye of eyes) eye.pictureTime = now;
    if (!width || !height) return false;
    this.resize(width, height);
    this.chooses();
    saved.copy(cam, false);
    place(cam, seat, pose.transform);
    const looking = views.length === 2 ? eyes : [eyes[+(views[0].eye === 'right')]];
    enclose(cam, looking);
    if (twice) this.forget();
    // On a lift its posts and its roof stand an arm's length away, and what only one eye sees beside them is as wide as a hand: there each eye gets its own.
    const once = !twice && this.once, fresh = !once?.holds || dry || once.due(looking);
    let both;
    if (once && fresh) {
      both = once.enclose(looking, width, height);
      both.pictureTime = now;
      if (once.holds) enclose(cam, [both]);
    }
    try {
      if (fresh) {
        first(height);
        terrain.camera(cam); // rings, distant squares, walls and street lamps chosen once
        terrain.mark(view.scene);
      } else {
        newSnow.glide();
        hooks.shade.cast();
        if (terrain.paint.level.some(s => s.left)) terrain.paint.follow(renderer, terrain.focus.value.x, terrain.focus.value.y); // after a jump the ground is not to come four times later
      }
      // The same handfuls fly in front of both eyes. Each measures the same allowance,
      // and the busier eye decides how much may be drawn in the next picture.
      const cloudy = clouds.dirty, { powder } = newSnow, allowance = powder.each;
      let next = 1;
      const at = eye => {
        use(eye, game, newSnow);
        terrain.lens(eye, height * view.getResolutionScale());
        const vp = terrain.viewProj.value;
        vp.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse);
        terrain.prevViewProj.value.copy(eye.previous);
        eye.previous.copy(vp);
        newSnow.look.follow(eye.position, newSnow.near.mid, newSnow.mid?.mid, newSnow.wide.mid, newSnow.vast.mid);
        const { corner } = newSnow.powder.now, shade = newSnow.look.shadeAt.value;
        shade.x = corner.x - eye.position.x; shade.y = corner.z - eye.position.z;
      };
      if (both) {
        at(both);
        once.landscape(paint => second(both, paint));
      }
      for (const eye of looking) {
        if (once) {
          at(eye);
          powder.each = allowance;
          once.look(eye, eye === looking[0], dry);
          screen.draw(eye.image, () => once.show(), () => this.words(eye, dry), dry);
          next = Math.min(next, powder.each);
          eye.image = null;
          continue;
        }
        if ((this.right = eye.secondEye)) {
          this.other ??= memories(game, newSnow);
          this.other.swap();
          clouds.dirty = cloudy;
          clouds.gone[0] += clouds.uMoved.value.x; clouds.gone[1] += clouds.uMoved.value.z;
          clouds.select();
        }
        try {
          at(eye);
          powder.each = allowance;
          screen.draw(eye.image, () => second(eye), () => this.words(eye, dry), dry);
          next = Math.min(next, powder.each);
        } finally {
          if (this.right) this.other.swap();
          this.right = false;
          eye.image = null;
        }
      }
      powder.each = next;
      renderer.backend.device.queue.submit([]);
      return true;
    } finally {
      cam.copy(saved, false);
      use(cam, game, newSnow);
    }
  }
  /** What he reads lies over the finished picture. */
  words(eye, dry) {
    const { renderer, vr } = this.game, sheets = vr?.over?.children ?? [], shown = sheets.map(s => s.visible);
    if (dry) for (const s of sheets) s.visible = true;
    else if (!shown.includes(true)) return;
    const { toneMapping, outputColorSpace, autoClear } = renderer;
    Object.assign(renderer, { toneMapping: NoToneMapping, outputColorSpace: LinearSRGBColorSpace, autoClear: false });
    try { renderer.render(vr.over, eye); }
    finally {
      Object.assign(renderer, { toneMapping, outputColorSpace, autoClear });
      sheets.forEach((s, i) => (s.visible = shown[i]));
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
    for (const o of [this.half, this.light]) o?.dispose();
    this.waiting?.dispose();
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
