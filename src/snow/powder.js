import * as THREE from 'three/webgpu';
import {
  Fn,
  If,
  Discard,
  mrt,
  output,
  instancedDynamicBufferAttribute,
  positionGeometry,
  cameraViewMatrix,
  cameraProjectionMatrix,
  cameraPosition,
  step,
  uniform,
  vec2,
  vec3,
  vec4,
  float,
  varying,
  smoothstep,
  length,
  normalize,
  dot,
  max,
  mix,
  pow,
  screenCoordinate,
  screenSize,
} from 'three/tsl';
// Powder that flies in free riding: off the edge in a carve, a wall of it in a hard stop, a ring at a landing, bursts in a fall.
// White snow in front of white snow cannot be seen by its colour. What shows it is light: every puff has a bright and a cool side,
// thick parts stand in their own shade, and the whole cloud throws a soft shadow (see `shade`, drawn from the sun).
// The films keep the snow of src/spray.js.
const N = 1100,
  R = Math.random,
  V = () => new THREE.Vector3(),
  f = V(),
  s = V(),
  v = V(),
  o = V(),
  a = V(),
  b = V(),
  UP = new THREE.Vector3(0, 1, 0),
  sat = x => Math.min(1, Math.max(0, x)),
  ramp = (x, p, q) => {
    const t = sat((x - p) / (q - p));
    return t * t * (3 - 2 * t);
  };
const seedless = q => vec2(q.mul(97).cos(), q.mul(97).sin());
const G = 20,
  CELL = 0.5; // the cloud as the sun sees it: 20 by 20 fields of half a metre
