// The shell and every bone are children of the same group, with identity
// rest transforms. Skin in that group's frame. Multiplying by its world
// matrix and its inverse would round the vertices twice, kilometres out.
import { attribute, buffer, mat3, normalLocal, positionGeometry, positionLocal, positionPrevious, vec4 } from 'three/tsl';

/** The two poses used by the colour, shadow and motion passes. */
export class Palette {
  constructor(bones) {
    this.bones = bones;
    const length = 16 * bones.length;
    const data = new Float32Array(2 * length);
    this.now = data.subarray(0, length);
    this.was = data.subarray(length);
    this.matrices = buffer(data, 'mat4', 2 * bones.length);
  }

  /** Called once per displayed pose, after the bones updated their local matrices. */
  update() {
    if (this.ready) this.was.set(this.now);
    for (let i = 0; i < this.bones.length; i++) this.bones[i].matrix.toArray(this.now, i * 16);
    if (!this.ready) this.was.set(this.now);
    this.ready = true;
  }

  skin(previous) {
    // Even across three sections of the back or a bent fingertip the fourth
    // weight is zero. Blend the transform once for both position and normal.
    const i = attribute('skinIndex', 'uvec4'), w = attribute('skinWeight', 'vec4');
    const pose = j => this.matrices.element(j.x).mul(w.x).add(this.matrices.element(j.y).mul(w.y)).add(this.matrices.element(j.z).mul(w.z));
    const m = pose(i).toVar(), p = vec4(positionGeometry, 1);
    positionLocal.assign(m.mul(p).xyz);
    normalLocal.assign(mat3(m).mul(normalLocal));
    if (previous) positionPrevious.assign(pose(i.add(this.bones.length)).mul(p).xyz);
  }
}
