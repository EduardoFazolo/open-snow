// The shade of all things on the ground: of what stands in the sun's own pictures (`cast` in src/terrain-view.js: trees, houses, lifts), and of all that moves or is too thin for them: chairs, cabins, people, cars, poles, the rider and the snow he throws.
//
// The shade of what moves used to be laid over the snow as flat grey sheets. They painted every form under them away (a bald patch, also in the shade of a house, where there was nothing left to shade), and wherever the snow
// stood a hand higher than the sheet it came through, so a shadow grew, broke up and went as one came near.
// Now nothing is laid on the snow. The ground's shape is drawn first anyway (`shape` in src/terrain-view.js). For every dot of it this small picture says how much of the sun is kept from it, worked out from
// where the dot really is, back along the sun to the thing. The paint of the ground takes that much off its sunlight, as it does for a house: every form stays, two shadows are never darker than one, nothing can stick out.
//
// The four numbers: x how much of the sun things keep away; y how much of all light (under a boot, under a car); z a quarter where a shadow is or just was: there the snow is painted in every picture, and up to 1 the more it changed there since the last one: there the smoothing (src/smooth.js) lets go of what it knew, for a shadow does not run along with the snow it lies on; w the rider's own shadow.
import * as THREE from 'three/webgpu';
import { looks } from './looks.js';
import { Fn, ivec2, max, min, screenCoordinate, texture, vec4 } from 'three/tsl';

/** How much of a stripe of this half width is seen from `x` beside its middle, through a round blur of half width s: exact for thin things too, which only get fainter. */
export const stripe = (x, half, s) => min(half, x.add(s)).sub(max(half.negate(), x.sub(s))).max(0).div(s.mul(2)).min(1);
/** Half the width of an edge `way` metres from what throws it: the sun is half a degree wide. */
export const blurred = way => way.max(0).mul(0.0047);

export class Shades {
  scene = new THREE.Scene();
  // Asked at four places inside of each point where the scene is (src/looks.js): the shadow of a ski pole is thinner than a point, and with one look it was a row of dashes.
  target = new THREE.RenderTarget(1, 1, { depthBuffer: false, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, samples: looks.many ? 4 : 0 });
  constructor(spot) {
    this.spot = spot;
    this.seen = texture(this.target.texture);
    this.scene.name = 'shades';
  }
  /** What the paint of the ground asks at its own dot. */
  here = () => this.seen.load(ivec2(screenCoordinate.xy));
  /** A program for this picture. what(P): the four numbers at the place P of the snow, but the third in quarters: 1 a shadow is or just was here, up to 4 it came or went since the last picture. at: where the thing's corners are; without it the whole picture is asked. */
  program(what, at, side = THREE.BackSide) {
    const m = new THREE.MeshBasicNodeMaterial({ fog: false, transparent: true, depthTest: false, depthWrite: false, forceSinglePass: true, side, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
    if (at) m.positionNode = at;
    m.fragmentNode = Fn(() => {
      const P = this.spot().toVar();
      return vec4(what(P)).mul(vec4(1, 1, 0.25, 1)).clamp(0, 1);
    })();
    return m;
  }
  add(...meshes) {
    for (const m of meshes) {
      m.frustumCulled = false;
      m.userData.noCast = true;
      this.scene.add(m);
    }
  }
  /** Right after the ground's shape. like: the picture that is in, this one is just as large. */
  draw(renderer, cam, like) {
    this.target.setSize(like.width, like.height);
    const was = renderer.getRenderTarget(), many = renderer.getMRT(), auto = renderer.autoClear, a = renderer.getClearAlpha(), c = renderer.getClearColor(new THREE.Color());
    renderer.setRenderTarget(this.target);
    renderer.setMRT(null);
    renderer.autoClear = true;
    renderer.setClearColor(0, 0);
    renderer.render(this.scene, cam);
    renderer.setClearColor(c, a);
    renderer.autoClear = auto;
    renderer.setMRT(many);
    renderer.setRenderTarget(was);
  }
}
