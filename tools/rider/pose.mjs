// Give Blender a representative stance for the local occlusion bake. No DOM or texture loads.
import * as THREE from 'three/webgpu';
import { Figure, boneCount } from '../../src/figure.js';
import { Rider } from '../../src/rider.js';
const bones = Array.from({ length: boneCount }, () => new THREE.Bone());
const state = { root: new THREE.Group(), bones, crouch: 0.19, edge: 0, twist: 0, grab: 0, impact: 0, flying: false };
const r = new Rider();
r.vel.z = -9;
Figure.prototype.update.call(state, r, new THREE.Vector3(), new THREE.Quaternion(), 1 / 60, 0);
console.log(
  JSON.stringify(
    bones.map(bone => {
      bone.updateMatrix();
      return bone.matrix.elements;
    }),
  ),
);
