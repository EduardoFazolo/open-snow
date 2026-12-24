import { stairWells } from './resort/stairs.js';
import * as THREE from 'three/webgpu';
import {
  Fn,
  sampler,
  attribute,
  positionWorld,
  positionGeometry,
  normalGeometry,
  cameraPosition,
  normalize,
  vec2,
  vec3,
  vec4,
  float,
  max,
  length,
  mix,
  smoothstep,
  instancedBufferAttribute,
  instancedDynamicBufferAttribute,
  sin,
  cos,
  dot,
  reflect,
  cross,
  texture,
  atan,
  varying,
  mrt,
  step,
  abs,
} from 'three/tsl';
import { driftNormal, trail } from './resort/roof.js';
import { summit } from './resort/summit.js';
import { panorama } from './resort/panorama.js';
import { streetFurniture } from './resort/street.js';
import { rig } from './resort/rope.js';
import { Forest } from './resort/forest.js';
import { loadingAreas, hardware, streetLights, chair, cabinGeo } from './resort/lifts.js';
import { finishes } from './resort/finishes.js';
import { facade } from './resort/facade.js';
import { block, join, details, buildingIndex } from './resort/details.js';

const basic = (t, color, pos) => {
  const m = new THREE.MeshBasicNodeMaterial({ fog: false });
  m.colorNode = color;
  if (pos) m.positionNode = pos;
  m.userData.cast = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide });
  m.userData.cast.colorNode = vec4(t.castDepth(positionWorld), 0, 0, 1);
  if (pos) m.userData.cast.positionNode = pos;
  m.mrtNode = mrt({ velocity: t.velocity(positionWorld) });
  return m;
};

