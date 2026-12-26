// An old run as a soft ribbon of light on the snow. Its points lie in one map (two numbers of four each: place and strength, side and length), every piece between two of
// them is the same four corners. On the snow it takes its height from the ground, in the air from the run: there it is dashed. Never thinner than two pixels.
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, float, instanceIndex, int, ivec2, length, max, min, mix, mrt, sign, smoothstep, step, texture, uniform, varying, vec3, vec4 } from 'three/tsl';
const WIDE = 512, // texels in a row of the map
  ROOM = 20480, // points, all lines together
  STEP = 1.6, // metres between two points
  HALF = 0.2; // metres, half the width
export class Line {
  points = 0;
  me = uniform(new THREE.Vector3(0, -1e5, 0)); // round him the snow stays clean
  bold = uniform(1); // 1 while riding, more from the mountain above
  constructor(t) {
    this.data = new Float32Array(ROOM * 8);
    this.map = Object.assign(new THREE.DataTexture(this.data, WIDE, (ROOM * 2) / WIDE, THREE.RGBAFormat, THREE.FloatType), { needsUpdate: true, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.instanceCount = 1;
    const read = k => texture(this.map).load(ivec2(int(k).mod(WIDE), int(k).div(WIDE))).toVar(),
      i = int(instanceIndex).mul(2),
      a = read(i),
      b = read(i.add(2)),
      corner = attribute('position', 'vec3'),
      on = step(1e-4, a.w.abs()),
      side = mix(read(i.add(1)), read(i.add(3)), corner.y).toVar(),
      base = mix(a.xyz, b.xyz, corner.y.mul(on)).toVar(),
      far = length(base.sub(cameraPosition)).toVar(),
      half = max(float(HALF), far.mul(length(t.pixR)).mul(1.15).mul(this.bold)).toVar(),
      p = base.add(side.xyz.mul(half).mul(corner.x).mul(on)).add(vec3(0, 0.05, 0)).toVar(),
      m = new THREE.MeshBasicNodeMaterial({ fog: false, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
    // Towards the eye, along its own ray: the picture stays the same, but broken snow and far, coarser ground do not swallow it.
    const wp = varying(p.sub(p.sub(cameraPosition).mul(min(far.mul(0.012).add(0.45), far.mul(0.1)).div(far))));
    m.positionNode = wp;
    const across = varying(corner.x),
      along = varying(side.w),
      flown = varying(sign(a.w).negate().max(0)),
      strength = varying(a.w.abs().mul(smoothstep(3, 9, length(base.sub(this.me)))).mul(smoothstep(1.5, 5, far)).mul(mix(float(0.8), float(1), smoothstep(60, 900, far)))),
      soft = across.mul(across).oneMinus().max(0),
      dash = along.div(2.4).fract().sub(0.5).abs().mul(2);
    // The light of the day on snow, in the colour of a low sun: it shows on lit snow by its colour and in the shade by its light.
    const day = varying(t.skyLight(vec3(0, 1, 0)).dot(vec3(0.3, 0.55, 0.15)).mul(1.1).add(t.sunColor.dot(vec3(0.3, 0.55, 0.15)).mul(t.sunDir.y.max(0.12).mul(0.55).add(0.18))));
    m.colorNode = t.haze(vec3(1.36, 0.58, 0.15).mul(day), wp);
    m.opacityNode = soft.pow(1.3).mul(strength).mul(mix(float(1), smoothstep(0.32, 0.5, dash), flown)).mul(mix(float(0.82), float(1), this.bold.sub(1).clamp(0, 1)));
    m.mrtNode = mrt({ velocity: vec4(0) });
    this.mesh = Object.assign(new THREE.Mesh(g, m), { frustumCulled: false, visible: false, renderOrder: 1.7 });
    this.mesh.userData.noCast = true;
  }
  /** list: [{ way, strength }], the ones further back fainter. */
  set(list) {
    this.points = 0;
    const room = Math.floor(ROOM / Math.max(list.length, 1));
    for (const { way, strength } of list) this.#lay(way, strength, room);
    this.mesh.geometry.instanceCount = Math.max(this.points - 1, 1);
    this.mesh.visible = this.points > 1;
    if (this.points) this.map.needsUpdate = true;
  }
  #lay(way, strength, room) {
    const { data } = this,
      first = this.points,
      out = {},
      T = way.duration;
    let long = 0;
    for (let i = 1; i < way.n; i++) if (!way.cut(i)) long += Math.hypot(way.x[i] - way.x[i - 1], way.z[i] - way.z[i - 1]);
    const each = Math.max(STEP, (long * 1.15) / (room - 8));
    let s = 0,
      gone = Infinity, // metres since the last point
      x = way.x[0],
      z = way.z[0];
    const put = () => {
      if (this.points - first >= room) return;
      const v = Math.hypot(out.vx, out.vz) || 1,
        nx = -out.vz / v,
        nz = out.vx / v,
        ny = out.up > 0.05 ? 0 : nx * out.gx + nz * out.gz,
        o = 8 * this.points++;
      data[o] = out.x, data[o + 1] = out.y, data[o + 2] = out.z, data[o + 3] = out.up > 0.12 ? -strength : strength;
      data[o + 4] = nx, data[o + 5] = ny, data[o + 6] = nz, data[o + 7] = s % 2400;
      gone = 0;
    };
    const end = () => this.points > first && (data[8 * (this.points - 1) + 3] = 0);
    for (let i = 0; i < way.n; i++) {
      if (way.cut(i)) end(), (gone = Infinity), (x = way.x[i]), (z = way.z[i]);
      const j = Math.min(i + 1, way.n - 1),
        d = way.cut(j) ? 0 : Math.hypot(way.x[j] - way.x[i], way.z[j] - way.z[i]),
        parts = Math.max(1, Math.ceil(d / each));
      for (let k = 0; k < parts; k++) {
        way.at(way.t[i] + ((way.t[j] - way.t[i]) * k) / parts, out);
        const m = Math.hypot(out.x - x, out.z - z);
        s += m;
        gone += m;
        x = out.x;
        z = out.z;
        if (gone >= each * 0.95) put();
      }
    }
    way.at(T, out);
    if (gone > 0.3) put();
    end();
  }
}
