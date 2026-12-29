import { belt } from '../mountain.js';
import * as THREE from 'three/webgpu';
import { cameraPosition, cos, dot, exp, float, instancedBufferAttribute, length, max, min, mix, mrt, normalize, positionLocal, sin, smoothstep, uv, varying, vec3, vec4 } from 'three/tsl';
import { head, LAMPS } from './lampfile.js';
// The street lamps from far away. The lamps themselves (streetLights in lifts.js) end at 670 m and are thinner than a pixel long before; but a lamp dazzles, and from kilometres off a lit street is a chain of small warm
// points. So each lamp also is one point of light, never smaller than a pixel or it would flicker, and as much fainter as it is drawn too large. Near by it is gone: there one sees the lamp. One call, only while the lamps burn.
const FROM = 50, TO = 130; // metres: here the points come in
const CORE = 0.55, HALO = 2.6; // metres: how wide a high lamp shines white from 26 m on, and how many of that its warm halo reaches from its middle; the halo is made in the eye, so nearer it covers less
const WIDE = 0.22, MOST = 10; // the lamp's own breadth, and as bright as the picture shows one at all

export function farLamps(resort, list) {
  const { t, ground } = resort, at = list.flatMap(l => head(l, (x, z) => ground.height(x, z)));
  if (!at.length) return;
  const place = instancedBufferAttribute(new THREE.InstancedBufferAttribute(Float32Array.from(at), 4)), low = place.w;
  const eye = cameraPosition.sub(place.xyz), far = length(eye).max(1), V = eye.div(far), R = normalize(vec3(V.z, 0, V.x.negate())), U = vec3(V.y.mul(R.z), V.z.mul(R.x).sub(V.x.mul(R.z)), V.y.mul(R.x).negate());
  const least = max(far.mul(length(t.pixR)).mul(2.1), WIDE), hood = mix(smoothstep(0.75, 0.1, V.y).mul(0.7).add(0.3), float(1), low); // from high above one looks onto the hood of the high ones
  const all = mix(LAMPS[0].seen, LAMPS[1].seen, low).mul(float(WIDE).div(least).pow(2)).mul(hood), small = least.mul(all.div(MOST).pow(0.12).clamp(1, 1.6)), core = far.div(26).clamp(0.3, 1).mul(CORE), size = max(small, core.mul(HALO).mul(low.oneMinus()));
  const m = new THREE.MeshBasicNodeMaterial({ fog: false, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.AdditiveBlending });
  m.positionNode = place.xyz.add(R.mul(positionLocal.x.mul(size))).add(U.mul(positionLocal.y.mul(size))).add(V.mul(min(far.mul(0.02), 1)));
  const c = uv().sub(0.5).mul(2), wide = varying(size), r = length(c).mul(wide).div(varying(core)), halo = varying(vec3(1, 0.36, 0.03).mul(hood).mul(t.lamps).mul(low.oneMinus()).mul(exp(far.div(-6000)))).mul(exp(r.mul(-1.9)).mul(0.8)).mul(smoothstep(HALO, 0.8, r)), light = varying(mix(vec3(...LAMPS[0].hue), vec3(...LAMPS[1].hue), low).pow(1.7) /* so small and strong it would burn out to white */.mul(min(all, MOST)).mul(smoothstep(FROM, TO, far)).mul(exp(far.div(-6000))).mul(t.lamps));
  m.colorNode = vec4(light.mul(exp(dot(c, c).mul(varying(size.div(small).pow(2))).mul(-4)).sub(0.018).max(0)).add(halo), 1);
  m.mrtNode = mrt({ velocity: vec4(0) });
  const mesh = Object.assign(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m), { isInstancedMesh: true, instanceMatrix: { usage: THREE.StaticDrawUsage, version: 0 }, instanceColor: null, morphTexture: null, count: at.length / 4, frustumCulled: false }); // as in src/people/crowd.js
  mesh.userData.noCast = true;
  resort.group.add(mesh);
  resort.nightly.push(mesh);
}

const HOUSE = [40, 700], HIGHEST = belt(2150), SEEN = 1800; // square metres of ground; above that stand only huts and stations, dark by night; how strong a window is from far, a lamp has 2600
/** The lit windows of the chalets: thinner than a pixel from far they would fade away, but in truth they are what one sees of a slope with houses at dusk: far, small, warm lights in the blue (docs/VILLAGE.md). [x, y, z, where it looks] each. boxes: x, z, turn, half width, half depth, ... of every house. */
export function chalets(boxes, height) {
  const at = [], dice = n => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
  for (let i = 0; i < boxes.length; i += 6) {
    const [x, z, a, w, d] = boxes.subarray(i, i + 5), size = 4 * w * d, own = x * 1.7 + z * 0.31; // its own number comes from its place, so it stays the same
    if (size < HOUSE[0] || size > HOUSE[1] || dice(own) > 0.5 || height(x, z) > HIGHEST) continue;
    const many = 1 + Math.floor(dice(own + 1) * 3);
    for (let k = 0; k < many; k++) {
      const side = Math.floor(dice(own + 2 + k) * 4), t = a + (side * Math.PI) / 2, out = (side % 2 ? d : w) + 0.1, along = (side % 2 ? w : d) * (dice(own + 7 + k) - 0.5) * 1.3, c = Math.cos(t), s = Math.sin(t);
      const px = x + c * out - s * along, pz = z + s * out + c * along;
      at.push(px, height(px, pz) + (dice(own + 11 + k) < 0.5 ? 1.9 : 4.4), pz, t);
    }
  }
  return at;
}
export function farWindows(resort) {
  const { t, ground } = resort, at = chalets(resort.boxes, (x, z) => ground.height(x, z));
  if (!at.length) return;
  const place = instancedBufferAttribute(new THREE.InstancedBufferAttribute(Float32Array.from(at), 4));
  const eye = cameraPosition.sub(place.xyz), far = length(eye).max(1), V = eye.div(far), R = normalize(vec3(V.z, 0, V.x.negate())), U = vec3(V.y.mul(R.z), V.z.mul(R.x).sub(V.x.mul(R.z)), V.y.mul(R.x).negate());
  const size = max(far.mul(length(t.pixR)).mul(2.1), WIDE), all = float(WIDE).div(size).pow(2).mul(SEEN).min(MOST * 0.4), faces = smoothstep(0.05, 0.4, V.x.mul(cos(place.w)).add(V.z.mul(sin(place.w))));
  const m = new THREE.MeshBasicNodeMaterial({ fog: false, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.AdditiveBlending });
  m.positionNode = place.xyz.add(R.mul(positionLocal.x.mul(size))).add(U.mul(positionLocal.y.mul(size))).add(V.mul(min(far.mul(0.02), 1)));
  const c = uv().sub(0.5).mul(2), light = varying(vec3(1, 0.42, 0.12).mul(all).mul(faces).mul(smoothstep(220, 420, far)).mul(exp(far.div(-6000))).mul(t.lamps)); // nearer one sees the windows themselves
  m.colorNode = vec4(light.mul(exp(dot(c, c).mul(-4)).sub(0.018).max(0)), 1);
  m.mrtNode = mrt({ velocity: vec4(0) });
  const mesh = Object.assign(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m), { isInstancedMesh: true, instanceMatrix: { usage: THREE.StaticDrawUsage, version: 0 }, instanceColor: null, morphTexture: null, count: at.length / 4, frustumCulled: false });
  mesh.userData.noCast = true;
  resort.group.add(mesh);
  resort.nightly.push(mesh);
}
