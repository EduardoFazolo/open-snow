// Give Blender a representative stance for the local occlusion bake. No DOM or texture loads.
import { THREE, Figure, Rider } from './headless.mjs';
const f = new Figure(), r = new Rider({ surface: (x, z, k) => +!k, height: () => 0, normal: (x, z, n) => n.set(0, 1, 0) });
r.vel.z = -9;
f.update(r, new THREE.Vector3(), new THREE.Quaternion(), 1 / 60, 0);
console.log(JSON.stringify(f.bones.map(bone => (bone.updateMatrix(), bone.matrix.elements))));
