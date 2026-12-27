import * as THREE from 'three/webgpu';
import { cameraPosition, dot, exp, float, instancedBufferAttribute, length, max, min, mix, mrt, normalize, positionLocal, smoothstep, uv, varying, vec3, vec4 } from 'three/tsl';
import { head, LAMPS } from './lampfile.js';
// The street lamps from far away. The lamps themselves (streetLights in lifts.js) end at 670 m and are thinner than a pixel long before; but a lamp dazzles, and from kilometres off a lit street is a chain of small warm
// points. So each lamp also is one point of light, never smaller than a pixel or it would flicker, and as much fainter as it is drawn too large. Near by it is gone: there one sees the lamp. One call, only while the lamps burn.
const FROM = 50, TO = 130; // metres: here the points come in
const WIDE = 0.22, MOST = 10; // the lamp's own breadth, and as bright as the picture shows one at all

export function farLamps(resort, list) {
  const { t, ground } = resort, at = list.flatMap(l => head(l, (x, z) => ground.height(x, z)));
  if (!at.length) return;
  const place = instancedBufferAttribute(new THREE.InstancedBufferAttribute(Float32Array.from(at), 4)), low = place.w;
  const eye = cameraPosition.sub(place.xyz), far = length(eye).max(1), V = eye.div(far), R = normalize(vec3(V.z, 0, V.x.negate())), U = vec3(V.y.mul(R.z), V.z.mul(R.x).sub(V.x.mul(R.z)), V.y.mul(R.x).negate());
  const least = max(far.mul(length(t.pixR)).mul(2.1), WIDE), hood = mix(smoothstep(0.75, 0.1, V.y).mul(0.7).add(0.3), float(1), low); // from high above one looks onto the hood of the high ones
  const all = mix(LAMPS[0].seen, LAMPS[1].seen, low).mul(float(WIDE).div(least).pow(2)).mul(hood), size = least.mul(all.div(MOST).pow(0.12).clamp(1, 1.6));
  const m = new THREE.MeshBasicNodeMaterial({ fog: false, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.AdditiveBlending });
  m.positionNode = place.xyz.add(R.mul(positionLocal.x.mul(size))).add(U.mul(positionLocal.y.mul(size))).add(V.mul(min(far.mul(0.02), 1)));
  const c = uv().sub(0.5).mul(2), light = varying(mix(vec3(...LAMPS[0].hue), vec3(...LAMPS[1].hue), low).pow(1.7) /* so small and strong it would burn out to white */.mul(min(all, MOST)).mul(smoothstep(FROM, TO, far)).mul(exp(far.div(-6000))).mul(t.lamps));
  m.colorNode = vec4(light.mul(exp(dot(c, c).mul(-4)).sub(0.018).max(0)), 1);
  m.mrtNode = mrt({ velocity: vec4(0) });
  const mesh = Object.assign(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m), { isInstancedMesh: true, instanceMatrix: { usage: THREE.StaticDrawUsage, version: 0 }, instanceColor: null, morphTexture: null, count: at.length / 4, frustumCulled: false }); // as in src/people/crowd.js
  mesh.userData.noCast = true;
  resort.group.add(mesh);
  resort.nightly.push(mesh);
}
