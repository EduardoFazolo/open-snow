import * as THREE from 'three/webgpu';
import { balance, spring, gait } from './body.js';
import {
  smoothstep,
  positionGeometry,
  positionWorld,
  normalWorld,
  uv,
  reflectVector,
  vec2,
  vec3,
  atan,
  texture,
  Fn,
  If,
  attribute,
  float,
  step,
  uniform,
  varying,
  mix,
  max,
  normalView,
  positionViewDirection,
} from 'three/tsl';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const X = V(1),
  Y = V(0, 1),
  Z = V(0, 0, 1),
  lerp = THREE.MathUtils.lerp,
  clamp = THREE.MathUtils.clamp;
const turn = (axis, angle) => new THREE.Quaternion().setFromAxisAngle(axis, angle);
const local = (p, q, x, y, z) => V(x, y, z).applyQuaternion(q).add(p);

function geometry(bytes) {
  const g = new THREE.BufferGeometry(),
    [count, gearEnd, bodyEnd] = new Uint32Array(bytes, 0, 3);
  g.userData = { gearEnd, bodyEnd };
  const data = new Float32Array(bytes, 12, count * 12);
  const buffer = new THREE.InterleavedBuffer(data, 12);
  for (const [name, size, offset] of [
    ['position', 3, 0],
    ['normal', 3, 3],
    ['uv', 2, 6],
  ])
    g.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, size, offset));
  const surface = new Float32Array(count * 6);
  // Nominal panel width, length and channel of the repeatable scan.
  const cuts = [
    [0.278 / 0.28522, 0.102 / 0.2789, 3],
    [0.59 / 0.26456, 0.815 / 0.2644, 2],
    null,
    [0.47 / 0.29102, 0.648 / 0.2808, 1],
    [1.18 / 0.29102, 0.633 / 0.2808, 1],
  ];
  const indices = new Uint16Array(count * 4),
    weights = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const j = 12 * i;
    indices[i * 4] = data[j + 9];
    indices[i * 4 + 1] = data[j + 10];
    weights[i * 4] = 1 - data[j + 11];
    weights[i * 4 + 1] = data[j + 11];
    // Loose fabric below the knee. Keep primary indices 3/5 for the
    // first-person mask, and fade the moving insert out at both seams.
    if (indices[i * 4] === 3 || indices[i * 4] === 5) {
      const t = clamp((data[j + 1] - 0.06) / 0.25, 0, 1);
      const w = Math.sin(Math.PI * t) ** 2;
      indices[i * 4 + 2] = indices[i * 4] === 3 ? 26 : 27;
      weights[i * 4] -= w;
      weights[i * 4 + 2] = w;
    }
    const u = data[j + 6] * 4,
      v = data[j + 7] * 4,
      tile = Math.floor(u) + 4 * Math.floor(v);
    const cut = cuts[tile],
      bone = data[j + 9];
    if (
      cut &&
      ((tile === 0 && (bone === 11 || bone === 12 || (bone >= 18 && bone <= 25))) ||
        (tile === 1 && (bone === 3 || bone === 5)) ||
        (tile === 3 && (bone === 7 || bone === 9)) ||
        (tile === 4 && (bone === 16 || bone === 14)))
    ) {
      surface[6 * i] = (((u % 1) - 0.014) / 0.972) * cut[0];
      surface[6 * i + 1] = (((v % 1) - 0.014) / 0.972) * cut[1];
      surface[6 * i + 2] = cut[2];
    }
    surface.fill(data[j + 8], i * 6 + 3, i * 6 + 6);
    // Where snow sticks: the deck, the boots, the shins and a little above the knee. Kept beside the fabric number.
    const part = data[j + 9];
    surface[6 * i + 2] +=
      0.4 * (part === 0 ? 0.55 : part <= 2 ? 1 : part === 3 || part === 5 ? clamp(1.0 - data[j + 1] * 2.9, 0, 1) : 0);
  }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(indices, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
  // Share one slot to leave room for the shadow and velocity pass inputs.
  const cloth = new THREE.InterleavedBuffer(surface, 6);
  g.setAttribute('weave', new THREE.InterleavedBufferAttribute(cloth, 3, 0));
  g.setAttribute('color', new THREE.InterleavedBufferAttribute(cloth, 3, 3));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes, 12 + count * 48), 1));
  return g;
}

// Keep the directional key and specular response. Substitute the snow's
// directional skylight for the generic hemisphere diffuse irradiance.
class ShellMaterial extends THREE.MeshStandardNodeMaterial {
  setupLightingModel(builder) {
    const model = super.setupLightingModel(builder);
    const terrain = globalThis.game?.terrain;
    if (terrain?.skyLight) {
      const diffuse = model.indirectDiffuse.bind(model);
      model.indirectDiffuse = builder => {
        builder.context.irradiance.assign(terrain.skyLight(normalWorld).mul(Math.PI));
        diffuse(builder);
      };
    }
    return model;
  }
}