export class Resort {
  group = new THREE.Group();
  time = 0;
  constructor(terrain, ground, raw) {
    this.ground = ground;
    this.data = raw.resort;
    this.trees = raw.trees;
    this.cells = raw.cells;
    this.boxes = raw.boxes;
    this.t = terrain;
    this.batches = [];
    this.maps = finishes();
    this.#buildings(raw.bv, raw.bi);
    this.#lifts();
    this.#poles();
    this.#boxGrid();
    summit(this, basic);
    this.at = new THREE.Vector2(1e9, 0);
    this.forest = new Forest(this);
    streetFurniture(this, basic).catch(e => console.warn('Street details unavailable', e));
    streetLights(this, basic, raw.lamps).catch(e => console.warn('Street lamps unavailable', e));
  }
  #buildings(v, i) {
    const cores = stairWells(v, i);
    const walls = details(this, v, basic, cores);
    let info;
    [v, i, info] = cores.finish(walls);
    const g = new THREE.BufferGeometry(),
      b = new THREE.InterleavedBuffer(v, 10),
      at = (n, o) => new THREE.InterleavedBufferAttribute(b, n, o);
    g.setAttribute('wall', new THREE.BufferAttribute(info, 4));
    g.setAttribute('position', at(3, 0));
    g.setAttribute('normal', at(3, 3));
    g.setAttribute('uv', at(2, 6));
    g.setAttribute('kind', at(2, 8));
    buildingIndex(this, g, v, i);
    const t = this.t,
      probe = (this.probe = panorama(this.ground)),
      color = Fn(() => {
        const uv = attribute('uv', 'vec2'),
          k = attribute('kind', 'vec2'),
          px = max(length(uv.dFdx()), length(uv.dFdy())),
          n0 = normalize(varying(normalGeometry)),
          eye = normalize(positionWorld.sub(cameraPosition)),
          wall = attribute('wall', 'vec4'),
          ray = vec2(eye.x.mul(n0.z).sub(eye.z.mul(n0.x)), eye.y).div(max(0.26, abs(dot(eye, n0)))),
          surface = facade({
            siding: this.maps.siding,
            plasterMap: this.maps.render,
            cement: this.maps.cement,
            masonry: this.maps.masonry,
            ss: sampler(this.maps.siding),
            dx: uv.dFdx(),
            dy: uv.dFdy(),
            uv,
            kind: k.x,
            seed: k.y,
            px,
            ray,
            bay: wall.x,
            shop: wall.y,
            height: wall.z,
            layoutCode: wall.w,
          }).toVar(),
          c = surface.element(0),
          relief = surface.element(1),
          wallNormal = normalize(n0.add(vec3(n0.z.mul(relief.x), relief.y, n0.x.negate().mul(relief.x)))),
          mark = trail({ uv, span: wall.x.mul(step(0.5, k.x)).mul(step(k.x, 1.5)) }),
          dent = vec3(mark.x.mul(wall.y).add(mark.y.mul(wall.z)), 0, mark.x.mul(wall.z).sub(mark.y.mul(wall.y))),
          snowN = driftNormal(t, positionWorld, n0.sub(dent)),
          n = mix(wallNormal, snowN, step(0.5, k.x).mul(step(k.x, 1.5)).mul(step(0.4, n0.y))),
          V = normalize(positionWorld.sub(cameraPosition)),
          paneId = uv.x.div(wall.x.max(1)).mul(2).floor().mul(17.31).add(uv.y.div(2.75).floor().mul(79.47)).add(k.y.mul(213)),
          tilt = vec3(n.z.mul(sin(paneId)), cos(paneId.mul(7.1)), n.x.negate().mul(sin(paneId))).mul(0.012),
          r = reflect(V, normalize(n0.add(tilt)));
        const room = max(0, c.a.negate()),
          glow = room.fract().mul(2.42);
        const temp = mix(vec3(1, 0.347, 0.082), vec3(0.84, 0.85, 0.87), room.floor().mod(16).sub(1).max(0).div(14));
        const sky = t.skyAt(normalize(vec3(r.x, max(0.015, r.y), r.z)));
        const sample = texture(
          probe,
          vec2(
            atan(r.x, r.z.negate())
              .div(2 * Math.PI)
              .add(0.5),
            r.y.div(max(length(r.xz), 0.01)).add(0.42),
          ),
        ).level(0);
        const slope = sample.rgb.mul(2).sub(1);
        const diffuse = t.ambient
          .mul(0.88)
          .add(t.sunColor.mul(max(0, dot(slope, t.sunDir))).mul(0.55))
          .mul(sample.a);
        const groundLight = t.ambient.add(t.sunColor.mul(t.sunDir.y.max(0)).mul(0.46));
        const mountains = mix(groundLight.mul(vec3(0.83, 0.89, 0.98)), diffuse, smoothstep(-0.15, 0.08, r.y));
        const environment = mix(sky, mountains, smoothstep(0.02, 0.18, sample.a));
        const glass = c.a.max(0).add(step(16.5, room)).min(1);
        const fresnel = float(1)
          .sub(abs(dot(V, n)))
          .pow(4)
          .mul(0.47)
          .add(0.115);
        const reflection = environment
          .mul(glass)
          .mul(fresnel)
          .mul(sin(paneId.mul(13.7)).mul(0.27).add(0.84))
          .mul(vec3(0.89, 0.95, 1.0));
        return t.shade(
          c.rgb.mul(mark.z.oneMinus()),
          n,
          positionWorld,
          reflection.add(temp.mul(glow).mul(t.lamps.add(step(0.6, glow).mul(0.012)))),
        );
      })();
    const m = basic(t, color);
    m.side = THREE.DoubleSide;
    const o = new THREE.Mesh(g, m);
    o.frustumCulled = false;
    this.group.add(o);
  }
  #lifts() {
    const rope = [],
      ropeD = [],
      idx = [],
      masts = [],
      ends = [],
      cars = { chair: [], cabin: [] };
    this.lines = [];
    for (const l of this.data.lifts) {
      const lineRig = rig(l, this.ground);
      l.ride = lineRig.ride;
      if (!lineRig.paths) continue;
      const { paths, turns, heavy } = lineRig;
      l.gauge = lineRig.gauge;
      masts.push(...lineRig.masts);
      ends.push(...lineRig.ends);
      // Face each strip towards the camera even on nearly end-on spans.
      for (const points of [paths[0].p, ...turns, paths[1].p]) {
        for (let i = 0; i < points.length; i++) {
          const p = points[i],
            b = rope.length / 3;
          const dir = points[Math.min(i + 1, points.length - 1)]
            .clone()
            .sub(points[Math.max(i - 1, 0)])
            .normalize();
          rope.push(p.x, p.y, p.z, p.x, p.y, p.z);
          ropeD.push(dir.x, dir.y, dir.z, -dir.x, -dir.y, -dir.z);
          if (i) idx.push(b - 2, b, b - 1, b - 1, b, b + 1);
        }
      }
      const cabin = ['gondola', 'cable_car', 'mixed_lift'].includes(l.kind),
        gap = l.kind === 'cable_car' ? 1e9 : cabin ? 70 : heavy ? 26 : 14;
      if (!heavy) continue;
      const line = {
        paths,
        speed: cabin ? 5.5 : 4.2,
        list: cabin ? 'cabin' : 'chair',
        n: Math.max(1, Math.floor(paths[0].len / gap)),
      };
      for (let i = 0; i < line.n * 2; i++) cars[line.list].push(0);
      this.lines.push(line);
    }
    const t = this.t,
      g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(rope, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(ropeD, 3));
    g.setIndex(idx);
    const steel = c => t.shade(c, normalize(varying(normalGeometry)), positionWorld, vec3(0));
    const rm = basic(
      t,
      t.shade(
        mix(vec3(0.175), vec3(0.42, 0.45, 0.5), smoothstep(90, 1100, length(positionWorld.sub(cameraPosition)))),
        vec3(0, 1, 0),
        positionWorld,
        vec3(0),
      ),
      positionGeometry.add(
        normalize(cross(normalGeometry, positionGeometry.sub(cameraPosition))).mul(
          max(
            length(positionGeometry.sub(cameraPosition))
              .mul(0.00036)
              .mul(
                // End-on spans need extra coverage at the reduced scene resolution.
                smoothstep(0.5, 0.87, abs(dot(normalGeometry, normalize(positionGeometry.sub(cameraPosition)))))
                  .mul(0.52)
                  .add(1),
              ),
            0.024,
          ),
        ),
      ),
    );
    rm.side = THREE.DoubleSide;
    const r = new THREE.Mesh(g, rm);
    r.frustumCulled = false;
    r.userData.noCast = true;
    this.group.add(r);
    const pole = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(0.34, 0.55, 1, 12).translate(0, 0.5, 0),
        basic(t, steel(vec3(0.34, 0.36, 0.37))),
        masts.length,
      ),
      arm = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.42, 0.5), basic(t, steel(vec3(0.28, 0.3, 0.31))), masts.length),
      o = new THREE.Object3D();
    masts.forEach((m, i) => {
      const k = m.heavy ? 1 : 0.69;
      o.position.set(m.p[0], m.p[1] - 1.5, m.p[2]);
      o.rotation.set(0, 0, 0);
      o.scale.set(k, m.h + 1.62, k);
      o.updateMatrix();
      pole.setMatrixAt(i, o.matrix);
      o.position.y = m.p[1] + m.h + (m.heavy ? 0.25 : 0);
      o.rotation.y = Math.atan2(-m.s.z, m.s.x);
      o.scale.set(m.gauge * 2 + 0.9, k, k);
      o.updateMatrix();
      arm.setMatrixAt(i, o.matrix);
    });
    pole.frustumCulled = arm.frustumCulled = false;
    this.group.add(pole, arm);
    this.masts = masts;
    hardware(this, basic, ends);
    loadingAreas(this, basic, ends);
    // Carriers: one yaw and position each, moved along the rope every frame.
    this.cars = {};
    const distantChair = join([
      block(0.08, 2.6, 0.08, 0, -1.3, 0, [0.24, 0.25, 0.25]),
      block(2.4, 0.63, 0.34, 0, -2.75, 0, [0.066, 0.074, 0.08]),
    ]);
    const distantCabin = join([
      block(0.12, 1.62, 0.12, 0, -0.81, 0, [0.24, 0.25, 0.25]),
      block(2, 2.06, 2.25, 0, -2.61, 0, [0.082, 0.093, 0.109]),
    ]);
    for (const [k, geo, close] of [
      ['chair', chair(), true],
      ['cabin', cabinGeo(), true],
      ['chair', distantChair, false],
      ['cabin', distantCabin, false],
    ]) {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(cars[k].length * 4), 4),
        p = instancedDynamicBufferAttribute(a),
        c = cos(p.w),
        s = sin(p.w),
        rot = v => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s))),
        n = normalize(varying(rot(normalGeometry)));
      const glass = step(-3.1, varying(positionGeometry.y)).mul(step(varying(positionGeometry.y), -2.05)),
        color = t.shade(
          attribute('finish', 'vec3'),
          n,
          positionWorld,
          k === 'chair'
            ? vec3(0)
            : t
                .skyAt(normalize(vec3(n.x, 0.25, n.z)))
                .mul(glass)
                .mul(0.18),
        );
      const mesh = new THREE.InstancedMesh(geo, basic(t, color, rot(positionGeometry).add(p.xyz)), cars[k].length);
      mesh.frustumCulled = false;
      mesh.material.mrtNode = null;
      this.group.add(mesh);
      this.cars[k + (close ? 'Near' : 'Far')] = { mesh, a };
    }
  }
  #poles() {
    const col = {
        novice: [0.05, 0.32, 0.1],
        easy: [0.03, 0.14, 0.5],
        intermediate: [0.55, 0.035, 0.025],
        advanced: [0.012, 0.012, 0.014],
        expert: [0.012, 0.012, 0.014],
      },
      a = [],
      c = [];
    for (const p of this.data.pistes) {
      if (p.kind !== 'downhill' || !col[p.level] || p.area) continue;
      let left = 25;
      for (let i = 1; i < p.pts.length; i++) {
        const [q, r] = [p.pts[i - 1], p.pts[i]],
          dx = r[0] - q[0],
          dz = r[1] - q[1],
          L = Math.hypot(dx, dz);
        while (left < L) {
          for (const s of [-1, 1]) {
            const x = q[0] + (dx * left) / L - (dz / L) * s * 15,
              z = q[1] + (dz * left) / L + (dx / L) * s * 15;
            if (this.ground.surface(x, z, 0) < 0.75) {
              a.push(x, this.ground.height(x, z), z, 1);
              c.push(...col[p.level], s);
            }
          }
          left += 55;
        }
        left -= L;
      }
    }
    const P = instancedBufferAttribute(new THREE.InstancedBufferAttribute(new Float32Array(a), 4)),
      K = varying(instancedBufferAttribute(new THREE.InstancedBufferAttribute(new Float32Array(c), 4))),
      t = this.t,
      y = varying(positionGeometry.y),
      g = new THREE.CylinderGeometry(0.028, 0.028, 2.1, 8).translate(0, 0.85, 0),
      wide = max(length(P.xyz.sub(cameraPosition)).mul(0.0009).div(0.028), 1).min(3);
    const m = basic(
        t,
        t.shade(
          mix(K.xyz, vec3(0.75, 0.16, 0.02), step(1.5, y).mul(step(0, K.w))),
          normalize(varying(normalGeometry)),
          positionWorld,
          vec3(0),
        ),
        vec3(positionGeometry.x.mul(wide), positionGeometry.y, positionGeometry.z.mul(wide)).add(P.xyz),
      ),
      o = new THREE.InstancedMesh(g, m, a.length / 4);
    o.frustumCulled = false;
    this.group.add(o);
  }
  along(path, s, out) {
    let a = 0,
      b = path.d.length - 1;
    s = Math.min(Math.max(s, 0), path.len);
    while (b - a > 1) {
      const m = (a + b) >> 1;
      path.d[m] <= s ? (a = m) : (b = m);
    }
    const t = (s - path.d[a]) / Math.max(path.d[b] - path.d[a], 1e-6);
    out.lerpVectors(path.p[a], path.p[b], t);
    return Math.atan2(-(path.p[b].x - path.p[a].x), -(path.p[b].z - path.p[a].z));
  }
  cellAt(x, z) {
    const g = this.ground,
      i = Math.floor((x - g.west) / 200),
      j = Math.floor((z - g.north) / 200);
    return i < 0 || j < 0 || i >= 90 || j >= 80 ? null : [this.cells[j * 90 + i], this.cells[j * 90 + i + 1]];
  }
  #grow(p) {
    if (Math.hypot(p.x - this.at.x, p.z - this.at.y) < 12) return;
    this.at.set(p.x, p.z);
    for (const update of this.batches) update(p);
  }
  #boxGrid() {
    this.bg = new Map();
    const b = this.boxes;
    for (let i = 0; i < b.length; i += 6) {
      const r = Math.hypot(b[i + 3], b[i + 4]) + 16;
      for (let x = Math.floor((b[i] - r) / 40); x <= (b[i] + r) / 40; x++)
        for (let z = Math.floor((b[i + 1] - r) / 40); z <= (b[i + 1] + r) / 40; z++) {
          const k = x * 4096 + z;
          this.bg.has(k) ? this.bg.get(k).push(i) : this.bg.set(k, [i]);
        }
    }
  }
  /** Push the rider out of trunks and walls. Returns the speed taken off, 0 if nothing was touched. */
  collide(r) {
    const p = r.pos,
      v = r.vel,
      T = this.trees;
    let hit = 0;
    this.pressed = null; // what he leans against right now
    const bounce = (nx, nz, depth, material = 'wall', tree = -1) => {
      p.x += nx * depth;
      p.z += nz * depth;
      const into = -(v.x * nx + v.z * nz);
      this.pressed = { x: nx, z: nz };
      if (into > 0) {
        v.x += nx * into * 1.15;
        v.z += nz * into * 1.15;
        if (into > hit) {
          hit = into;
          this.touched = { x: nx, z: nz, material, tree }; // what the last blow was, for the camera, the sound and the body
        }
      }
    };
    for (let j = -1; j <= 1; j += 2)
      for (let i = -1; i <= 1; i += 2) {
        const c = this.cellAt(p.x + i, p.z + j);
        if (
          !c ||
          (i > -1 && c[0] === this.cellAt(p.x - 1, p.z + j)?.[0]) ||
          (j > -1 && c[0] === this.cellAt(p.x + i, p.z - 1)?.[0])
        )
          continue;
        for (let k = c[0]; k < c[1]; k++) {
          const o = k * 4,
            dx = p.x - T[o],
            dz = p.z - T[o + 2],
            R = 0.25 + T[o + 3] * 0.011,
            d2 = dx * dx + dz * dz;
          if (d2 < R * R && p.y < T[o + 1] + T[o + 3] * 0.8) {
            const d = Math.sqrt(d2) || 1e-3;
            bounce(dx / d, dz / d, R - d, 'wood', k);
          }
        }
      }
    for (const i of this.bg.get(Math.floor(p.x / 40) * 4096 + Math.floor(p.z / 40)) ?? []) {
      const b = this.boxes,
        c = Math.cos(b[i + 2]),
        s = Math.sin(b[i + 2]),
        dx = p.x - b[i],
        dz = p.z - b[i + 1],
        u = dx * c + dz * s,
        w = dz * c - dx * s,
        eu = b[i + 3] + 0.35 - Math.abs(u),
        ew = b[i + 4] + 0.35 - Math.abs(w);
      if (eu > 0 && ew > 0 && p.y < b[i + 5] - 0.5)
        eu < ew ? bounce(c * Math.sign(u), s * Math.sign(u), eu) : bounce(-s * Math.sign(w), c * Math.sign(w), ew);
    }
    return hit;
  }
  /** Redraw the sun's view of trees, roofs and pylons when the camera has moved far enough. The picture always lies on the
      same grid of the ground, so a redraw gives the very same shadows and nobody can see it happen. */
  castShadows(renderer, sun, cam, force) {
    const t = this.t,
      turned = !this.sunWas || this.sunWas.distanceToSquared(sun) > 1e-9;
    if (force || !this.sat || this.sat.distanceTo(cam) > 22) {
      this.sat = cam.clone();
      this.#sunView(renderer, sun, cam, 190, t.castTex, t.castMat, t.castAt);
      this.sunWas = (this.sunWas ?? new THREE.Vector3()).copy(sun);
    }
    if (force || !this.sat2 || this.sat2.distanceTo(cam) > 90) {
      this.sat2 = cam.clone();
      this.#sunView(renderer, sun, cam, 960, t.castFar, t.farMat, t.farAt);
    }
  }
  #sunView(renderer, sun, cam, half, target, matrix, origin) {
    const c = (this.sc ??= new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 5000)),
      size = (half * 2) / target.width,
      at = new THREE.Vector3();
    Object.assign(c, { left: -half, right: half, top: half, bottom: -half });
    c.updateProjectionMatrix();
    c.position.copy(sun);
    c.lookAt(0, 0, 0);
    c.updateMatrixWorld();
    const x = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 0),
      y = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 1),
      z = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 2);
    at.addScaledVector(x, Math.round(cam.dot(x) / size) * size)
      .addScaledVector(y, Math.round(cam.dot(y) / size) * size)
      .addScaledVector(z, cam.dot(z));
    c.position.copy(at).addScaledVector(z, 2500);
    c.updateMatrixWorld();
    origin.value.copy(at);
    matrix.value
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 1, 0, 0, 0, 0, 1)
      .multiply(c.projectionMatrix)
      .multiply(c.matrixWorldInverse);
    this.t.castFrom.value.copy(at);
    this.forest.shade(renderer, at, half * 1.5);
    const s = (this.ss ??= Object.assign(new THREE.Scene(), { background: new THREE.Color(-1e5, 0, 0) })),
      parent = this.group.parent,
      kids = this.group.children,
      was = kids.map(o => o.material),
      seen = kids.map(o => o.visible);
    kids.forEach(o => {
      if (o.userData.noCast) o.visible = false;
      else o.material = o.material.userData.cast;
    });
    this.forest.caster.visible = true;
    s.add(this.group);
    renderer.setRenderTarget(target);
    renderer.render(s, c);
    renderer.setRenderTarget(null);
    parent.add(this.group);
    kids.forEach((o, i) => {
      o.material = was[i];
      o.visible = seen[i];
    });
    this.forest.caster.visible = false;
  }
  update(dt, cam) {
    this.time += dt;
    this.#grow(cam);
    const q = (this.q ??= new THREE.Vector3());
    for (const key in this.cars) this.cars[key].mesh.count = 0;
    for (const l of this.lines) {
      const near = this.cars[l.list + 'Near'],
        far = this.cars[l.list + 'Far'];
      for (let i = 0; i < l.n; i++) {
        const s = ((i / l.n) * l.paths[0].len + this.time * l.speed) % l.paths[0].len;
        for (let k = 0; k < 2; k++) {
          const y = this.along(l.paths[k], k ? l.paths[1].len - s : s, q);
          const d = q.distanceToSquared(cam);
          if (d > 3200 ** 2) continue;
          const bucket = d < 260 ** 2 ? near : far,
            a = bucket.a.array,
            o = bucket.mesh.count++ * 4;
          a[o] = q.x;
          a[o + 1] = q.y;
          a[o + 2] = q.z;
          a[o + 3] = y + k * Math.PI;
        }
      }
    }
    for (const key in this.cars) this.cars[key].a.needsUpdate = true;
  }
}
