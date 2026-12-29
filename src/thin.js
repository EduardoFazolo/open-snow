import * as THREE from 'three/webgpu';
import { cameraPosition, Fn, float, length, mrt, positionWorld, step, vec4 } from 'three/tsl';
// Ropes, the bars of far chairs, nets and fences are thinner than a point of the scene. They are drawn a point wide and as faint as they are thin, so they are see-through and leave no depth behind. But the smoothing over
// time (src/smooth.js) learns only from the depth what stands in front of what: without it a rope was mixed with the way the sky behind it goes, and broke into two rows of dark dashes as soon as one moved.
// So their depth is written once more by itself. And all of it comes after the clouds, each as faint as the cloud before it makes it: laid down earlier, every cloud far behind a rope wiped it out.
/** mesh: something thin and see-through with its own motion, not yet drawn. t: the mountains (terrain-view.js). share: where it covers less than this of a point it leaves no depth. */
export function thin(mesh, t, share = 0) {
  const m = mesh.material, cover = m.opacityNode, move = m.mrtNode.outputNodes.velocity;
  // Asked only when the program is made: the clouds come after the lifts.
  const clear = Fn(() => (t.clearTo ? t.clearTo(length(positionWorld.sub(cameraPosition))) : float(1)))().toVar();
  m.opacityNode = cover.mul(clear);
  m.mrtNode = mrt({ velocity: vec4(move.xyz, 1).mul(step(0.5, clear)) });
  mesh.renderOrder = 2.91;
  const deep = new THREE.MeshBasicNodeMaterial({ fog: false, transparent: true, colorWrite: false, depthWrite: true, side: THREE.DoubleSide, forceSinglePass: true });
  deep.positionNode = m.positionNode;
  deep.opacityNode = (share ? step(share, cover) : float(1)).mul(clear);
  deep.alphaTest = 0.5;
  deep.mrtNode = mrt({ velocity: vec4(0) });
  const twin = Object.assign(new THREE.Mesh(mesh.geometry, deep), { frustumCulled: false, renderOrder: 2.95 });
  if (mesh.isInstancedMesh) {
    Object.assign(twin, { isInstancedMesh: true, instanceMatrix: mesh.instanceMatrix, instanceColor: null, morphTexture: null });
    Object.defineProperty(twin, 'count', { get: () => mesh.count });
  }
  twin.userData.noCast = true;
  mesh.add(twin);
  return mesh;
}