async function build(figure) {
  const { bones } = figure;
  const loader = new THREE.TextureLoader();
  const [bytes, map, normalMap, finish, mirror, print, weave] = await Promise.all([
    fetch('/rider/shell.bin').then(res => {
      if (!res.ok) throw Error(res.statusText);
      return res.arrayBuffer();
    }),
    ...['dye', 'grain', 'finish', 'mirror', 'print', 'weave'].map(name => loader.loadAsync('/rider/' + name + '.png')),
  ]);
  weave.wrapS = weave.wrapT = THREE.RepeatWrapping;
  print.flipY = false;
  print.colorSpace = map.colorSpace = mirror.colorSpace = THREE.SRGBColorSpace;
  for (const t of [map, normalMap, finish, print, weave]) {
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.anisotropy = 4;
  }
  mirror.wrapS = THREE.RepeatWrapping;
  const mat = new ShellMaterial({
    map,
    normalMap,
    roughnessMap: finish,
    metalnessMap: finish,
    metalness: 1,
    vertexColors: true,
    side: THREE.FrontSide,
  });
  const deck = uv().x.lessThan(0.25).and(uv().y.greaterThan(0.75));
  const printUV = uv().mul(4).sub(vec2(0.014, 3.014)).div(0.972);
  // Cloth, rubber and metal share one sheet. Too coarse a copy of it lets the metal bleed into the jacket as black specks.
  const detail = size => {
    const a = uv().dFdx().mul(size),
      b = uv().dFdy().mul(size);
    return max(a.dot(a), b.dot(b)).max(1e-8).log2().mul(0.5).clamp(0, 2);
  };
  mat.metalnessNode = texture(finish).level(detail(512).min(1)).b;
  mat.roughnessNode = texture(finish).level(detail(512).min(1.5)).g;
  const this_snow = (figure.snowed = uniform(0));
  mat.colorNode = Fn(() => {
    const dye = texture(map).level(detail(1024)).rgb.toVar();
    const cut = attribute('weave', 'vec3');
    const fine = texture(weave, cut.xy).rgb;
    const grain = cut.z.lessThan(1.5).select(fine.r, cut.z.lessThan(2.5).select(fine.g, fine.b));
    dye.mulAssign(
      cut.z.greaterThan(0.5).select(
        grain
          .sub(0.5)
          .mul(cut.z.greaterThan(1.5).and(cut.z.lessThan(2.5)).select(2.25, 1.48))
          .add(1),
        float(1),
      ),
    );
    // Snow clings to boots, shins and the deck, more the deeper and longer you ride.
    const low = attribute('weave', 'vec3').z.fract().div(0.4).clamp(0, 1),
      cloud = globalThis.game?.terrain?.noiseAt,
      clump = cloud
        ? cloud(positionGeometry.mul(23))
            .mul(0.55)
            .add(cloud(positionGeometry.mul(61).add(7)).mul(0.45))
        : float(0.5),
      stuck = smoothstep(0.5, 0.38, clump.add(low.mul(this_snow).mul(-0.22)).add(0.13))
        .mul(smoothstep(0, 0.25, low))
        .mul(this_snow)
        .toVar();
    const dx = printUV.dFdx().toVar(),
      dy = printUV.dFdy().toVar();
    If(deck, () => {
      dye.assign(texture(print, printUV).grad(dx, dy).rgb);
    });
    return mix(dye, vec3(0.8, 0.84, 0.9), stuck.mul(0.85));
  })();
  // TerrainView owns the current radiance lookup. The asset viewer can
  // inject the same function, or use the studio fallback without a game.
  mat.emissiveNode = Fn(() => {
    const reflection = vec3(0).toVar();
    const glass = uv().x.greaterThan(0.75).and(uv().y.greaterThan(0.25)).and(uv().y.lessThan(0.5));
    const steel = uv().x.greaterThan(0.5).and(uv().x.lessThan(0.75)).and(uv().y.greaterThan(0.25)).and(uv().y.lessThan(0.5));
    If(deck.or(steel).or(glass), () => {
      const d = reflectVector;
      const skyAt = figure.skyAt ?? globalThis.game?.terrain?.skyAt;
      const sky = skyAt ? skyAt(d) : mix(vec3(0.86, 0.9, 1), vec3(0.14, 0.35, 0.7), d.y.max(0));
      const fresnel = normalView.dot(positionViewDirection).abs().oneMinus().pow(5);
      reflection.assign(sky.mul(steel.select(float(0.13), fresnel.mul(0.79).add(0.054))));
      If(glass, () => {
        const coord = vec2(
          atan(d.z, d.x)
            .div(2 * Math.PI)
            .add(0.5),
          d.y.mul(0.5).add(0.5),
        );
        const hills = texture(mirror, coord).level(0).rgb;
        const terrain = globalThis.game?.terrain;
        const lit = terrain?.sunlit ? terrain.sunlit(positionWorld.xz) : float(1);
        const tint = mix(vec3(0.09, 0.19, 0.34), vec3(0.54, 0.64, 0.73), lit);
        const ridge = hills.r.mul(vec3(0.26, 0.42, 0.64)).mul(sky.g);
        reflection.assign(mix(ridge, sky, d.y.smoothstep(0.09, 0.32)).mul(tint));
      });
    });
    return reflection;
  })();
  const mesh = new THREE.SkinnedMesh(geometry(bytes), mat);
  mesh.name = 'Open Snow';
  mesh.frustumCulled = false;
  mesh.bind(
    new THREE.Skeleton(
      bones,
      bones.map(() => new THREE.Matrix4()),
    ),
  );
  return mesh;
}

