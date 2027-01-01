// Give Blender a representative stance for the local occlusion bake. No DOM or texture loads.
import { THREE, Figure, Rider } from './headless.mjs';
import { PIECES } from '../../src/motion/cloth.js';
const f = new Figure(), r = new Rider({ surface: (x, z, k) => +!k, height: () => 0, normal: (x, z, n) => n.set(0, 1, 0) });
r.vel.z = -9;
f.update(r, new THREE.Vector3(), new THREE.Quaternion(), 1 / 60, 0);
// The jacket and trouser sections serve both the bake and the moving nets.
// The sleeve cap and the inside of the hood have their own cuts.
const cut = name => PIECES.find(p => p.name === name).cut;
console.log(JSON.stringify({
  leg: cut('leg0'),
  coat: cut('coat'),
  pose: f.bones.map(bone => (bone.updateMatrix(), bone.matrix.elements)),
}));
