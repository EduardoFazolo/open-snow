// His outline, drawn at every dot of the screen. The scene is painted in little more than half of the dots each way, and from picture to picture a little beside the last: of all that lies still the smoothing makes a
// sharp picture that way, but where a body that moves ends before the snow was guessed anew from coarse points every time, and his jacket had a frayed rim. Here only his shape is drawn, without any paint, with four
// looks a dot: how much of each dot he covers. The smoothing (src/smooth.js) then knows of every dot whether it is him or what lies behind, never mixes the two, and the last step of the picture (`seenOf` in
// src/main.js) lays his rim over the snow by just that share. His points in the scene are marked in the third number of their motion (HIM). What it costs and how it was found: docs/HOW.md, "His outline".
import * as THREE from 'three/webgpu';
import { Fn, float, ivec2, mrt, positionView, screenUV, select, texture, uniform, vec2, vec3, vec4, velocity } from 'three/tsl';

/** What the third number of the motion says of a painted point of his. All others write 0 to 1 there. */
export const HIM = -1;

export class Outline {
  on = false; // is there anything of him in this picture
  #scene = new THREE.Scene();
  #twins = new Map(); // the material he is painted with -> his shape without paint
  #lens = new THREE.Matrix4();
  #back = new THREE.Matrix4();
  target = new THREE.RenderTarget(1, 1, { format: THREE.RedFormat, depthBuffer: false, samples: 4, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
  /** depth, moved: what the scene has painted. jitter: how far beside the middle of its points it was painted this time. figure: () => him (src/figure.js). */
  constructor({ renderer, cam, depth, moved, jitter, figure }) {
    Object.assign(this, { renderer, cam, figure });
    this.target.texture.name = 'his outline';
    this.points = uniform(new THREE.Vector2(1, 1)); // how many points the scene has
    this.back = uniform(new THREE.Vector4()); // from a depth to how far off that is. Not three.js's own number: the first to ask for one of the camera's settles the order of them all, in every program
    const deep = texture(depth), way = texture(moved);
    // How far off that is which stands beside him or before him: from the points round this dot that do not show him. A plain sheet of snow is met exactly where it cuts him.
    this.free = Fn(() => {
      const at = screenUV.mul(this.points).sub(jitter).sub(0.5).toVar(), c = at.floor().toVar(), f = at.sub(c).toVar(), sum = float(0).toVar(), all = float(0).toVar();
      for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const q = ivec2(c.add(vec2(x, y)).clamp(vec2(0), this.points.sub(1))).toVar(), w = (x ? f.x : f.x.oneMinus()).mul(y ? f.y : f.y.oneMinus()).add(1e-3).mul(select(way.load(q).z.lessThan(HIM / 2), 0, 1)).toVar();
        sum.addAssign(deep.load(q).r.mul(w)), all.addAssign(w);
      }
      const d = sum.div(all.max(1e-6)), there = d.mul(this.back.x).add(this.back.y).div(d.mul(this.back.z).add(this.back.w));
      return all.lessThan(1e-6).or(there.negate().greaterThan(positionView.z.negate().mul(0.995).sub(0.005)));
    })();
  }
  /** Marks what is painted with this material as him; solid: where it is not just fading away. */
  static mark(material, solid) {
    material.mrtNode = mrt({ velocity: vec4(velocity.xy, solid ? select(solid, float(HIM), float(0)) : float(HIM), 1) });
    material.userData.outlined = { solid };
  }
  /** The same body with the same bones, that only knows its shape. */
  #twinOf(mesh, material) {
    let twin = this.#twins.get(material);
    if (twin) return twin;
    const { solid } = material.userData.outlined, m = new THREE.MeshBasicNodeMaterial({ fog: false, side: material.side, depthTest: false, depthWrite: false });
    m.positionNode = material.positionNode;
    m.userData.fine = true; // every fold (src/motion/shell.js)
    m.colorNode = vec3(1);
    m.maskNode = solid ? this.free.and(solid) : this.free;
    twin = new THREE.SkinnedMesh(mesh.geometry, m);
    twin.bind(mesh.skeleton, mesh.bindMatrix);
    Object.assign(twin, { frustumCulled: false, matrixAutoUpdate: false, matrixWorldAutoUpdate: false, matrixWorld: mesh.matrixWorld, bindMatrix: mesh.bindMatrix, bindMatrixInverse: mesh.bindMatrixInverse, updateMatrixWorld() {}, onBeforeRender: mesh.onBeforeRender });
    this.#scene.add(twin);
    this.#twins.set(material, twin);
    return twin;
  }
  /** Draws it for the picture that has just been painted. lens: the camera's, without the shaking of the smoothing; wide, high: the finished picture. Behind the loading screen (src/warm.js) both of his looks are made at once. */
  draw(lens, wide, high, scene) {
    const { target, renderer, cam } = this, him = this.figure(), mesh = him?.mesh, ready = Object.hasOwn(renderer, 'render');
    let seen = !!mesh;
    for (let o = mesh; o && seen; o = o.parent) seen = o.visible;
    this.on = seen && !!mesh.material.userData.outlined;
    if (target.width !== wide || target.height !== high) target.setSize(wide, high), (this.empty = false);
    if (!this.on && this.empty) return;
    this.empty = !this.on;
    if (this.on) for (const paint of ready ? [him.exterior, him.interior] : [mesh.material]) this.#twinOf(mesh, paint);
    for (const [paint, twin] of this.#twins) twin.visible = this.on && (ready || paint === mesh.material);
    this.points.value.copy(scene);
    this.#lens.copy(cam.projectionMatrix), this.#back.copy(cam.projectionMatrixInverse);
    cam.projectionMatrix.copy(lens), cam.projectionMatrixInverse.copy(lens).invert();
    const e = cam.projectionMatrixInverse.elements;
    this.back.value.set(e[10], e[14], e[11], e[15]);
    renderer.setRenderTarget(target);
    renderer.setClearColor(0, 0);
    renderer.render(this.#scene, cam);
    renderer.setRenderTarget(null);
    cam.projectionMatrix.copy(this.#lens), cam.projectionMatrixInverse.copy(this.#back);
  }
}