// All bones use a common rest frame. Adjacent segments share a pivot and
// blend across the knee / elbow. Keep the effector at a reachable distance.
function solve(a, b, pole, upper, lower) {
  const axis = b.clone().sub(a);
  const length = clamp(axis.length(), Math.abs(upper - lower) + 0.001, upper + lower - 0.001);
  axis.normalize();
  const along = (upper * upper - lower * lower + length * length) / (2 * length);
  pole.addScaledVector(axis, -pole.dot(axis)).normalize();
  return a
    .clone()
    .addScaledVector(axis, along)
    .addScaledVector(pole, Math.sqrt(Math.max(0, upper * upper - along * along)));
}
function pose(bone, p, q, offset = 0) {
  bone.quaternion.copy(q);
  bone.position.copy(p);
  if (offset) bone.position.addScaledVector(Y.clone().applyQuaternion(q), -offset);
}
function limb(bone, a, b, offset = 0) {
  pose(bone, a, new THREE.Quaternion().setFromUnitVectors(Y, b.clone().sub(a).normalize()), offset);
}

export const boneCount = 28;

function fingers(b, i, tension, time, grip = 0) {
  const hand = b[11 + i],
    s = 2 * i - 1;
  for (let k = 0; k < 4; k++) {
    const curl =
      grip * (0.28 - 0.09 * k) -
      0.14 +
      0.05 * k +
      tension * (0.24 + 0.07 * k) +
      0.055 * Math.sin(time * (2 + k * 0.29) + s * 1.4 + k);
    const q = hand.quaternion.clone().multiply(turn(X, s * curl));
    const pivot = local(hand.position, hand.quaternion, 0, -0.095, -s * 0.003);
    pose(b[18 + i * 4 + k], local(pivot, q, 0, 0.095, s * 0.003), q);
  }
}
function trouser(b, i, wind, time) {
  const shin = b[3 + i * 2],
    cuff = b[26 + i];
  const wave = Math.sin(time * 31 + i * 2) + 0.46 * Math.sin(time * 49 + 3 * i);
  cuff.scale.copy(shin.scale);
  pose(
    cuff,
    local(shin.position, shin.quaternion, 0.003 * wave * wind, 0.002 * wave * wind, wind * (0.005 + 0.003 * wave)),
    shin.quaternion,
  );
}

export class Figure {
  root = new THREE.Group();
  bones = Array.from({ length: boneCount }, () => new THREE.Bone());
  crouch = 0.23;
  edge = 0;
  twist = 0;
  grab = 0;
  impact = 0;
  flying = false;
  constructor() {
    this.root.add(...this.bones);
    this.ready = build(this).then(mesh => {
      this.mesh = mesh;
      this.exterior = mesh.material;
      this.interior = mesh.material.clone();

      this.interior.side = THREE.FrontSide;
      // Looking ahead shows no body at all: in a deep crouch even a lone knee rises into view and looks severed.
      this.ahead = uniform(0);
      this.interior.opacityNode = this.ahead.lessThan(0.5).select(float(1), float(0));
      this.interior.alphaTest = 0.5;
      this.headless(this.first);
      // The override pass needs the complete head even in goggles. Draw
      // contiguous index ranges so omitted parts cost no fragment work.
      mesh.onBeforeRender = (_, scene, camera, geometry) => {
        const { gearEnd, bodyEnd } = geometry.userData;
        const start = this.walking ? gearEnd : 0;
        const end = (this.first || this.walking) && !scene.overrideMaterial ? bodyEnd : geometry.index.count;
        geometry.setDrawRange(start, end - start);
      };
      this.root.add(mesh);
    });
  }
  load() {
    return this.ready;
  }
  headless(on) {
    this.first = on;
    if (this.mesh) this.mesh.material = on || this.walking ? this.interior : this.exterior;
  }
  /** Eye point in world space, from the posed head. */
  eye(out) {
    return out
      .set(0.154, 0.071, 0.076)
      .applyQuaternion(this.bones[15].quaternion)
      .add(this.bones[15].position)
      .applyQuaternion(this.root.quaternion)
      .add(this.root.position);
  }

