// Metres throughout. The room turns about the vertical, never with the slope under the board.
import { Quaternion, Vector3, WebGPUCoordinateSystem } from 'three/webgpu';

const up = new Vector3(0, 1, 0), turn = new Quaternion(), back = new Quaternion(), local = new Quaternion(), point = new Vector3();
const degrees = 360 / Math.PI;

/** XR supplies the two off-centre lenses. Its z row depends on the binding (GL or GPU).
 * Keep the rays exactly, replace only that row with the game's near to far, 1 to 0. */
export function project(camera, lens) {
  const { near, far, projectionMatrix: p } = camera;
  p.fromArray(lens);
  const a = p.elements;
  a[10] = near / (far - near);
  a[14] = far * a[10];
  camera.projectionMatrixInverse.copy(p).invert();
  camera.coordinateSystem = WebGPUCoordinateSystem;
  camera._reversedDepth = true; // otherwise three.js rebuilds a centred projection on first use
  camera.fov = degrees * Math.atan(1 / a[5]);
  camera.aspect = a[5] / a[0];
  camera.zoom = 1;
  camera.shiftX = a[8];
  camera.shiftY = a[9];
}

export function place(camera, seat, transform) {
  turn.setFromAxisAngle(up, seat.yaw);
  camera.quaternion.copy(transform.orientation).premultiply(turn);
  camera.position.copy(transform.position).applyQuaternion(turn).add(seat.at);
  camera.updateMatrixWorld();
}

/** A single frustum for choosing trees, houses and ground. Look along the head's axis.
 * Enclose the four corner rays of each lens, even when the displays are tilted outwards.
 * Back up just enough to contain their origins too. Widening to fit both near planes from
 * the nose itself would choose a third too much mountain for the entire ride. */
export function enclose(camera, eyes) {
  back.copy(camera.quaternion).invert();
  let x = 0, y = 0, near = Infinity, far = 0, behind = 0;
  for (const eye of eyes) {
    const a = eye.projectionMatrix.elements;
    local.multiplyQuaternions(back, eye.quaternion);
    const z = point.subVectors(eye.position, camera.position).applyQuaternion(back).z;
    for (let i = 0; i < 4; i++) {
      point.set(((i & 1 ? 1 : -1) + a[8]) / a[0], ((i & 2 ? 1 : -1) + a[9]) / a[5], -1).applyQuaternion(local);
      const ahead = Math.max(1e-4, -point.z);
      x = Math.max(x, Math.abs(point.x) / ahead);
      y = Math.max(y, Math.abs(point.y) / ahead);
      near = Math.min(near, eye.near * ahead - z);
      far = Math.max(far, eye.far * ahead - z);
    }
  }
  for (const eye of eyes) {
    point.subVectors(eye.position, camera.position).applyQuaternion(back);
    behind = Math.max(behind, point.z + Math.max(Math.abs(point.x) / x, Math.abs(point.y) / y));
  }
  camera.position.addScaledVector(point.set(0, 0, 1).applyQuaternion(camera.quaternion), behind);
  camera.near = Math.max(1e-4, near + behind);
  camera.far = far + behind;
  camera.coordinateSystem = WebGPUCoordinateSystem;
  camera._reversedDepth = true;
  camera.fov = degrees * Math.atan(y);
  camera.aspect = x / y;
  camera.zoom = 1;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}