/** How much snow the board throws now, 0..1.4, and how high it goes, in metres. */
export function thrown(r, soft, bare = 0) {
  const sp = r.vel.length(),
    lean = Math.abs(Math.sin(r.edge)),
    // every carve lifts a low steady ribbon off the edge, a hard one a fan
    turn = Math.max(
      ramp(lean * Math.sqrt(Math.min(Math.max(r.g, 1), 2.2)), 0.06, 0.95) * ramp(sp, 1.5, 7),
      0.8 * ramp(lean, 0.05, 0.3) * ramp(sp, 1.5, 6),
    ),
    skid = ramp(r.skid, 0.12, 0.85) * ramp(sp, 1.2, 8),
    glide = 0.34 * soft * ramp(sp, 1.5, 9),
    snow = 1 - Math.min(1, bare * 2.6);
  return {
    turn,
    skid,
    much: Math.min(1.4, Math.max(turn, skid * 1.25, glide)) * (0.62 + 0.55 * soft) * snow,
    high: (0.12 + 0.04 * (1 - skid) + sp * Math.max(0.07 * turn, 0.17 * skid) + 0.2 * glide) * (1 + 0.35 * soft),
  };
}
/** How much snow still flies before his eyes, 1..0, some seconds after a hit. Set by the share of the picture it covers: tools/feel/cover.mjs */
export const flown = t => Math.exp(-t / 0.7) * Math.min(Math.max((1.5 - t) / 0.4, 0), 1);
export class Powder {
  p = new Float32Array(N * 4); // place, width
  q = new Float32Array(N * 4); // thickness, age 0..1, own number, light that reaches it 0..1
  w = new Float32Array(N * 4); // way it flies, height above the snow
  seen = [0, 1, 2].map(() => new Float32Array(N * 4)); // the living ones of these three, in a row: what the graphics chip gets
  size = new Float32Array(N);
  life = new Float32Array(N);
  span = new Float32Array(N);
  thick = new Float32Array(N);
  dens = new Float32Array(G * G);
  deep = new Float32Array(G * G);
  next = 0;
  debt = 0;
  pile = 0;
  fore = 0;
  gust = 0.3;
  down = 0; // he lies in the snow, and where
  lies = V();
  eye = null; // the camera, in first person
  // Snow on his goggles: how long ago, how much. rim: what sticks at the edge of the view. past: how long ago the last hit was, and flies: how much of
  // its snow still passes before his eyes, way: which way.
  lens = {
    age: 9,
    white: 9,
    hard: 0,
    a: uniform(9),
    b: uniform(0),
    rim: uniform(0),
    past: uniform(9),
    flies: uniform(0),
    way: uniform(new THREE.Vector2(1, 0)),
    seed: uniform(0),
  };
  struck = 0; // how hard the last hit was
  body = uniform(new THREE.Vector3()); // his chest, and how he and the camera move
  ride = uniform(new THREE.Vector3());
  window = uniform(new THREE.Vector2()); // how far the view of him is kept open, 0..1: haze, crumbs
  near = uniform(0); // 0..1: in a fall, seen by himself, the snow right before his eyes is gone again a moment after the hit
  bank = uniform(0); // 0..1: how squarely the snow under him faces the sun
  tall = uniform(0.8); // how dark the foot of a sheet is: a low ribbon in a gentle turn shades nothing, and would vanish on the snow
  ribbon = uniform(0); // 0..1: he carves, and what flies is one narrow ribbon
  gap = uniform(0); // seconds since the last picture
  hit = 9; // seconds since the last burst
  slope = uniform(new THREE.Vector3(0, 1, 0)); // how the snow under him leans
  constructor(terrain) {
    this.terrain = terrain;
    this.A = this.seen.map(x => new THREE.InstancedBufferAttribute(x, 4));
    const [P, Q, W] = this.A.map(x => instancedDynamicBufferAttribute(x));
    const at = P.xyz,
      wide = P.w,
      seed = varying(Q.z.fract()),
      streaks = varying(step(1, Q.z)),
      age = varying(Q.y),
      thick = varying(Q.x),
      open = varying(Q.w);
    /* A puff faces whoever looks, and while it is young it is drawn out along its flight: a sheet of snow, not a row of balls. */
    /* Two kinds in one draw. Own number 0..1: haze. 1..2: a sheet of streaks, the snow as it leaves the edge, drawn along the way it
       moves through the picture. */
    const sheet = step(1, Q.z),
      fly = cameraViewMatrix.mul(vec4(W.xyz.sub(this.ride.mul(sheet)), 0)).xy,
      len = length(fly),
      turned = seedless(Q.z), // a puff that hangs still lies any way round
      dir = normalize(mix(turned, fly.div(max(len, 1e-4)), smoothstep(0.05, 0.6, len))),
      g = positionGeometry.xy,
      near = length(at.sub(cameraPosition)),
      long = mix(
        float(1.12)
          .add(Q.z.mul(0.5))
          .add(
            smoothstep(1, 6, len)
              .mul(smoothstep(0.45, 0, Q.y))
              .mul(smoothstep(1, 4.5, near))
              .mul(2),
          ), // close to the eye it would be a ray, not snow
        float(1.3).add(smoothstep(0.5, 7, len).mul(1.15)), // longer ones stand round a fall like spikes
        sheet,
      ),
      off = dir.mul(g.x.mul(long)).add(vec2(dir.y.negate(), dir.x).mul(g.y)).toVar(),
      flat = seen => cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(at, 1)).add(vec4(off.mul(wide).mul(seen), 0, 0)));
    const geo = new THREE.CircleGeometry(0.5 / Math.cos(Math.PI / 8), 8), // eight corners: a square would draw a quarter more for nothing
      m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
    const x = varying(positionGeometry.xy.mul(2)),
      r = length(x),
      way = varying(dir),
      dot1 = near.mul(1.43).div(screenSize.y), // one dot of the picture, in metres at this distance
      byFar = varying(
        vec3(
          smoothstep(2.2, 5, near),
          smoothstep(0.009, 0.004, dot1), // grains smaller than a dot would only be hard squares
          smoothstep(3.4, 1.1, near).mul(0.5).add(dot1.mul(9).min(0.14)), // right before the eye it is out of focus
        ),
      ), // one for three: only 16 may travel from the corners to the dots
      afar = byFar.x,
      grains = byFar.y,
      blur = byFar.z,
      reach = varying(
        vec2(long.div(smoothstep(7, 1.5, near).mul(len).mul(0.16).add(1)), 1) // its own motion draws every crumb out, the more the nearer
          .mul(wide)
          .mul(0.5)
          .mul(
            smoothstep(7, 3.4, near)
              .mul(0.42)
              .add(0.58)
              .add(smoothstep(3.6, 1.2, near).mul(0.7)),
          )
          .mul(vec2(smoothstep(3.4, 1.4, near).mul(0.6).add(1), 1)), // right before the eye long threads would be hair
      ), // half its length and width in metres; from afar only the bigger clumps can be told apart
      dist = length(at.sub(cameraPosition)),
      chest = at.sub(this.body).mul(vec3(1, 0.62, 1)),
      // Between the eye and him the snow stays thin, so that he can always be read: a window that opens again right after a hard hit.
      ray = this.body.sub(cameraPosition),
      span = max(length(ray), 0.1),
      along = dot(at.sub(cameraPosition), ray.div(span)),
      aside = length(
        at
          .sub(cameraPosition)
          .sub(ray.div(span).mul(along))
          .mul(vec3(1, 0.62, 1)),
      ), // he is taller than wide
      window = smoothstep(wide.mul(0.45).add(1.15), wide.mul(0.3).add(0.35), aside)
        .mul(smoothstep(span.add(0.9), span.add(0.25), along))
        .mul(mix(this.window.x, this.window.y, sheet)),
      shown = mix(
        smoothstep(0.5, 1.8, dist)
          .mul(smoothstep(0.8, 2.4, dist.div(max(wide, 0.1)))) // a wide puff in front of the eye would only be a grey pane
          .mul(smoothstep(0.35, 1.3, length(chest))), // and none is cut in two by his jacket
        smoothstep(this.near.mul(1.3).add(0.55), this.near.mul(2.2).add(2), dist),
        sheet,
      )
        .mul(window.oneMinus())
        .toVar(),
      clear = varying(shown),
      // How far this corner stands above the slope. Without it the flat puffs cut into the snow in hard straight lines.
      rises = varying(
        W.w
          .mul(this.slope.y)
          .div(max(wide, 0.02))
          .add(dot(off, cameraViewMatrix.mul(vec4(this.slope, 0)).xy))
          .mul(vec2(1, max(wide, 0.02))),
      ),
      rise = rises.x, // in its own widths
      tall = rises.y, // in metres
      sunSeen = varying(normalize(cameraViewMatrix.mul(vec4(terrain.sunDir, 0)).xyz)),
      ahead = varying(max(dot(normalize(at.sub(cameraPosition)), terrain.sunDir), 0)),
      sun = varying(terrain.sunColor.mul(terrain.sunlit(at.xz)).mul(terrain.castPlain(at)).mul(terrain.passing)),
      // In the shade of a mountain flying snow gathers light from the whole sky, the ground only from the half above it: it stands out a little paler.
      skies = varying(
        vec4(
          terrain
            .skyLight(vec3(0, 1, 0))
            .mul(terrain.passing)
            .mul(float(1.6).sub(terrain.sunlit(at.xz).mul(0.6))),
          terrain.sunlit(at.xz).oneMinus(),
        ),
      ),
      sky = skies.xyz,
      dim = skies.w; // 1: no sun here
    m.vertexNode = flat(step(0.012, shown.mul(Q.x))); // what cannot be seen costs nothing
    m.fragmentNode = null;
    // Crumbs carry their own motion and no speed blur: smeared along the way of the ground behind them they turned into woven cloth.
    // Haze has no motion of its own and leaves what is behind it alone.
    const moved = varying(terrain.velocity(at, at.sub(W.xyz.mul(this.gap))).xy);
    m.mrtNode = mrt({ velocity: vec4(moved, 0, step(0.2, output.a).mul(step(0.5, streaks))) });
    m.colorNode = Fn(() => {
      const out = vec4(0).toVar(),
        most = thick
          .mul(clear)
          .mul(smoothstep(0, mix(float(0.42), float(0.12), streaks), rise))
          .mul(mix(smoothstep(1, 0.55, r), float(1), streaks))
          .toVar();
      // Big soft puffs lie many deep: whatever cannot be seen must stop before it looks anything up.
      If(streaks.greaterThan(0.5).and(most.greaterThan(0.006)), () => {
        // Threads along the flight, broken into clumps, all in true size: crumbs of one to four centimetres near and far. The front is
        // ragged; with age only the densest grains are left. Nothing hangs between them: faint dust in every layer adds up to panes of glass on the sky.
        const m = x.mul(reach).add(vec2(seed.mul(57), seed.mul(23))),
          thread = terrain.noiseAt(vec3(m.x.mul(2.6), m.y.mul(17), seed.mul(31))).toVar(),
          edge = length(x).add(thread.sub(0.5).mul(1.1)).toVar(),
          worn = age.mul(0.2).toVar(), // the clumps fall apart into grains
          rest = worn.add(0.34).toVar(),
          // it thins out by losing crumbs: a see-through layer would be glass
          t = age.mul(0.1).add(0.4).sub(afar.mul(0.06)).add(most.oneMinus().mul(0.2)),
          d1 = thread.mul(0.26).sub(t).sub(0.3).toVar(),
          // What has just left the edge is still one body of fine snow, thick at the bottom. The crumbs ride on it, and it frays into them.
          body = smoothstep(0.62, 0.04, age)
            .mul(smoothstep(1.5, 0.1, rise))
            .mul(smoothstep(1, 0.1, r.add(thread.sub(0.5).mul(0.9))))
            .mul(most)
            .toVar();
        // Most of a sheet is gaps: where even a bright clump could not fill one, the finer looks are not taken. That is half the cost.
        If(
          d1
            .add(smoothstep(1, 0.2, edge.sub(0.14)).mul(0.3))
            .add(0.63)
            .greaterThan(0)
            .or(body.greaterThan(0.1)),
          () => {
            // The noise lies on a straight grid, and near the eye that grid shows as rows of dots: so both fine looks are turned and bent.
            const u1 = m.mul(vec2(21, 44)).add(thread.mul(1.7)),
              heap = terrain
                .lumpAt(vec3(u1.x.mul(0.81).sub(u1.y.mul(0.59)), u1.x.mul(0.59).add(u1.y.mul(0.81)), seed.mul(71)))
                .toVar(),
              clump = heap.x,
              front = smoothstep(1, 0.2, edge.add(clump.sub(0.5).mul(0.4))),
              d0 = d1
                .add(clump.mul(float(0.4).sub(worn)))
                .add(front.mul(0.3))
                .toVar();
            If(
              d0
                .add(rest.mul(mix(0.5, 0.9, grains)))
                .greaterThan(0)
                .or(body.greaterThan(0.1)),
              () => {
                const u2 = m.mul(vec2(70, 120)).add(heap.yz.mul(0.8)),
                  grain = float(0.5).toVar();
                If(grains.greaterThan(0), () => {
                  grain.assign(
                    mix(
                      0.5,
                      terrain.noiseAt(vec3(u2.x.mul(0.42).sub(u2.y.mul(0.91)), u2.x.mul(0.91).add(u2.y.mul(0.42)), seed.mul(17))),
                      grains,
                    ),
                  );
                });
                const crumbs = smoothstep(0, float(0.11).add(worn.mul(0.4)).add(blur), d0.add(grain.mul(rest)))
                    .mul(smoothstep(0, 0.3, most))
                    .mul(smoothstep(1, 0.8, r)),
                  a = max(crumbs, body.mul(clump.mul(0.5).add(grain.mul(0.7)).add(0.1)).min(0.8)),
                  tip = vec2(heap.y.mul(0.81).add(heap.z.mul(0.59)), heap.z.mul(0.81).sub(heap.y.mul(0.59))).negate(),
                  own = tip
                    .mul(float(0.78).sub(blur.mul(1.2)))
                    .add(x.mul(0.6))
                    .add(thread.sub(0.5).mul(0.7)),
                  side = normalize(vec3(way.mul(own.x).add(vec2(way.y.negate(), way.x).mul(own.y)), 0.45)),
                  // Low down little sun gets through: by its own size in a wall of snow, by true height in the ribbon of a carve.
                  deep = max(smoothstep(1.1, 0, rise), smoothstep(0.42, 0.06, tall).mul(this.ribbon))
                    .mul(mix(smoothstep(0.6, 0.15, age), smoothstep(1, 0.7, age), this.ribbon))
                    .mul(this.tall), // the foot of the sheet stands in the shade of all the rest
                  lit = smoothstep(-0.35, 0.85, dot(side, sunSeen)), // every clump, and the whole sheet, has a bright and a cool side
                  // On a bank that faces the sun nothing is brighter than the ground. There the plume is a shaded body, and only the small
                  // sides of its crumbs that look at the sun shine.
                  rim = smoothstep(0.35, 0.9, dot(side, sunSeen)).mul(crumbs),
                  glow = pow(ahead, 4).mul(0.7);
                out.assign(
                  vec4(
                    sun
                      .mul(
                        open
                          .mul(0.55)
                          .add(0.45)
                          .mul(
                            lit
                              .mul(1.2)
                              .add(grain.mul(float(0.25).sub(blur.mul(0.4))))
                              .add(seed.mul(0.1))
                              .add(crumbs.mul(0.35)),
                          )
                          .mul(deep.oneMinus())
                          .mul(mix(float(1), rim.mul(1.05).add(0.2), this.bank))
                          .add(glow),
                      )
                      .add(
                        sky.mul(mix(vec3(1), vec3(0.84, 0.97, 1.12), deep)).mul(
                          clump
                            .mul(0.22)
                            .add(open.mul(0.14))
                            .add(lit.mul(dim.mul(0.26).add(0.16)))
                            .add(crumbs.mul(dim.mul(0.2).add(0.26)))
                            .add(0.36)
                            // without sun only this tells it from the ground: the foot of the plume sees little sky, its crumbs see all of it
                            .sub(deep.mul(dim.mul(0.3).add(0.08))),
                        ),
                      ),
                    a,
                  ),
                );
              },
            );
          },
        );
      });
      If(streaks.lessThan(0.5).and(most.greaterThan(0.006)), () => {
        // One look into the noise gives the ragged edge, a second the fine grain; how the first one slopes gives the heaps their light and dark sides.
        const c = seed.mul(40).cos(),
          n = seed.mul(40).sin(),
          k = vec2(x.x.mul(c).sub(x.y.mul(n)), x.x.mul(n).add(x.y.mul(c))),
          at1 = vec3(k.mul(1.15).add(seed.mul(57)), seed.mul(31).add(age.mul(0.7))),
          lump = terrain.lumpAt(at1).toVar(),
          big = lump.x,
          tilt = lump.yz,
          rough = float(1)
            .sub(length(x.add(tilt.mul(0.3))))
            .add(big.sub(0.5).mul(1.15))
            .toVar();
        If(rough.greaterThan(-0.45), () => {
          const fine = terrain.noiseAt(vec3(k.mul(4.6).add(seed.mul(23)).add(big.mul(0.9)), seed.mul(11).add(age))).toVar(),
            dust = float(0.5).toVar();
          If(most.greaterThan(0.05), () => {
            dust.assign(terrain.noiseAt(vec3(k.mul(15).add(fine.mul(1.4)).add(seed.mul(91)), seed.mul(7))));
          });
          // It ends in dust, never in an outline: the thinner it gets, the more only its finest threads are left.
          const torn = rough.add(fine.sub(0.5).mul(0.75)).add(dust.sub(0.5).mul(0.5)),
            body = pow(smoothstep(0.02, 0.95, torn), 1.35).toVar(),
            lean = vec2(tilt.x.mul(c).add(tilt.y.mul(n)), tilt.y.mul(c).sub(tilt.x.mul(n))),
            own = x.mul(0.8).sub(lean.mul(0.5)).add(fine.sub(0.5).mul(0.5)),
            face = normalize(vec3(way.mul(own.x).add(vec2(way.y.negate(), way.x).mul(own.y)), 0.62)),
            lit = smoothstep(-0.7, 0.95, dot(face, sunSeen)),
            // Thin snow lets the sun through: a bright rim when you look towards it.
            through = pow(ahead, 4)
              .mul(float(1).sub(body.mul(0.75)))
              .mul(1.1),
            key = lit
              .mul(0.98)
              .add(0.1)
              .mul(open)
              .add(through.mul(open.mul(0.6).add(0.4)));
          out.assign(
            vec4(
              sun
                .mul(key)
                .mul(this.bank.mul(-0.5).add(1))
                .add(sky.mul(open.mul(0.2).add(0.83)).mul(face.y.mul(0.16).add(1))),
              body.mul(most),
            ),
          );
        });
      });
      If(out.a.lessThan(0.006), () => {
        Discard();
      });
      return out;
    })();
    this.mesh = new THREE.InstancedMesh(geo, m, N);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.onAfterRender = () => (this.gap.value = 0);
    this.mesh.count = 0;
    // Snow on the glass, over the whole picture, only for the moment after a hit.
    const g2 = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, fog: false }),
      l = this.lens;
    g2.vertexNode = vec4(positionGeometry.xy, 0.5, 1);
    g2.mrtNode = mrt({ velocity: vec4(0) });
    g2.colorNode = Fn(() => {
      const u = screenCoordinate.xy.div(screenSize.y),
        k = vec2(u.x.mul(0.94).sub(u.y.mul(0.34)), u.x.mul(0.34).add(u.y.mul(0.94))), // the noise lies on a straight grid
        gone = l.a.sub(l.b.mul(0.05)).max(0).div(l.b.mul(0.17).add(0.1)).toVar(), // 0 while it is white, 1 when it is clear
        // What sticks at the edge of the view melts off slowly. Never over the middle.
        brink = smoothstep(0.62, 1.25, length(screenCoordinate.xy.div(screenSize).mul(2).sub(1)))
          .mul(l.rim)
          .toVar(),
        lit = float(0.62).toVar(),
        cover = float(0).toVar();
      If(gone.lessThan(1).or(brink.greaterThan(0.1)), () => {
        const slide = l.a.mul(l.a).mul(0.35).min(0.06), // what is left runs down
          bend = terrain.lumpAt(vec3(k.mul(3.1).add(l.seed.mul(3)), l.seed.add(4))).toVar(),
          big = terrain.lumpAt(vec3(k.mul(6).add(bend.yz.mul(1.1)).sub(vec2(0, slide)), l.seed)).toVar(),
          k2 = vec2(k.x.mul(0.61).sub(k.y.mul(0.79)), k.x.mul(0.79).add(k.y.mul(0.61))),
          small = terrain.lumpAt(vec3(k2.mul(27).add(big.yz.mul(1.6)), l.seed.add(9))).toVar(),
          dust = terrain.lumpAt(vec3(k.mul(88).add(small.yz.mul(1.2)), l.seed.add(2))).toVar(),
          d = big.x.mul(0.42).add(small.x.mul(0.26)).add(dust.x.mul(0.32)),
          t = mix(mix(float(0.6), float(0.02), l.b), float(0.78), smoothstep(0, 1, gone.pow(0.55))),
          thin = smoothstep(t, t.add(0.34), d), // thick in the middle, only crumbs at the rim
          tip = big.yz.mul(0.3).add(small.yz.mul(0.5)).add(dust.yz.mul(0.35)),
          t2 = mix(float(0.95), float(0.4), brink);
        lit.assign(mix(float(0.62), smoothstep(-0.9, 0.9, dot(tip, vec2(0.45, 0.75))), smoothstep(0, 0.25, gone).mul(0.9)));
        cover.assign(
          max(
            smoothstep(t, t.add(0.2), d)
              .mul(thin.mul(0.45).add(0.55))
              .mul(smoothstep(1, 0.75, gone)),
            smoothstep(t2, t2.add(0.2), d)
              .mul(smoothstep(0.05, 0.3, brink))
              .mul(0.8),
          ),
        );
      });
      // After every hit fine snow and a few soft clumps go on flying past his eyes. In a tumble the ground is so near that nothing
      // standing in the world would have room there, so they live here, right before the eye, drawn out along their way.
      If(l.flies.greaterThan(0.01), () => {
        const run = l.past.mul(float(1).sub(l.past.mul(0.12))),
          e = u.sub(vec2(screenSize.x.div(screenSize.y).mul(0.5), 0.5)).mul(float(1).sub(run.mul(0.35))), // it comes towards him, too
          q = vec2(dot(e, l.way), dot(e, vec2(l.way.y.negate(), l.way.x))),
          soft = terrain.lumpAt(vec3(q.x.mul(2.6).sub(run.mul(2.2)), q.y.mul(4.2), l.seed.add(run.mul(0.5)).add(30))).toVar(),
          mid = terrain
            .lumpAt(vec3(q.x.mul(17).sub(run.mul(19)).add(soft.y.mul(1.5)), q.y.mul(36).add(soft.z.mul(1.5)), l.seed.add(50)))
            .toVar(),
          fine = terrain.noiseAt(
            vec3(q.x.mul(100).sub(run.mul(130)).add(mid.y.mul(2)), q.y.mul(210).add(mid.z.mul(2)), l.seed.add(70)),
          ),
          t = float(0.8).sub(l.flies.mul(0.5)).toVar(),
          full = smoothstep(0.3, 0.75, l.flies).toVar(), // the haze goes first; left hanging it would be a smear on a lens or a cloud
          haze = smoothstep(t.sub(0.06), t.add(0.3), soft.x.mul(0.75).add(mid.x.mul(0.25)))
            .mul(0.6)
            .mul(full),
          grain = smoothstep(
            t.sub(mix(0.055, 0, full)),
            t.add(mix(0.33, 0.28, full)), // so near the eye they are out of focus: a hard edge makes paper of them
            soft.x
              .mul(mix(0.2, 0.4, full))
              .add(mid.x.mul(mix(0.2, 0.27, full)))
              .add(fine.mul(mix(0.6, 0.33, full))),
          ).mul(0.95),
          c = max(haze, grain).toVar();
        lit.assign(
          mix(
            lit,
            smoothstep(-0.8, 0.8, dot(soft.yz.add(mid.yz.mul(0.7)), vec2(0.45, 0.75))),
            smoothstep(cover, cover.add(0.05), c),
          ),
        );
        cover.assign(max(cover, c));
      });
      If(cover.lessThan(0.006), () => {
        Discard();
      });
      const at0 = cameraPosition;
      return vec4(
        terrain.sunColor
          .mul(terrain.sunlit(at0.xz))
          .mul(terrain.passing)
          .mul(lit.mul(0.5).add(0.25))
          .add(
            terrain
              .skyLight(vec3(0, 1, 0))
              .mul(terrain.passing)
              .mul(0.95),
          ),
        cover,
      );
    })();
    this.glass = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), g2);
    this.glass.frustumCulled = false;
    this.glass.renderOrder = 20;
    this.glass.visible = false;
    // The same puffs as the sun sees them. Written into the green of the rider's shadow picture (src/main.js), read by the snow.
    const d = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, fog: false });
    d.vertexNode = flat(1);
    d.blending = THREE.CustomBlending;
    d.blendSrc = THREE.OneFactor;
    d.blendDst = THREE.OneMinusSrcColorFactor;
    d.fragmentNode = vec4(
      0,
      smoothstep(1, 0.1, r)
        .mul(thick)
        .mul(smoothstep(0, 0.12, age))
        .mul(0.62)
        .mul(float(1).sub(streaks.mul(0.1))),
      0,
      1,
    );
    this.shade = new THREE.InstancedMesh(geo, d, N);
    this.shade.frustumCulled = false;
    this.shade.count = 0;
  }
  /** One puff: where, which way, how wide, how long, how thick. */
  #puff(x, y, z, vx, vy, vz, size, span, thick, sheet = 0) {
    const i = (this.next = (this.next + 1) % N),
      k = i * 4;
    this.p[k] = x;
    this.p[k + 1] = y;
    this.p[k + 2] = z;
    this.w[k] = vx;
    this.w[k + 1] = vy;
    this.w[k + 2] = vz;
    this.q[k + 2] = R() * 0.999 + sheet;
    this.size[i] = size;
    this.life[i] = this.span[i] = span;
    this.thick[i] = thick;
  }
  /** The first third of a second: a torn handful of streaks and clumps that falls back in an arc. */
  #sheet(x, y, z, v, side, soft, more = 0) {
    this.#puff(
      x,
      y,
      z,
      v.x,
      v.y,
      v.z,
      (0.16 + 0.2 * R()) * (0.95 + 0.3 * side + 0.25 * soft),
      0.3 + more + 0.4 * R(),
      0.62 + 0.38 * R(),
      1,
    );
  }
  /** A landing presses the snow out from under the board, to all sides. */
  burst(r, impact, soft) {
    if (impact < 1) return;
    r.nose(f);
    s.crossVectors(f, r.normal);
    const hit = Math.min(impact / 8, 1.4),
      n = Math.round((26 + 120 * hit) * (0.6 + 0.6 * soft));
    for (let i = 0; i < n; i++) {
      const h = (i / n) * 6.283 + R() * 0.3,
        out = (0.8 + 2.6 * hit) * (0.45 + 0.8 * R()),
        cx = Math.cos(h),
        cz = Math.sin(h);
      v.copy(r.vel)
        .multiplyScalar(0.5 + 0.4 * R())
        .addScaledVector(f, cx * out * 0.7)
        .addScaledVector(s, cz * out * 1.25)
        .addScaledVector(r.normal, (0.5 + 2.6 * hit) * (0.25 + R() * R()) * (1 + 0.3 * soft));
      o.copy(r.pos)
        .addScaledVector(f, cx * 0.7)
        .addScaledVector(s, cz * 0.22);
      if (i % 5 < 2) {
        this.#sheet(o.x, o.y + 0.04, o.z, v, 1, soft);
        continue;
      }
      this.#puff(
        o.x,
        o.y + 0.05,
        o.z,
        v.x,
        v.y,
        v.z,
        0.16 + 0.22 * R() + 0.12 * soft,
        0.9 + 1.1 * R() + 0.7 * soft,
        (0.3 + 0.28 * R()) * (1.25 - 0.5 * (out / (0.8 + 2.6 * hit))),
      );
    }
  }
  /** Through his own eyes: the front of the edge throws a fan that stands ahead of him, low in the picture, on the side of the edge. */
  #front(r, dt, sp, ground) {
    const soft = 1 - ground.surface(r.pos.x, r.pos.z, 0),
      t = thrown(r, soft, ground.surface(r.pos.x, r.pos.z, 1)),
      side = Math.max(t.turn, t.skid),
      out = Math.abs(r.slip) > 0.3 ? Math.sign(r.vel.dot(s)) || 1 : -Math.sign(r.edge || 1);
    const deep = ramp(soft, 0.5, 0.95) * sat(side * 1.5),
      cut = t.turn * (1 - sat(1.6 * t.skid)) * (1 - deep);
    this.fore = Math.min(this.fore + t.much * Math.min(sp, 16) * 27 * (1 + 0.7 * deep + 0.45 * cut) * dt, 30);
    f.copy(r.vel).normalize();
    s.crossVectors(f, r.normal);
    while (this.fore >= 1) {
      this.fore--;
      const far = R(),
        tall = R(),
        way = R() < 0.5 + 0.47 * sat(side * 1.6) ? out : -out;
      o.copy(r.pos)
        .addScaledVector(f, 0.9 + 0.9 * far)
        .addScaledVector(s, way * (0.15 + 0.5 * R()));
      v.copy(r.vel)
        .multiplyScalar(1.02 + 0.14 * R())
        .addScaledVector(s, way * (0.5 + sp * 0.13 * side) * (0.4 + R()))
        .addScaledVector(
          r.normal,
          (1 + 2.1 * Math.sqrt(Math.max(t.high, 0.05))) *
            (0.32 + 0.7 * tall) *
            (1 + (deep + 0.7 * cut) * (0.35 + 0.75 * tall * tall)),
        );
      // Deep snow comes up to his chest, and some of it hangs in the air until he has gone through it.
      if (R() < 0.2 * deep) {
        this.#puff(o.x, o.y + 0.1, o.z, v.x, v.y, v.z, 0.2 + 0.2 * R(), 0.7 + 0.5 * R(), 0.3 + 0.3 * R());
        continue;
      }
      this.#sheet(o.x, o.y + 0.03, o.z, v, side + 0.6 + 0.8 * R(), soft);
    }
  }
  /** Snow in his face: he falls in the middle of his own cloud, so part of it has to pass before his eyes. */
  #face(n, vel, speed, soft) {
    n *= 1 - 0.75 * this.near.value;
    if (!this.eye || n < R()) return;
    this.eye.getWorldDirection(f);
    s.crossVectors(f, UP).normalize();
    a.crossVectors(s, f);
    const e = this.eye.position;
    for (let i = 0; i < n; i++) {
      const sheet = R() < 0.55,
        far = sheet ? 1.1 + 1.5 * R() : 1.7 + 1.5 * R(),
        x = (R() - 0.5) * 2.2 * far,
        y = (R() - 0.62) * 1.5 * far;
      o.copy(e).addScaledVector(f, far).addScaledVector(s, x).addScaledVector(a, y);
      const floor = this.ground?.height(o.x, o.z) ?? o.y;
      if (o.y < floor + 0.04) o.y = floor + 0.04;
      if (o.y > floor + 0.5 + 0.12 * speed) continue; // no higher than such a hit can throw it
      v.copy(vel).multiplyScalar(0.8 + 0.3 * R());
      v.x += (R() - 0.5) * (1 + 0.25 * speed);
      v.z += (R() - 0.5) * (1 + 0.25 * speed);
      v.y += (0.4 + 0.12 * speed) * (0.3 + R());
      if (sheet) this.#sheet(o.x, o.y, o.z, v, 1.6 + R(), soft);
      else this.#puff(o.x, o.y, o.z, v.x, v.y, v.z, 0.45 + 0.4 * R(), 0.5 + 0.7 * R(), 0.3 + 0.25 * R());
    }
  }
  /** Snow on the glass: a hard hit is white for a moment, then it clears in clumps. A light one leaves only the clumps. */
  #splash(hit) {
    const l = this.lens;
    const white = hit > 0.35 && l.white > 2.5; // one white, then he sees again, however fast the hits follow
    if (!this.eye || hit < 0.14) return;
    if (hit > 0.3) {
      this.struck = Math.min(0.55 + 0.5 * hit, 1);
      if (l.past.value > 0.12) {
        const h = R() * 6.283;
        l.way.value.set(Math.cos(h), Math.sin(h));
      }
      l.past.value = 0;
      if (l.rim.value < 0.3) l.seed.value = R() * 20;
      l.rim.value = Math.max(l.rim.value, Math.min(0.5 + 0.5 * hit, 1));
    }
    if (!white && l.age < 0.9) return;
    l.age = 0;
    if (white) l.white = 0;
    l.b.value = l.hard = white ? 1 : Math.min(0.42, 0.2 + 0.5 * hit);
    if (l.rim.value < 0.3 || white) l.seed.value = R() * 20;
  }
  /** A body hits the snow. */
  throwUp(e, vel, soft) {
    const snow = e.material === 'powder' || e.material === 'piste' ? 1 : 0.25,
      hit = Math.min((e.force / 260) ** 0.6, 1.5) * snow,
      n = hit < 0.1 ? 0 : Math.round((16 + 120 * hit) * (0.7 + 0.5 * soft)),
      floor = Math.max(e.point.y, this.ground?.height(e.point.x, e.point.z) ?? e.point.y);
    if (hit > 0.35 && this.hit > 1.1) this.hit = 0;
    this.#splash(hit);
    this.#face(0.75 * n, vel, e.speed, soft);
    for (let i = 0; i < n; i++) {
      const h = R() * 6.283,
        out = (0.5 + 0.24 * e.speed) * (0.3 + R());
      if (R() < 0.55) {
        // a wave of crumbs, most of it to the front: he slides into it, and sees it himself
        const keep = 0.6 + 0.65 * R();
        v.set(
          vel.x * keep + Math.cos(h) * out,
          Math.max(vel.y * keep, -3) + (1 + 0.3 * e.speed) * (0.25 + R()),
          vel.z * keep + Math.sin(h) * out,
        );
        this.#sheet(e.point.x + Math.cos(h) * 0.3 * R(), floor + 0.05, e.point.z + Math.sin(h) * 0.3 * R(), v, 1, soft);
        continue;
      }
      this.#puff(
        e.point.x + Math.cos(h) * 0.25 * R(),
        floor + 0.06,
        e.point.z + Math.sin(h) * 0.25 * R(),
        vel.x * (0.35 + 0.5 * R()) + Math.cos(h) * out,
        Math.max(vel.y * 0.4, -1) + (0.6 + 0.26 * e.speed) * (0.25 + R()) * (1 + 0.3 * soft),
        vel.z * (0.35 + 0.5 * R()) + Math.sin(h) * out,
        0.15 + 0.25 * R(),
        0.9 + 1.3 * R() + 0.6 * soft,
        (0.3 + 0.28 * R()) * (1.25 - (0.75 * out) / (0.65 + 0.31 * e.speed)), // the far flung ones are thin, or they fly as lone balls
      );
    }
  }
  /** A body sliding down the slope pushes snow up before it and leaves a cloud behind. slide: { speed, area, point } */
  plough(slide, vel, dt, soft) {
    this.pile = Math.min(this.pile + Math.min(slide.speed, 22) * (0.4 + 0.6 * slide.area) * (0.7 + 0.5 * soft) * 30 * dt, 40);

    this.#face(Math.min(slide.speed, 14) * (0.4 + 0.6 * slide.area) * 9 * dt, vel, slide.speed, soft);
    const floor = Math.max(slide.point.y, this.ground?.height(slide.point.x, slide.point.z) ?? slide.point.y);
    while (this.pile >= 1) {
      this.pile--;
      const h = R() * 6.283,
        fore = (1.3 * R()) / Math.max(slide.speed, 1), // the wave he pushes stands before him
        out = (0.4 + slide.speed * 0.11) * (0.3 + R()),
        t = R() * dt,
        crumbs = R() < 0.5,
        keep = crumbs && R() < 0.6 ? 0.95 + 0.35 * R() : 0.15 + 0.5 * R(); // crumbs fly along with him and ahead, the haze stays behind
      if (crumbs) {
        v.set(
          vel.x * keep + Math.cos(h) * out,
          vel.y * keep + (0.8 + 0.26 * slide.speed) * (0.2 + R()),
          vel.z * keep + Math.sin(h) * out,
        );
        const x = slide.point.x + Math.cos(h) * 0.5 * R() + vel.x * fore,
          z = slide.point.z + Math.sin(h) * 0.5 * R() + vel.z * fore;
        this.#sheet(x, (this.ground?.height(x, z) ?? floor) + 0.05, z, v, 1, soft);
        continue;
      }
      this.#puff(
        slide.point.x + Math.cos(h) * 0.4 * R() - vel.x * t,
        floor + 0.06,
        slide.point.z + Math.sin(h) * 0.4 * R() - vel.z * t,
        vel.x * keep + Math.cos(h) * out,
        vel.y * keep + (0.5 + 0.17 * slide.speed) * (0.2 + R()),
        vel.z * keep + Math.sin(h) * out,
        0.16 + 0.26 * R(),
        0.8 + 1.2 * R() + 0.6 * soft,
        0.26 + 0.28 * R(),
      );
    }
  }
  /** He lies or tumbles, and here is the middle of his body. */
  lie(at) {
    this.down = 0.3;
    this.lies.copy(at);
  }
  clear() {
    this.life.fill(0);
    this.debt = this.pile = this.fore = this.lens.rim.value = this.lens.flies.value = this.struck = 0;
    this.lens.age = 9;
  }
  update(r, dt, ground, off, sun, gust) {
    this.ground = ground;
    this.ride.value.copy(r.vel);
    this.gap.value += dt;
    this.down -= dt;
    this.hit += dt;
    if (this.eye)
      this.body.value.set(0, -1e4, 0); // his own eyes: no jacket in the way
    else if (this.down > 0) this.body.value.copy(this.lies).addScaledVector(UP, 0.15);
    else if (this.head)
      this.body.value.lerpVectors(r.pos, this.head, 0.62); // his chest: on a bank he hangs far out to the side, and straight above the board stands the plume
    else this.body.value.copy(r.pos).addScaledVector(UP, 1.05);
    const open = this.eye ? 0 : this.down > 0 ? 0.88 * ramp(this.hit, 0.12, 0.4) : 1;
    this.window.value.set(open, this.down > 0 ? open : 0.8 * open);
    this.lens.age += dt;
    this.lens.white += dt;
    this.lens.a.value = this.lens.age;
    this.near.value = this.eye && this.down > 0 ? ramp(this.lens.white, 0.08, 0.3) : 0;
    this.lens.rim.value = Math.max(this.lens.rim.value - dt / 2, 0);
    this.lens.past.value += dt;
    this.lens.flies.value = this.struck * flown(this.lens.past.value);
    this.glass.visible =
      !!this.eye && (this.lens.age < 0.12 + 0.24 * this.lens.hard || this.lens.rim.value > 0.1 || this.lens.flies.value > 0.01);
    this.slope.value.lerp(r.normal, Math.min(1, 6 * dt)).normalize();
    this.bank.value = ramp((this.facing = this.slope.value.dot(sun)), 0.2, 0.5);
    const live = !off && r.sink != null && r.grounded && !r.crash;
    if (live) {
      const soft = 1 - ground.surface(r.pos.x, r.pos.z, 0),
        t = thrown(r, soft, ground.surface(r.pos.x, r.pos.z, 1)),
        sp = r.vel.length();
      // The ordinary carve: a narrow ribbon that stands knee high behind the tail. Thrown wide and thin it was a pale smear on the snow.
      const cut = t.turn * (1 - sat(1.6 * t.skid));
      this.debt = Math.min(
        this.debt +
          t.much ** 0.8 * (165 + 28 * sp) * (0.8 + 0.5 * soft) * (1 + 3.6 * t.skid + 1.5 * cut * ramp(t.much, 1.05, 0.7)) * dt,
        60,
      );
      r.nose(f);
      s.crossVectors(f, r.normal);
      const out = Math.abs(r.slip) > 0.3 ? Math.sign(r.vel.dot(s)) || 1 : -Math.sign(r.edge || 1),
        side = Math.max(t.turn, t.skid),
        up = 2.7 * Math.sqrt(Math.max(t.high, 0.05)) * (1.15 + 0.35 * cut);
      this.ribbon.value += (cut * (this.eye ? 0.25 : 1) - this.ribbon.value) * Math.min(1, 5 * dt);
      this.tall.value += ((this.eye ? 0.4 : 0.8 + 0.15 * cut) * ramp(t.high, 0.3, 0.9) - this.tall.value) * Math.min(1, 5 * dt);
      while (this.debt >= 1) {
        this.debt--;
        const sheet = R() < 0.88 + 0.06 * cut, // haze is wide: in a carve it only greys the ribbon, and most of the cost is haze
          nose = R() < 0.08 + 0.1 * side + 0.2 * soft, // the nose pushes some of it ahead: that is what he sees himself
          along = nose ? 0.35 + 0.55 * R() : -0.75 - 0.5 * cut + (1.5 - 0.6 * cut) * R(), // behind the tail: over the board it would only make it grey
          way = R() < 0.5 + 0.47 * sat(side * 1.6) ? out : -out,
          push = (0.35 + sp * (0.07 + 0.2 * side)) * (0.35 + 0.9 * R()) * (R() < 0.2 ? 1 : 1 - 0.68 * cut), // most stays together, a little is flung wide
          carry = nose
            ? 1.1 + (0.4 + 0.25 * soft) * R()
            : t.skid > t.turn
              ? 0.7 + 0.5 * R()
              : 0.38 - 0.1 * cut + (0.5 - 0.1 * cut) * R(),
          back = R() * dt,
          tall = R();
        v.copy(r.vel)
          .multiplyScalar(carry)
          .addScaledVector(s, way * push)
          .addScaledVector(f, along * push * 0.35)
          .addScaledVector(r.normal, up * (0.18 + 0.95 * tall * Math.sqrt(tall)) * (nose ? 0.78 + 0.5 * soft : 1));
        o.copy(r.pos)
          .addScaledVector(f, along)
          .addScaledVector(s, way * 0.14)
          .addScaledVector(r.vel, -back);
        if (sheet) {
          this.#sheet(o.x, o.y + 0.03, o.z, v, side + 1.4 * t.skid + 0.8 * cut, soft, 0.2 * cut); // a hard stop throws whole slabs
          continue;
        }
        if (nose && R() < 0.65) continue; // ahead of him streaks fly, haze only hangs behind
        this.#puff(
          o.x,
          o.y + 0.04,
          o.z,
          v.x,
          v.y,
          v.z,
          (0.17 + 0.26 * R() * R() + 0.1 * soft) * (0.8 + 0.5 * side) * (nose ? 0.75 : 1),
          0.6 + 0.65 * R() + 0.35 * Math.max(soft, t.skid) * R(),
          (0.28 + 0.32 * R()) * (0.55 + 0.45 * sat(side * 1.5)) * (1 - 0.2 * soft),
        );
      }
    }
    if (live && this.eye) this.#front(r, dt, r.vel.length(), ground);
    // Fly: a thrown puff brakes in the air within half a second, then it only sinks and goes with the wind.
    const still = Math.exp(-2.1 * dt),
      wx = 0.88 * (0.5 + 1.5 * gust),
      wz = -0.48 * (0.5 + 1.5 * gust);
    let last = 0;
    a.crossVectors(UP, sun).normalize();
    b.crossVectors(sun, a);
    const ax = a.dot(r.pos),
      bx = b.dot(r.pos);
    this.dens.fill(0);
    this.deep.fill(0);
    for (let i = 0, k = 0; i < N; i++, k += 4) {
      if (this.life[i] <= 0) {
        this.p[k + 3] = this.q[k] = 0;
        continue;
      }
      this.life[i] -= dt;
      const age = Math.min(1 - this.life[i] / this.span[i], 1),
        old = this.span[i] * age;
      if (this.q[k + 2] >= 1) {
        // Heavy: hardly any brake, a true arc, and the snow takes it back.
        const slow = 1 - 0.7 * dt;
        this.w[k] *= slow;
        this.w[k + 2] *= slow;
        this.w[k + 1] -= 9 * dt;
        for (let j = 0; j < 3; j++) this.p[k + j] += this.w[k + j] * dt;
        const wide = this.size[i] * (1 + 1.8 * old),
          up = this.p[k + 1] - ground.height(this.p[k], this.p[k + 2]);
        if (up < -0.05) this.life[i] = 0;
        this.p[k + 3] = wide;
        this.w[k + 3] = up;
        this.q[k] = this.thick[i] * Math.min(old * 40, 1) * Math.min((1 - age) * 3, 1);
        this.q[k + 1] = age;
        last = i + 1;
        const c = this.#field(k, ax, bx);
        if (c >= 0) {
          const m = 0.24 * this.q[k] * Math.min(wide * wide * 2, 1);
          this.dens[c] += m;
          this.deep[c] += m * (this.p[k] * sun.x + this.p[k + 1] * sun.y + this.p[k + 2] * sun.z);
        }
        continue;
      }
      this.w[k] = wx + (this.w[k] - wx) * still;
      this.w[k + 1] = -0.55 + (this.w[k + 1] + 0.55) * still - 2.6 * dt * Math.exp(-1.6 * old);
      this.w[k + 2] = wz + (this.w[k + 2] - wz) * still;
      this.p[k] += this.w[k] * dt;
      this.p[k + 1] += this.w[k + 1] * dt;
      this.p[k + 2] += this.w[k + 2] * dt;
      const wide = this.size[i] * (1 + 2.7 * (1 - Math.exp(-1.9 * old))) + 0.12 * old,
        y = ground.height(this.p[k], this.p[k + 2]);
      if (this.p[k + 1] < y + 0.1 * wide) {
        this.p[k + 1] = y + 0.1 * wide;
        if (this.w[k + 1] < 0) this.w[k + 1] = 0;
      }
      this.p[k + 3] = wide;
      this.w[k + 3] = this.p[k + 1] - y;
      const thick = Math.max(this.thick[i] * ramp(old, 0, 0.32) * (1.04 - age) ** 1.15 - 0.025, 0); // the last, thinnest and widest part is not worth its price
      this.q[k] = thick;
      this.q[k + 1] = age;
      if (thick <= 0 && age > 0.3) {
        this.p[k + 3] = 0;
        continue;
      }
      last = i + 1;
      const c = this.#field(k, ax, bx);
      if (c >= 0) {
        const m = thick * Math.min(wide * wide, 1);
        this.dens[c] += m;
        this.deep[c] += m * (this.p[k] * sun.x + this.p[k + 1] * sun.y + this.p[k + 2] * sun.z);
      }
    }
    // What lies behind other puffs, seen from the sun, stands in their shade.
    const [P, Q, W] = this.seen;
    let n = 0;
    for (let i = 0, k = 0; i < last; i++, k += 4) {
      if (!this.p[k + 3] || !this.q[k]) continue;
      const c = this.#field(k, ax, bx);
      let open = 1;
      if (c >= 0 && this.dens[c] > 0) {
        const mine = this.p[k] * sun.x + this.p[k + 1] * sun.y + this.p[k + 2] * sun.z,
          behind = sat(0.5 + (this.deep[c] / this.dens[c] - mine) * 1.3);
        open = Math.exp(-0.75 * this.dens[c] * behind);
      }
      const was = this.q[k + 1] * this.span[i] < 0.05 ? open : this.q[k + 3];
      this.q[k + 3] = was + (open - was) * Math.min(1, 9 * dt); // no jumps in the light
      for (let j = 0; j < 4; j++, n++) {
        P[n] = this.p[k + j];
        Q[n] = this.q[k + j];
        W[n] = this.w[k + j];
      }
    }
    this.mesh.count = this.shade.count = n / 4;
    this.mesh.visible = this.shade.visible = n > 0; // nothing in the air costs nothing
    if (n)
      for (const x of this.A) {
        x.clearUpdateRanges();
        x.addUpdateRange(0, n); // only what flies goes to the graphics chip
        x.needsUpdate = true;
      }
  }
  #field(k, ax, bx) {
    const p = this.p,
      x = Math.floor((a.x * p[k] + a.y * p[k + 1] + a.z * p[k + 2] - ax) / CELL + G / 2),
      y = Math.floor((b.x * p[k] + b.y * p[k + 1] + b.z * p[k + 2] - bx) / CELL + G / 2);
    return x < 0 || y < 0 || x >= G || y >= G ? -1 : y * G + x;
  }
}