  updateWalk(w, dt, time) {
    const b = this.bones,
      yaw = Math.PI / 2 - w.yaw,
      facing = turn(Y, yaw);
    if (!this.walking || this.root.position.distanceToSquared(w.pos) > 1) {
      this.walking = true;
      this.channels = undefined;
      this.contact = false;
      if (this.mesh) this.mesh.material = this.interior;
      this.plants = [-1, 1].map(s => {
        const foot = w.feet[s];
        if (foot.heading !== undefined && Math.hypot(foot.x - w.pos.x, foot.z - w.pos.z) < 0.85) return foot;
        const p = local(w.pos, facing, 0, 0, s * 0.105);
        return { x: p.x, y: w.ground.height(p.x, p.z), z: p.z, depth: w.sink, heading: w.yaw + s * 0.09 };
      });
      this.walkSide = w.side;
      this.stepSpeed = 0;
      this.edge = this.grab = this.impact = this.twist = this.tweak = 0;
      this.flying = false;
    }
    this.root.position.copy(w.pos);
    this.root.quaternion.identity();
    const moving = Math.min(w.speed / 1.35, 1.5);
    // Avoid a discontinuity when Walker settles phase at a standstill.
    const active = THREE.MathUtils.smoothstep(w.speed, 0.08, 0.35);
    this.stepSpeed = lerp(this.stepSpeed, moving, 1 - Math.exp(-10 * dt));
    const settle = 1 - active,
      drive = active * Math.min(1.12, this.stepSpeed);
    const cycle = (w.phase + (w.side < 0 ? 1 : 0)) * 0.5;
    const variation = 0.78 * Math.sin(time * 3.13) + 0.52 * Math.sin(time * 1.77 + 0.7);
    const sample = (key, p = cycle) => gait(key, p, variation);
    const rad = Math.PI / 180,
      swing = sample('rotation') * 0.15 * drive;
    const soft = clamp((w.sink - 0.016) / 0.17, 0, 1);
    const strideWave = Math.sin(Math.PI * w.phase);
    const extract = soft * active * strideWave ** 2;
    const eye = w.eye.clone().sub(w.pos);
    // Two smooth rises per stride. Walker filters the camera separately.
    const rhythm = active * Math.min(1, this.stepSpeed * 1.8);
    const rise = -Math.cos(2 * Math.PI * w.phase - 0.32);
    const hips = local(
      V(),
      facing,
      -0.219 + 0.052 * rhythm,
      0.904 - w.sink + rhythm * (0.017 + 0.023 * rise + 0.006 * soft) + 0.004 * settle * Math.sin(time * 2),
      drive * 0.0013 * sample('lateral') + 0.006 * Math.sin(time * 1.65),
    );
    const pelvis = turn(Y, yaw + rad * drive * sample('rotation'))
      .multiply(turn(Z, -rad * drive * sample('tilt')))
      .multiply(turn(X, rad * rhythm * sample('list')));
    const breath = Math.sin(time * 1.81) * 0.012;
    const chest = turn(Y, yaw + rad * 0.74 * drive * sample('shoulder'))
      .multiply(turn(Z, -0.06 - 0.024 * moving - 0.045 * soft - 0.035 * extract + breath))
      .multiply(turn(X, -0.48 * rad * drive * sample('list') + 0.012 * Math.sin(time * 2.1)));
    pose(b[13], hips, pelvis);
    pose(b[14], hips, chest);
    const glance = spring(this, 'glance', -0.035 * swing + 0.045 * Math.sin(time * 1.13), 12, dt);
    pose(b[15], local(eye, facing, -0.115, -0.075, 0), turn(Y, yaw + glance).multiply(turn(Z, -0.06 + breath)));
    pose(
      b[16],
      hips,
      turn(Y, yaw + rad * drive * sample('spine'))
        .multiply(turn(Z, -0.11))
        .multiply(turn(X, 0.35 * rad * drive * sample('list'))),
    );
    pose(b[17], hips, chest);
    for (let i = 0; i < 2; i++) {
      const s = i * 2 - 1,
        f = w.feet[s];
      // Walker.place leaves old print records intact. Adopt one only
      // after the corresponding support transition.
      if (s === w.side && this.walkSide !== w.side) this.plants[i] = f;
      const { x, y, z, depth, heading } = this.plants[i];
      const foot = V(x, y - depth, z).sub(w.pos);
      const normal = V();
      w.ground.normal(foot.x + w.pos.x, foot.z + w.pos.z, normal);
      const shoe = new THREE.Quaternion().setFromUnitVectors(Y, normal).multiply(turn(Y, Math.PI / 2 - heading));
      const phase = cycle + (i ? 0 : 0.5);
      const slope = Math.hypot(normal.x, normal.z);
      if (s !== w.side && active > 0) {
        // The swinging foot starts at its last contact. Predict the same
        // landing Walker will emit, including the lateral stance offset.
        const p = w.phase,
          h = Math.atan2(w.vel.x, -w.vel.z);
        const stride = 0.2 + 0.36 * w.speed;
        const ahead = (1.34 - p) * stride;
        const x = Math.sin(h) * ahead + Math.cos(h) * s * 0.1;
        const z = -Math.cos(h) * ahead + Math.sin(h) * s * 0.1;
        const wx = x + w.pos.x,
          wz = z + w.pos.z;
        const depth = w.depthAt(wx, wz) * (0.88 + 0.24 * Math.abs(Math.sin(wx * 91.7 + wz * 47.3)));
        const target = V(x, w.ground.height(wx, wz) - w.pos.y - depth, z);
        const t = THREE.MathUtils.smoothstep(p, 0.15 + 0.07 * soft, 1);
        w.ground.normal(wx, wz, normal);
        const landing = new THREE.Quaternion().setFromUnitVectors(Y, normal).multiply(turn(Y, Math.PI / 2 - h - s * 0.09));
        foot.lerp(target, t);
        shoe.slerp(landing, t);
        foot.y += 0.017 * Math.sin(Math.PI * t) + 0.074 * extract;
        foot.addScaledVector(Z.clone().applyQuaternion(facing), s * 0.024 * soft * Math.sin(Math.PI * t));
      }
      if (settle && (s !== w.side || Math.cos(heading - w.yaw) < 0.5)) {
        // Replant both feet if a turn in place would cross the legs.
        const rest = local(V(), facing, 0.074 - s * 0.046, 0, s * 0.15);
        // This is a new, unprinted contact. The last print can be 20 cm
        // deep and behind us after turning. Keep the vamp above its rim.
        rest.y = w.ground.height(w.pos.x + rest.x, w.pos.z + rest.z) - w.pos.y - Math.min(w.sink, 0.036);
        foot.lerp(rest, settle);
        w.ground.normal(w.pos.x + rest.x, w.pos.z + rest.z, normal);
        shoe.slerp(new THREE.Quaternion().setFromUnitVectors(Y, normal).multiply(turn(Y, yaw - s * 0.18)), settle);
      }
      // Keep the active heel or toe fixed in the print as the foot rolls.
      const roll = sample('toe', phase);
      const pitch = rad * active * roll * (1 - 0.28 * soft);
      const pivot = pitch < 0 ? 0.14 : -0.137;
      foot.add(local(V(), shoe, pivot, 0, 0));
      shoe.multiply(turn(Z, pitch));
      foot.sub(local(V(), shoe, pivot, 0, 0));
      const hip = local(hips, pelvis, 0, 0, s * 0.116);
      const ankle = local(foot, shoe, -0.052, 0.087, 0);
      const flex = rad * (sample('knee', phase) + soft * (2 + (s === w.side ? 3 : 6) * strideWave ** 2));
      // Blend the free ankle into the clinical arc between the two rockers.
      // Preserve terrain height and the predicted contact at both ends.
      if (s !== w.side) {
        const free = THREE.MathUtils.smoothstep(w.phase, 0.08, 0.4) * (1 - THREE.MathUtils.smoothstep(w.phase, 0.72, 1));
        const thighPitch = rad * (sample('hip', phase) - 8 + soft * 15 * strideWave ** 2);
        const forward = X.clone().applyQuaternion(facing);
        const advance = 0.44 * Math.sin(thighPitch) + 0.42 * Math.sin(thighPitch - flex);
        const correction = free * rhythm * (advance - ankle.clone().sub(hip).dot(forward));
        ankle.addScaledVector(forward, correction);
        foot.addScaledVector(forward, correction);
      }
      pose(b[1 + i], foot, shoe, 0.05);
      // Fit both links equally to the planted boot at the desired bend.
      const distance = hip.distanceTo(ankle);
      const span = Math.sqrt(0.44 ** 2 + 0.42 ** 2 + 2 * 0.44 * 0.42 * Math.cos(flex));
      const reach = lerp(Math.max(1, (distance + 0.001) / 0.86), clamp(distance / span, 0.92, 1.08), rhythm);
      const knee = solve(hip, ankle, V(1, 0, s * (0.1 + 0.08 * soft)).applyQuaternion(facing), 0.44 * reach, 0.42 * reach);
      const shin = b[3 + i * 2],
        thigh = b[4 + i * 2];
      limb(shin, ankle, knee);
      shin.scale.y = thigh.scale.y = reach;
      limb(thigh, knee, hip, 0.42 * reach);
      shin.quaternion.multiply(facing);
      thigh.quaternion.multiply(facing);
      const shoulder = local(hips, chest, 0, 0.448, s * 0.212);
      const drift = Math.sin(time * 1.7 + s) * 0.021;
      const swingAngle = sample('arm', phase);
      const arm = rad * drive * clamp(swingAngle, -24, 14) + settle * (-0.14 + 0.05 * s) + drift;
      const bend = rad * lerp(28, sample('elbow', phase), rhythm);
      const spread = 0.18 + 0.33 * slope + 0.095 * soft + 0.04 * Math.sin(time * 3 + s);
      const upper = facing
        .clone()
        .multiply(turn(X, -s * spread))
        .multiply(turn(Z, arm));
      const elbow = local(shoulder, upper, 0, -0.3, 0);
      const wrist = local(elbow, upper.multiply(turn(Z, bend)), 0, -0.27, 0);
      limb(b[7 + i * 2], wrist, elbow);
      limb(b[8 + i * 2], elbow, shoulder, 0.27);
      b[7 + i * 2].quaternion.multiply(facing);
      b[8 + i * 2].quaternion.multiply(facing);
      const hand = b[7 + i * 2].quaternion
        .clone()
        .multiply(turn(Y, s * (0.24 + 0.15 * swing) + drift * 5))
        .multiply(turn(Z, -0.09 + s * 0.11 * swing + drift * 4));
      pose(b[11 + i], wrist, hand);
      fingers(b, i, 0.24 + 0.14 * s * swing, time);
      trouser(b, i, 0.13 * moving, time);
    }
    this.walkSide = w.side;
  }

  update(r, pos, quat, dt, time) {
    if (this.walking) {
      this.walking = false;
      this.channels = undefined;
      if (this.mesh) this.headless(this.first);
      for (const bone of this.bones) bone.scale.setScalar(1);
    }
    this.root.position.copy(pos);
    this.root.quaternion.copy(quat);
    if (this.snowed) {
      const soft = 1 - (r.ground?.surface(pos.x, pos.z, 0) ?? 1),
        v = r.vel.length(),
        goal = r.grounded ? Math.min(1, 0.35 + 0.65 * soft + 0.3 * r.skid) * Math.min(v / 6, 1) : 0;
      this.snowed.value +=
        (Math.max(goal, 0.25) - this.snowed.value) * (1 - Math.exp(-dt * (goal > this.snowed.value ? 0.5 : 0.03)));
    }
    const b = this.bones,
      air = !r.grounded,
      speed = r.vel.length(),
      wind = Math.min(speed / 23, 1);
    const ease = rate => 1 - Math.exp(-rate * dt),
      smooth = THREE.MathUtils.smoothstep;
    if (this.flying && !air) {
      this.landed = 0;
      this.compression = clamp((r.load - 1) * 1.16, 0.22, 0.84);
    }
    this.landed = air ? 1 : (this.landed ?? 1) + dt;
    const age = this.landed;
    this.impact =
      (this.compression || 0) *
      (smooth(age, 0.025, 0.145) * (1 - smooth(age, 0.215, 0.44)) -
        0.17 * smooth(age, 0.34, 0.49) * (1 - smooth(age, 0.49, 0.72)));
    const ankleFlex = (this.compression || 0) * smooth(age, 0, 0.045) * (1 - smooth(age, 0.045, 0.16));
    const recover = this.impact - 0.42 * ankleFlex;
    if (!air) this.coil = r.charge;
    const pop = air ? (this.coil || 0) * (1 - smooth(r.air, 0.09, 0.31)) : 0;
    this.flying = air;

    const fall = smooth(1.6 - r.crash, 0, 0.43) * smooth(r.crash, 0, 0.69);
    const roll = fall * Math.sin((1.6 - r.crash) * 8);
    // Release the grab before touchdown. Project clearance along the
    // surface normal so a steep descent doesn't look like an early landing.
    const closing = -r.vel.dot(r.normal);
    const clearance = air && r.ground?.height ? (r.pos.y - r.ground.height(r.pos.x, r.pos.z)) * r.normal.y : Infinity;
    const extend = air && closing > 0.2 ? 1 - smooth(clearance / closing, 0.14, 0.48) : 0;
    this.grab = lerp(this.grab, air ? smooth(r.air, 0.1, 0.26) * (1 - extend) : 0, ease(extend > 0.2 ? 30 : 25));
    this.edge = lerp(this.edge, r.edge * Math.min(speed / 9, 1) * (1 - fall), ease(12));
    const { edge, pressure, brake, bank, lead, transfer, correction, vibration } = balance(this, r, quat, dt, time, speed);
    const grab = this.grab,
      abs = Math.abs(edge);
    const heel = Math.max(0, -edge);
    // Follow the build and release of pressure even on a held edge.
    const toe = smooth(edge, 0.08, 0.76) * (1 - brake) * 0.82;
    const loadTime = (this.loadTime = toe > 0.12 ? (this.loadTime ?? 0) + dt : 0);
    const arc = toe * Math.sin(4.6 * loadTime - 0.94);
    const sink = spring(this, 'sink', brake * smooth(speed, 0.28, 2.2), 9, dt);
    const release =
      Math.max(smooth(Math.abs(transfer), 0.42, 1) * (1 - brake), r.input.brake * (1 - brake)) * smooth(speed, 1, 4);
    const loadChange = r.load - spring(this, 'load', r.load, 16, dt);
    const chatter = sink * (0.006 * Math.sin(time * 43) + 0.004 * Math.sin(time * 63) - 0.023 * loadChange);
    const pulse = Math.sin(time * 6.8 + 0.7 * Math.sin(time * 2.3)) + 0.42 * Math.sin(time * 11.6 + 0.5);
    const trim = (0.027 + 0.042 * pressure + 0.021 * brake) * pulse;
    const flex = air
      ? 0.06 + 0.89 * smooth(r.air, 0.065, 0.34) - 0.65 * extend
      : 0.4 +
        0.26 * smooth(speed, 1.5, 9) +
        0.1 * wind +
        0.12 * r.input.tuck +
        0.42 * r.charge +
        0.3 * pressure +
        0.055 * r.skid +
        0.22 * sink -
        0.34 * release +
        trim +
        0.064 * arc +
        0.15 * Math.max(r.load - 1, 0) +
        this.impact;
    this.crouch = lerp(this.crouch, clamp(flex, 0.04, 1), ease(air ? 32 : this.impact > 0.1 ? 26 : release > 0.1 ? 21 : 9));
    const c = this.crouch,
      breath = Math.sin(time * 1.85) * (0.006 - 0.004 * wind);
    this.tweak = lerp(this.tweak ?? 0, air ? smooth(r.air, 0.04, 0.28) * (1 - extend) : 0, ease(air ? 17 : 25));
    const tuck = this.tweak;
    // The highback opens the ankle on heels. Pressure on the tongue
    // increases deck angle on toes without tipping the entire rider.
    const rollTarget = bank * 0.68 + edge * (edge > 0 ? 0.5 - 0.23 * brake : 0.16) + 0.12 * brake * Math.sign(edge);
    const tilt = -clamp(rollTarget, -0.83, 1.02) + vibration * 2.1 + 0.016 * pressure * pulse + fall * (1.12 + 0.21 * roll);
    const boardQ = turn(Z, tilt);
    // The running surface is 12 mm above the bind plane at the contact
    // stations. Seat the loaded rail in the cut and release it on takeoff.
    const powder = (this.soft = lerp(
      this.soft ?? 0,
      (1 - (r.ground?.surface(pos.x, pos.z, 0) ?? 1)) * (1 - Math.min(1, 2.6 * (r.ground?.surface(pos.x, pos.z, 1) ?? 0))),
      ease(6),
    ));
    const seat =
      (0.012 * Math.cos(tilt) + 0.013 + powder * (0.105 + 0.05 * abs - 0.035 * wind)) * (air ? 1 - smooth(r.air, 0, 0.095) : 1);
    const origin = V(0, 0.145 * Math.abs(Math.sin(tilt)) + 0.085 * fall - seat, 0);
    // Tweak the tail across the flight path and draw the nose up.
    boardQ
      .premultiply(turn(X, (air ? 0 : powder * (0.085 + 0.05 * wind)) + 0.23 * tuck + 0.19 * pop * smooth(r.air, 0, 0.09)))
      .premultiply(turn(Y, -0.48 * tuck));
    pose(b[0], origin, boardQ);
    const lean = turn(Z, -bank);
    const rail = clamp(-tilt * 3, -1, 1) * 0.126;
    const pivot = local(origin, boardQ, rail, 0.012, 0);
    const fore =
      -0.025 +
      0.045 * wind +
      0.025 * r.skid +
      0.083 * r.charge +
      0.038 * pop +
      0.012 * pulse * (1 - grab) -
      0.041 * tuck +
      0.033 * transfer +
      0.028 * arc -
      0.031 * sink;
    const opening = 0.15 + 0.1 * wind + 0.035 * r.skid - 0.23 * tuck + 0.42 * (r.slip || 0);
    const pelvis = lean.clone().multiply(turn(Y, opening));
    const targetYaw = opening + clamp(0.31 + lead + 0.043 * pulse + 0.28 * (r.slip || 0), -0.42, 0.42);
    const yaw = spring(this, 'spine', lerp(targetYaw, 0.44 + 0.19 * wind + lead - 0.21 * tuck, grab), 32, dt);
    const twist = clamp(yaw, opening - 0.43, opening + 0.43);
    const hinge = spring(
      this,
      'hinge',
      lerp(0.3 + 0.58 * c - 0.08 * toe + 0.1 * heel + 0.08 * recover, 0.13 + 0.56 * c + 0.17 * tuck + 0.09 * grab, grab),
      23,
      dt,
    );
    // Legs tip with the board, the chest stays taller: that bend at the hip is what holds an edge.
    const chest = turn(Z, -bank * (edge > 0 ? 0.56 : 0.8) + 1.25 * fall)
      .multiply(turn(Y, twist + 0.47 * roll))
      .multiply(turn(Z, -hinge + 0.28 * fall + breath * 2))
      .multiply(turn(X, 0.68 * grab - 0.1 * r.skid + 0.09 * edge + correction));
    // Work in the reaction frame. Choose leg length from knee flexion,
    // allowing for stance width and the displacement from ankle to rail.
    const ankleMid = local(origin, boardQ, -0.05, 0.137, 0);
    const offset = ankleMid.clone().sub(pivot).applyQuaternion(lean.clone().invert());
    const setback = 0.035 + 0.094 * c + 0.012 * toe - 0.016 * heel - 0.025 * brake - 0.024 * ankleFlex + 0.006 * pulse;
    const bend = 0.62 + 1.12 * c - 0.1 * toe + 0.15 * heel * (1 - brake) + 0.14 * ankleFlex;
    const span = 0.44 ** 2 + 0.42 ** 2 + 2 * 0.44 * 0.42 * Math.cos(bend);
    const height = offset.y + Math.sqrt(Math.max(0.19, span - 0.175 ** 2 - (offset.x + setback) ** 2 - fore ** 2));
    const hips = local(pivot, lean, -setback - 0.47 * fall + 0.27 * correction, height + breath + chatter - vibration, fore);
    if (air)
      hips.lerp(
        local(
          origin,
          lean,
          -0.058 - 0.106 * c + correction,
          0.942 - 0.295 * c + breath - 0.115 * tuck - 0.055 * grab,
          lerp(fore, -0.045 + 0.069 * wind - 0.041 * tuck, grab),
        ),
        smooth(r.air, 0, 0.08) * (1 - extend),
      );
    hips.y = lerp(hips.y, 0.179 + 0.035 * Math.abs(roll), fall);
    pose(b[13], hips, pelvis);
    pose(b[14], hips, chest);
    const gust = spring(this, 'gust', wind * (1 + 0.25 * Math.sin(time * 5.7)) + 0.22 * this.impact, 9, dt);
    const flutter = gust * (0.021 * Math.sin(time * 19) + 0.013 * Math.sin(time * 33));
    const drag = spring(this, 'drag', twist, 12, dt) - twist;
    pose(
      b[16],
      local(hips, chest, flutter * 0.21, flutter * 0.2 + 0.012 * c - 0.012 * tuck, 0.01 * gust),
      pelvis
        .clone()
        .slerp(chest, 0.31 - 0.19 * tuck)
        .multiply(turn(Y, flutter + drag * 0.31)),
    );
    pose(
      b[17],
      local(hips, chest, flutter * 0.24, gust * 0.009 + flutter * 0.33, 0.018 * gust),
      chest
        .clone()
        .multiply(turn(Z, flutter))
        .multiply(turn(Y, drag * 0.5)),
    );
    const neck = local(hips, chest, 0.012, 0.521, 0);
    const gaze = spring(
      this,
      'gaze',
      1.46 + lead - 0.14 * transfer + 0.81 * (r.slip || 0) - 0.36 * toe - 0.15 * arc + 0.024 * Math.sin(time * 1.31),
      26,
      dt,
    );
    const head = turn(Z, -0.26 * bank + 1.16 * fall)
      .multiply(turn(Y, gaze))
      .multiply(turn(Z, -0.09 - 0.19 * hinge - 0.09 * grab + 0.03 * Math.sin(time * 1.4)));
    pose(b[15], local(neck, head, 0.026, 0.127, 0.029), head);
    for (let i = 0; i < 2; i++) {
      const s = i * 2 - 1,
        foot = local(origin, boardQ, 0, 0, s * 0.288);
      const shoe = boardQ.clone().multiply(turn(Y, -s * (i ? 0.17 : 0.31)));
      pose(b[1 + i], foot, shoe);
      const ankle = local(foot, shoe, -0.052, 0.137, 0),
        hip = local(
          hips,
          pelvis,
          0,
          s * (-0.009 * wind - 0.012 * r.skid - 0.025 * tuck - 0.061 * pop - 0.015 * recover),
          s * 0.113,
        );
      const reach = Math.max(1, (hip.distanceTo(ankle) + 0.001) / 0.86);
      const knee = solve(
        hip,
        ankle,
        V(
          1,
          0.05,
          s * ((i ? 0.17 : 0.31) - 0.23 * tuck) + 0.04 * transfer + 0.023 * s * Math.sin(time * 3.2 + i),
        ).applyQuaternion(lean),
        0.44 * reach,
        0.42 * reach,
      );
      limb(b[3 + i * 2], ankle, knee);
      limb(b[4 + i * 2], knee, hip, 0.42 * reach);
      b[3 + i * 2].scale.y = b[4 + i * 2].scale.y = reach;

      const shoulder = local(hips, chest, 0, 0.448, s * 0.212);
      trouser(b, i, gust, time);
      const flutterArm = Math.sin(time * 2.7 + s * 1.7) * (0.022 + 0.025 * wind) + 0.032 * Math.sin(time * 7.3 + s * 1.1);
      const side = i ? 'rear' : 'leadArm';
      const reachOut = spring(
        this,
        side + 'Out',
        0.115 +
          0.14 * smooth(speed, 1.5, 8) +
          0.1 * c +
          0.095 * wind +
          0.105 * pressure +
          0.083 * r.skid +
          0.115 * tuck +
          0.04 * pop -
          0.13 * brake -
          0.045 * sink +
          0.06 * s * arc +
          0.12 * this.impact +
          0.11 * Math.max(0, -edge) * i +
          s * 0.067 * transfer +
          flutterArm,
        i ? 12 : 16,
        dt,
      );
      const lift = spring(
        this,
        side + 'Lift',
        0.1 * smooth(speed, 1.5, 8) +
          0.07 * c +
          0.06 * wind +
          0.055 * pressure +
          0.08 * r.skid +
          (0.15 + 0.09 * s) * recover +
          (0.21 - 0.075 * s) * pop +
          0.05 * s * pulse +
          0.1 * toe +
          0.096 * s * arc -
          0.087 * brake +
          s * (0.064 * edge - 0.042 * r.skid + 0.025 * wind) +
          0.24 * tuck +
          flutterArm,
        i ? 14 : 18,
        dt,
      );
      const swing = spring(
        this,
        side + 'Swing',
        0.105 -
          0.083 * s +
          0.035 * brake -
          0.12 * edge +
          0.275 * toe +
          0.124 * s * arc +
          0.12 * i * Math.min(0, edge) +
          0.1 * s * transfer +
          0.11 * s * r.skid -
          0.28 * fall +
          flutterArm +
          (0.12 + 0.083 * s) * pop +
          0.095 * s * recover -
          0.105 * r.charge,
        i ? 11 : 17,
        dt,
      );
      const wrist = local(shoulder, turn(Y, twist), swing, -0.513 + lift, s * reachOut);
      if (i) wrist.lerp(local(origin, boardQ, 0.166, 0.15, 0.074), grab);
      wrist.y = Math.max(0.12, wrist.y);
      wrist
        .sub(shoulder)
        .clampLength(0.12, lerp(0.53 + 0.015 * s * edge - 0.023 * brake - 0.075 * toe, 0.566, grab))
        .add(shoulder);
      const elbow = solve(shoulder, wrist, V(-0.78, -0.68, s * 0.45).applyQuaternion(turn(Y, twist)), 0.3, 0.27);
      limb(b[7 + i * 2], wrist, elbow);
      limb(b[8 + i * 2], elbow, shoulder, 0.27);
      const glove = b[7 + i * 2].quaternion
        .clone()
        .multiply(turn(Z, -0.18 + s * 0.16 * edge))
        .multiply(turn(Y, 0.62 + s * 0.07 + flutterArm * 4));
      if (i) glove.slerp(boardQ.clone().multiply(turn(Y, Math.PI / 2)), grab);
      pose(b[11 + i], wrist, glove);
      fingers(b, i, 0.2 + 0.31 * pressure + 0.22 * r.skid + (i ? 0.62 : 0) * grab, time, i * grab);
    }
  }
}
