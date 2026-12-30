import { squeeze } from './wobble/look.js';
import { speck } from './wobble/glare.js';
import * as THREE from 'three/webgpu';
import {
  abs,
  texture,
  textureStore,
  instanceIndex,
  uvec2,
  ivec2,
  select,
  mix,
  vec2,
  floor,
  fract,
  sin,
  step,
  pow,
  max,
  pass,
  mrt,
  output,
  velocity,
  vec3,
  vec4,
  positionWorld,
  cameraPosition,
  normalize,
  dot,
  smoothstep,
  Fn,
  If,
  float,
  min,
  screenUV,
  renderOutput,
  screenCoordinate,
  uniform,
} from 'three/tsl';
import { graphics, handheld, maps, SHARP } from './graphics.js';
import { Pace } from './pace.js';
import { leaveIslands } from './snow/islands.js';
import { digOut, moveIn, plan } from './resort/halls.js';
import { park } from './resort/park.js';
import { taau } from './taau.js';
import { Looks, looks as looking } from './looks.js';
import { glow } from './glow.js';
import { DayTime } from './daytime.js';
import { Ground } from './ground.js';
import { Sky } from './sky.js';
import { inSlices } from './slices.js';
import { oneSend } from './onesend.js';
import { lean } from './lean.js';
import { finer } from './finer.js';
import { Weather, days, dayNames, EVERYDAY } from './weather.js';
import { Clouds } from './clouds/clouds.js';
import { TerrainView } from './terrain-view.js';
import { Tracks } from './tracks.js';
import { attachReplay } from './replay/index.js';
import { Between } from './between.js';
import { lens, through } from './replay/lens.js';
import { Play } from './play.js';
import { Sound } from './sound.js';
import { UI } from './ui.js';
import { settings } from './settings.js';
import { page } from './ui/pages.js';
import { showFps } from './ui/fps.js';
import { follow } from './ui/choices.js';
import { Ghosts } from './ghost/ghosts.js';
import { Resort, whereabouts } from './resort.js';
import { People } from './people/people.js';
import { villageMaps } from './people/town.js';
import { Spray } from './spray.js';
import { Snowfall } from './snowfall.js';
import { Wake } from './wake.js';
import { Powder } from './snow/powder.js';
import { Camera } from './snowlight/camera.js';
import { lightNew } from './snowlight/on.js';
import { fromSnow } from './figure.js';
import { StoneField } from './stone-field.js';
import { Stones } from './stones.js';
import { bring } from './bring.js';
import { bin, json, mapFiles } from './maps.js';
import { address, mountain } from './mountain.js';
import { start, title } from './lay.js';
import * as opening from './opening/opening.js';
import { part } from './load.js';
import { warm } from './warm.js';
import { rehearse } from './rehearse.js';
import { ahead } from './ahead.js';
import { chip as able } from './wobble/job.js';
import { early } from './programs.js';
import { begin, done } from './kept.js';
import { inside, under } from './snow/ways.js';
import { SnowState } from './snow/state.js';

const q = new URLSearchParams(location.search),
  none = new ArrayBuffer(0);
let files = mapFiles();
// The maps come in (src/maps.js), and meanwhile the graphics chip begins: it can make programs beside all else.
// The ground reads many maps: about 30 textures, and a few more with the ridden snow of film replays. The M3 Pro allows 48.
const wobble = q.get('wobble') !== '0' && !location.pathname.includes('oldsnow'); // the snow of wobble-fx (src/wobble/); ?wobble=0: the game's own, to compare
const chip = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null),
  textures = Math.max(24, Math.min(chip?.limits.maxSampledTexturesPerShaderStage ?? 24, wobble ? 48 : 40)),
  most = (name, want) => Math.min(want, chip?.limits[name] ?? want); // a phone's chip may allow less: asked for more than it has, it gives nothing at all
const renderer = new THREE.WebGPURenderer({
  antialias: false,
  depth: false, // only the finished picture is drawn there
  reversedDepthBuffer: true,
  powerPreference: 'high-performance',
  requiredLimits: { maxTextureDimension2D: most('maxTextureDimension2D', 16384), maxBufferSize: most('maxBufferSize', 1 << 30), maxSampledTexturesPerShaderStage: textures, maxComputeWorkgroupStorageSize: Math.min(chip?.limits.maxComputeWorkgroupStorageSize ?? 16384, 32768) },
});
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 0.5;
await renderer.init();
graphics.slim = renderer.hasFeature('texture-formats-tier1');
able.smooth = renderer.hasFeature('float32-filterable');
renderer.backend.device.lost.then(({ reason }) => reason !== 'destroyed' && !q.has('test') && opening.lost());
inSlices(renderer.backend.device);
oneSend(renderer.backend.device, +q.get('pieces') || (handheld ? 12 : Infinity)); // ?pieces=12: as on a phone
// A phone's chip is slow where many points share a memory of their own: there the smoothing does the same sums without (src/smooth-plain.js). ?smooth=plain, plain6, plainstep on a computer, squares on a phone.
const smoothly = q.get('smooth') ?? (handheld ? 'plain' : 'squares'), fourLooks = (looking.many = q.get('aa') !== '0' && !smoothly.startsWith('plain')); // edges as exact as if the scene were painted in all dots (src/looks.js)
lean(renderer);
finer(renderer);
// What the last start asked of the chip, asked again now (src/programs.js). ?kept=0 without, to compare; the checks look at every program and go without, unless they say ?kept=1.
const keeps = q.get('kept') !== '0' && (!q.has('test') || q.has('kept')),
  sort = maps + (fourLooks ? '' : 'p'), // the size of the maps and the looks a point are what most programs differ by: with the wrong list a phone made a hundred of them for nobody
  programs = keeps ? early(renderer.backend.device, await begin(sort)) : null;
const newSnow = wobble ? await ahead(renderer, (await import('./wobble/game.js')).WobbleSnow) : location.pathname.includes('oldsnow') ? null : new (await import('./grain/game.js')).GameSnow(renderer); // oldsnow.html: the drawn snow from before, to compare
let [meta, h, c, far, peak, cover, tiles, rock10, stone, crags, cragIdx, bv, bi, bb, tr, tc, ln, rd, st, ss, resortData, ways, thingData] =
  await files;
files = null; // it would hold on to all of them
programs?.rest();
opening.step('world');
const walls = // ?walls=0: without, to compare
  q.get('walls') !== '0' &&
  (await json('walls.json', { optional: true })
    .then(index => {
      if (!index) return null;
      const files = index.starts.map((_, i) => part(`${mountain.maps.at}walls${i}.bin`));
      return [
        index,
        (from, to) => {
          const i = index.starts.findLastIndex(s => s <= from),
            o = index.starts[i];
          return files[i](from - o, to - o); // a square never lies in two files
        },
      ];
    })
    .catch(() => null));
const ground = new Ground(meta, new Float32Array(h), new Uint8Array(c)),
  stoneField = new StoneField(q.get('stones') === '0' ? none : (st ?? none), ss, meta, mountain.maps.stones); // ?stones=0: without, to compare
stoneField.carve(ground); // before anything reads the ground
stoneField.claim(ground, new Uint8Array(crags), new Uint8Array(cragIdx));
leaveIslands(ground, resortData); // no groomer gets close to a pylon
const { halls, none: hallless } =
  q.get('halls') === '0' ? { halls: [], none: [] } : plan(resortData.lifts, new Float32Array(bv), ground, resortData.gone); // ?halls=0: closed stations as before, to compare
digOut(halls, ground);
moveIn(halls);
if (q.get('park') !== '0') park(ground); // ?park=0: the mounds as the survey rounded them, to compare
ground.pack(mountain.maps.base).around(new Uint16Array(peak), mountain.maps); // from here on two bytes a height
h = null;
document.body.append(renderer.domElement);
const SHUTTER = 1 / 1000, // seconds: whatever flies is a dot in the picture, not a streak
  shutter = uniform(0.5),
  balance = uniform(new THREE.Color(1, 1, 1));
const scene = new THREE.Scene(),
  cam = new THREE.PerspectiveCamera(60, 1, 0.1, 90000);
const CLOUD = 9, // metres each way that the shadow of flying snow reaches
  cloudScene = new THREE.Scene();
const tracks = new Tracks(!wobble), // the snow of wobble-fx keeps every track itself, also in films
  caster = new THREE.RenderTarget(1024, 1024, {
    depthBuffer: false,
    magFilter: THREE.LinearFilter,
    minFilter: THREE.LinearMipmapLinearFilter,
    generateMipmaps: true,
  });
caster.texture.mipmaps = Array(6).fill(null); // the whole picture and five smaller ones: nobody reads a coarser one (src/terrain-view.js), and each is a pass of its own in every picture
if (wobble) tracks.wobble = newSnow;
if (newSnow && !wobble && !q.has('oldtrack')) tracks.snow = newSnow; // the ground shows what this snow does, instead of drawing a trail
if (newSnow && !wobble) tracks.close = new (await import('./grain/close.js')).CloseSnow(tracks);
if (newSnow && q.get('hands') !== '0') tracks.worked = new (await import('./handsnow/worked.js')).WorkedSnow(ground, wobble ? '-drifts' : '', wobble ? newSnow.onFoot(ground).wild : undefined); // snow that hands have shaped (?hands=0: without, to measure what it costs); each look keeps its own in the browser's store, because the drifts of the new one lie at other heights; what was shaped before comes along (`risen` in keep.js)
const day = new DayTime(+(q.get('hour') ?? (wobble ? 15 : 10.5))), // it begins in the low sun of the afternoon: every mound and track has a light and a dark side
 
  sky = new Sky().at(day.hour),
  terrain = new TerrainView(
    cam,
    meta,
    ground,
    {
      far: new Uint16Array(far),
      peak: new Uint16Array(peak),
      cover: new Uint8Array(cover),
      tiles,
      rock10: new Uint8Array(rock10),
      stone: new Uint8Array(stone),
      crags: new Uint8Array(crags),
      cragIdx: new Uint8Array(cragIdx),
      walls,
    },
    sky,
    tracks,
    caster.texture,
    under(ln, ways, meta),
    new Uint8Array(rd),
  );
const village = q.get('people') !== '0' && q.get('village') !== '0' ? await villageMaps(new Uint8Array(rd), ground) : null; // ?village=0: only the people on the runs
far = peak = rock10 = stone = crags = cragIdx = rd = ways = null; // the graphics chip has them now, see handOver in terrain-view.js
if (q.get('snow') !== '0') terrain.snowDay.clock = day; // ?snow=0: untouched as before the lifts open, to compare
const weather = (terrain.weather = new Weather(terrain, sky));
scene.add(terrain.floor, terrain.sheet, weather.mesh);
const CLOUD_SPAN = 17,
  CN = maps ? 2048 : 1024,
  cloudMap = new THREE.StorageTexture(CN, CN);
Object.assign(cloudMap, {
  type: THREE.HalfFloatType,
  magFilter: THREE.LinearFilter,
  minFilter: THREE.LinearFilter,
  generateMipmaps: false,
  wrapS: THREE.MirroredRepeatWrapping,
  wrapT: THREE.MirroredRepeatWrapping,
});
renderer.compute(
  Fn(() => {
    const id = uvec2(instanceIndex.mod(CN), instanceIndex.div(CN)),
      at = vec2(id).add(0.5).div(CN).sub(0.5).mul(CLOUD_SPAN).toVar();
    const nz = (v, z) => terrain.noiseAt(vec3(v, z)),
      p = at.mul(1.3),
      w1 = nz(p.mul(0.8), 2).sub(0.5),
      w2 = nz(p.mul(0.8).add(9), 5).sub(0.5),
      c0 = p.add(vec2(w1, w2).mul(0.42)),
      fib = vec2(c0.x.mul(0.83).add(c0.y.mul(0.56)), c0.y.mul(0.83).sub(c0.x.mul(0.56)).mul(1.75));
    const veil = nz(fib.mul(0.9), 7)
      .mul(0.46)
      .add(nz(fib.mul(2.1).add(w1.mul(2)), 3).mul(0.25))
      .add(nz(fib.mul(4.7).add(w2.mul(3)), 11).mul(0.14))
      .add(nz(fib.mul(10.3), 13).mul(0.09))
      .add(nz(fib.mul(23), 17).mul(0.06));
    const body = smoothstep(0.52, 0.86, veil.add(nz(p.mul(0.33), 19).sub(0.5).mul(0.42)));
    // The heavy deck: heaped cloud with torn edges, open in places so the sun still finds the snow.
    const q0 = p.mul(1.15).add(31).add(vec2(w2, w1).mul(0.55)),
      heap = (k, z) => abs(nz(q0.mul(k), z).mul(2).sub(1)).oneMinus(),
      pile = nz(q0.mul(0.62), 23)
        .mul(0.4)
        .add(nz(q0.mul(1.5), 29).mul(0.2))
        .add(heap(3.1, 31).mul(0.17))
        .add(heap(7.3, 37).mul(0.11))
        .add(heap(17, 41).mul(0.07))
        .add(heap(39, 43).mul(0.04))
        .sub(0.03),
      room = nz(p.mul(0.21).add(4), 47).sub(0.5).mul(0.55);
    const deck = smoothstep(0.5, 0.88, pile.add(room)),
      shade = smoothstep(
        0.44,
        0.66,
        nz(q0.mul(0.62), 23)
          .mul(0.7)
          .add(nz(q0.mul(1.5), 29).mul(0.3))
          .add(room),
      );
    // Combed ice cloud: long fibres that fan out from one corner of the sky.
    const curl = k => vec2(nz(p.mul(k), 73).sub(0.5), nz(p.mul(k).add(19), 79).sub(0.5)),
      comb = p.add(curl(0.9).mul(0.75)).add(curl(2.7).mul(0.26)).add(curl(7.5).mul(0.085)).add(curl(19).mul(0.03)),
      along = vec2(comb.x.mul(0.83).add(comb.y.mul(0.56)).mul(0.62), comb.y.mul(0.83).sub(comb.x.mul(0.56)).mul(1.9)),
      fibre = nz(along.mul(0.8), 53)
        .mul(0.44)
        .add(nz(along.mul(1.9), 59).mul(0.26))
        .add(nz(along.mul(4.3), 61).mul(0.16))
        .add(nz(along.mul(9.7), 67).mul(0.09))
        .add(nz(along.mul(21), 71).mul(0.05));
    textureStore(cloudMap, id, vec4(body, deck, shade, smoothstep(0.24, 0.76, fibre))).toWriteOnly();
  })().compute(CN * CN),
);
terrain.cloudTex = cloudMap;
const dome = new THREE.Mesh(
  new THREE.SphereGeometry(80000, 48, 24),
  new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, fog: false, depthWrite: false }),
);
dome.material.colorNode = Fn(() => {
  const d = normalize(positionWorld.sub(cameraPosition)),
    s = dot(d, sky.uSun);
  const m = dot(d, sky.uMoon),
    up = d.y.max(0),
    base = weather.deep(terrain.skyAt(d), d);
  // Stars on a fixed celestial grid, a soft moon, and thin high cloud that catches the last light.
  const cell = floor(d.mul(260)),
    r = fract(sin(dot(cell, vec3(127.1, 311.7, 74.7))).mul(43758.5453)),
    off = fract(d.mul(260)).sub(0.5).length(),
    star = step(0.9935, r)
      .mul(smoothstep(0.42, 0.05, off))
      .mul(r.sub(0.9935).max(0).mul(154).pow(6).mul(0.16).add(0.008));
  const cq = d.xz.div(up.add(0.12)).div(CLOUD_SPAN).add(0.5),
    film = texture(cloudMap, cq).level(0).toVar(),
    body = film.r;
  // The deck is lit through its own depth: silver where it is thin towards the sun, slate underneath where it is thick.
  const deckAt = v => texture(cloudMap, v).level(0).g,
    to = sky.uSun.xz.div(sky.uSun.y.max(0.1).add(0.12)).div(CLOUD_SPAN).add(0.5).sub(cq),
    step1 = to.div(to.length().max(1e-4)).mul(0.012),
    thick = deckAt(cq.add(step1))
      .mul(0.6)
      .add(deckAt(cq.add(step1.mul(2.6))).mul(0.4))
      .add(film.g.mul(0.35)),
    through = thick.mul(-3.1).exp(),
    veiled = film.g
      .mul(smoothstep(0.03, 0.17, up))
      .mul(0.94)
      .mul(weather.high)
      .toVar();
  const cloud = body
      .mul(smoothstep(0.02, 0.26, up))
      .mul(0.72)
      .mul(weather.high),
    glow = pow(max(s, 0), 12)
      .mul(0.5)
      .add(pow(max(s, 0), 180).mul(1.6))
      .add(0.34);
  // White cloud, neutral grey underneath: droplets throw every colour alike. Orange sunlight alone, laid thinly over blue, came out mauve (reference film
  // 166 188 202 of 255, ours 86 113 153). Near sunrise and sunset it keeps its colour.
  const own = sky.uSunColor.mul(glow).add(terrain.ambient.mul(0.75)).toVar(),
    white = vec3(1, 1.01, 1).mul(dot(own, vec3(0.3, 0.55, 0.15))).mul(smoothstep(0.55, 1, body).mul(-0.5).add(2.1)), // the thickest parts are greyer underneath
    lit = mix(own, white, smoothstep(0.04, 0.2, sky.uSun.y)),
    clear = base
      .add(
        vec3(0.85, 0.92, 1)
          .mul(star)
          .mul(sky.uStars)
          .mul(smoothstep(0, 0.2, up)),
      )
      .add(
        vec3(0.9, 0.95, 1)
          .mul(
            smoothstep(0.99996, 0.999975, m)
              .mul(0.35)
              .add(pow(max(m, 0), 900).mul(0.008)),
          )
          .mul(sky.uNight),
      );
  const heavy = sky.uSunColor
    .mul(through.mul(pow(max(s, 0), 6).mul(0.95).add(0.34)).add(pow(max(s, 0), 40).mul(through).mul(1.4)))
    .add(terrain.ambient.mul(mix(float(0.5), float(0.86), through)));
  const whole = () => {
  const usual = mix(mix(clear, lit, cloud), mix(heavy, base, smoothstep(0.3, 0.03, up).mul(0.55)), veiled).add(
    veiled
      .mul(0.93)
      .oneMinus()
      .mul(
        sky.uSunColor.mul(
          smoothstep(0.999962, 0.999976, dot(d, sky.uSun))
            .mul(60)
            .add(pow(max(dot(d, sky.uSun), 0), 700).mul(0.55))
            .add(pow(max(dot(d, sky.uSun), 0), 60).mul(0.07)),
        ),
      ),
  );
  // Air and thin cloud throw most light forwards: round the sun the whole sky lights up, wide and soft, and warmer the lower it stands.
  const near = max(s, 0),
    log = near.max(1e-6).log2().toVar(), // one logarithm for all these powers
    raised = k => log.mul(k).exp2(),
    halo = sky.uSunColor
      .mul(raised(7).mul(0.035).add(raised(34).mul(0.12)).add(raised(220).mul(0.8)).add(raised(1800).mul(4)))
      .mul(weather.glow)
      .mul(veiled.mul(film.b.mul(0.5).add(0.25)).oneMinus());
  // Free riding: a camera never shows the sun as a neat small dot. In the reference film the sky is pure white out to 4.5 degrees from it, 234 of 255 at 9 and 210 at 19.
  const burnt = sky.uSunColor
    .mul(vec3(1.16, 1, 0.6))
    .mul(raised(420).mul(8).add(raised(60).mul(0.45)).add(raised(14).mul(0.07)))
    .mul(terrain.snowDay.life)
    .mul(weather.snowing.oneMinus());
  return weather.heaven(d, base, cloudMap, usual.mul(raised(10).mul(weather.glow).mul(veiled).mul(1.2).add(1)).add(halo)).add(burnt);
  };
  if (!wobble) return whole();
  const seen1 = newSnow.dome(d).add(vec3(0.85, 0.92, 1).mul(star).mul(sky.uStars).mul(newSnow.night).mul(smoothstep(0, 0.2, up))).toVar();
  If(terrain.snowDay.filmed.greaterThan(0), () => void seen1.assign(whole())); // a real film has its own sky
  return seen1;
})();
dome.material.mrtNode = mrt({ velocity: terrain.velocity(positionWorld) });
dome.frustumCulled = false;
dome.renderOrder = 1;
scene.add(dome);
terrain.light(sky, renderer, true);
const resort = new Resort(terrain, ground, {
  bv: new Float32Array(bv),
  bi: new Uint32Array(bi),
  boxes: new Float32Array(bb),
  trees: new Float32Array(tr),
  cells: new Uint32Array(tc),
  resort: resortData,
  things: thingData,
  halls: { halls, none: hallless },
  queue: q.get('queue') !== '0', // ?queue=0: nobody waits at the lifts, no gates, no signs
});
scene.add(resort.group);
const stones = new Stones(terrain, ground, stoneField, new Uint8Array(cover));
cover = null;
scene.add(stones.group);
if (stones.casters) {
  resort.group.add(...stones.casters);
  resort.casters = [stones];
}
if (terrain.walls) {
  resort.group.add(...terrain.walls.shades(terrain.castDepth));
  (resort.casters ??= []).push(terrain.walls);
}
const play = new Play(ground, tracks, cam, renderer.domElement, resort),
  spray = new Spray(terrain),
  wake = new Wake(terrain),
  powder = new Powder(terrain);
const dice = n => (q.has('test') ? () => (n = (n * 16807) % 2147483647) / 2147483647 : Math.random);
// The other people on the runs and in the village (src/people/). ?people=0 without them, ?people=400 more of them. Films show who was really there: nobody.
if (q.get('people') !== '0') resort.people = new People(await bring('/people/people.bin'), { terrain, ground, resort, cam, day, play, many: +(q.get('people') ?? 300), rnd: dice(7), village, dice: dice(11) });
play.stones = stones; // what the board and the shins can hit
scene.add(play.figure.root, wake.mesh, spray.mesh, powder.mesh, powder.glass);
cloudScene.add(powder.shade);
tracks.worked?.join(terrain, renderer);
play.hands.join(terrain, resort.forest); // snow he takes in his hands (src/handsnow/)
play.hands.hit = (point, normal, speed, size) =>
  spray.throwUp({ point, normal, speed: speed * 0.35, force: 3200 * size * Math.min(speed / 12, 1.4), material: 'powder' }, play.hands.still, 0.7);
scene.add(play.hands.group, play.hands.sample, play.hands.crumbs.mesh);
const sunLight = new THREE.DirectionalLight(sky.keyColor, 3.1),
  fill = new THREE.HemisphereLight(sky.ambient, new THREE.Color(), 3.1);
// Eyes open up inside a shadow and close down on a bright face. Probes ask the real terrain what is lit ahead.
const camWas = new THREE.Vector3();
const eye = { gain: 1, goal: 1, i: 0, lit: new Float32Array(9).fill(1), sun: new Float32Array(9).fill(0.3), falls: 0.3, n: new THREE.Vector3() }; // falls: how squarely the sun meets the snow before him, 0 where none reaches it
let onRider = 1,
  snowBack = 0.2;
shadeRider.up = new THREE.Vector3();
function shadeRider(dt) {
  const p = play.at;
  shadeRider.n = ((shadeRider.n ?? 0) + 1) % 3;
  if (!shadeRider.n) shadeRider.lit = ground.sunny(p.x, p.y + 1, p.z, sky.key);
  onRider += ((shadeRider.lit ?? 1) - onRider) * (1 - Math.exp(-dt * 9));
  sunLight.intensity = 3.1 * onRider * clouds.through(dt);
  // Snow in the sun throws nine tenths of its light back up at him, by how it lies to the sun. With a fixed small share his side away from the sun went black.
  const n = ground.normal(p.x, p.z, shadeRider.up),
    back = 0.9 * Math.max(n.dot(sky.key), 0) * (0.25 + 0.75 * onRider);
  snowBack += (Math.min(back, 0.7) - snowBack) * (1 - Math.exp(-dt * 3));
  fromSnow.value.setRGB(0.95, 1, 1.1).multiplyScalar(snowBack * 0.85).multiply(sunLight.color); // his own shadow lies on some of it
}
function probe() {
  const i = (eye.i = (eye.i + 1) % 9),
    d = play.dir,
    a = Math.atan2(d.x, -d.z) + ((i % 3) - 1) * 0.5,
    r = [6, 45, 170][Math.floor(i / 3)],
    x = cam.position.x + Math.sin(a) * r,
    z = cam.position.z - Math.cos(a) * r,
    open = ground.sunny(x, ground.height(x, z) + 1, z, sky.key, 12);
  eye.lit[i] = open * (0.5 + 0.5 * clouds.here);
  eye.sun[i] = eye.lit[i] * Math.max(0, ground.normal(x, z, eye.n).dot(sky.key));
  let s = 0;
  eye.falls = 0;
  eye.lit.forEach((v, n) => {
    s += (v * [1.4, 1.2, 0.7][Math.floor(n / 3)]) / 9.9;
    eye.falls += (eye.sun[n] * [1.4, 1.2, 0.7][Math.floor(n / 3)]) / 9.9;
  });
  eye.goal = 1 + (1 - s) * 1.1 * (1 - sky.night) * THREE.MathUtils.smoothstep(sky.elevation, -4, 1); // a camera filled with shaded snow still shows it light: the film keeps snow at 160 to 200 of 255
}
/** Set down somewhere else, not flown there: his eye has the light of that place at once, or it glides through the first seconds. */
const cut = { at: new THREE.Vector3(1e9, 0, 0), now: false };
function settle(dt) {
  cut.now = !ui.sight.on && cam.position.distanceToSquared(cut.at) > 30 * 30;
  cut.at.copy(cam.position);
  for (let i = cut.now ? 9 : 1; i > 0; i--) probe();
  eye.gain = cut.now ? eye.goal : eye.gain + (eye.goal - eye.gain) * (1 - Math.exp(-dt * 0.9));
}
let skyWas = null;
let camera = null, // the one of ?light=new, below
  films = null;
function relight(all) {
  // The sun creeps: four times a second is enough, unless the sky is being turned or the weather changes.
  const now = [day.hour, sky.date, sky.veil, sky.fill, sky.pure, sky.warmth, sky.skylight, sky.white, sky.grey],
    fresh = all || !skyWas || Math.abs(now[0] - skyWas[0]) > 0.25 / 3600 || now.some((v, i) => i && v !== skyWas[i]);
  if (fresh) sky.at((skyWas = now)[0]);
  terrain.light(sky, renderer, all, day.held !== 0, fresh);
  renderer.toneMappingExposure = sky.exposure * eye.gain * (1 + 0.04 * Math.min(1, Math.max(0, (sky.elevation - 2) / 12)));
  camera?.meter({ sky, gain: eye.gain, film: films?.player });
  {
    const k = sky.keyColor,
      m = Math.max(k.r * 0.3 + k.g * 0.59 + k.b * 0.11, 1e-6),
      day1 = Math.min(1, Math.max(0, (sky.elevation - 1) / 12)),
      a = 0.22 + 0.6 * day1,
      late = THREE.MathUtils.smoothstep(sky.night, 0.35, 1);
    // Before sunrise there is no sunlight to go by: the camera stays open and a little cool, as snow in the blue hour looks.
    const up = THREE.MathUtils.smoothstep(sky.elevation, -1, 1.5),
      blue = [1.06, 1.34, 1.44];
    balance.value.setRGB(
      ...[k.r, k.g, k.b].map((c, i) => ((late ? blue[i] + (1 - blue[i]) * late : blue[i]) + (Math.min(Math.max((c / m) ** -a, 0.82), 1.35) - blue[i]) * up)),
    );
  }
  sunLight.color.copy(sky.snowSun).multiplyScalar(terrain.passing.value);
  fill.color.copy(sky.ambient).multiplyScalar(terrain.passing.value);
  fill.groundColor.setRGB(0.95, 1, 1.1).multiplyScalar(lightNew ? snowBack : 0.2).multiply(sunLight.color).add(new THREE.Color().copy(fill.color).multiplyScalar(0.4));
}
relight(true);
scene.add(sunLight, sunLight.target, fill);
// The rider's silhouette seen from the sun, dropped onto the snow as a shadow.
const sunCam = new THREE.OrthographicCamera(-2.5, 2.5, 2.5, -2.5, 0.1, 40),
  cloudCam = new THREE.OrthographicCamera(-CLOUD, CLOUD, CLOUD, -CLOUD, 0.1, 80),
  ink = new THREE.MeshBasicNodeMaterial({ color: 0xff0000, side: THREE.DoubleSide, fog: false }),
  shadowScene = new THREE.Scene(),
  bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 1, 0, 0, 0, 0, 1);
shadowScene.background = new THREE.Color(0);
shadowScene.overrideMaterial = ink;
const nose = new THREE.Vector3();
function castShadow() {
  const p = play.at;
  sunCam.position.copy(p).addScaledVector(sky.key, 20);
  sunCam.position.y += 0.9;
  sunCam.lookAt(p.x, p.y + 0.9, p.z);
  sunCam.updateMatrixWorld();
  terrain.shadowMat.value.copy(bias).multiply(sunCam.projectionMatrix).multiply(sunCam.matrixWorldInverse);
  shadowScene.add(play.figure.root, play.hands.group);
  renderer.setRenderTarget(caster);
  caster.texture.mipmapsAutoUpdate = !powder.shade.visible; // the smaller ones only once, when all of it is drawn
  renderer.render(shadowScene, sunCam);
  // Flying powder shades the snow too: a wider look from the sun, kept in the green of the same picture (src/snow/powder.js).
  if (powder.shade.visible) {
    cloudCam.position.copy(p).addScaledVector(sky.key, 40);
    cloudCam.lookAt(p);
    cloudCam.updateMatrixWorld();
    terrain.cloudMat.value.copy(bias).multiply(cloudCam.projectionMatrix).multiply(cloudCam.matrixWorldInverse);
    renderer.autoClear = false;
    caster.texture.mipmapsAutoUpdate = true;
    renderer.render(cloudScene, cloudCam);
    renderer.autoClear = true;
  } else terrain.cloudMat.value.makeScale(0, 0, 0).setPosition(9, 9, 9); // nothing in the air: the snow need not look
  renderer.setRenderTarget(null);
  scene.add(play.figure.root, play.hands.group);
  sunLight.position.copy(p).addScaledVector(sky.key, 50);
  sunLight.target.position.copy(p);
  terrain.rider.value.set(p.x, p.z);
  const L = sky.key,
    went = terrain.riderWent.value.set(p.x, p.y + 1.9, p.z).sub(terrain.riderEye.value),
    eye = terrain.riderEye.value.set(p.x, p.y + 1.9, p.z);
  if (went.lengthSq() > 25) went.set(0, 0, 0); // set down somewhere else
  let reach = 200;
  for (let t = 1; t < 200; t += Math.max(0.5, t * 0.05))
    if (ground.height(eye.x - L.x * t, eye.z - L.z * t) > eye.y - L.y * t) {
      reach = t;
      break;
    }
  terrain.riderReach.value = reach;
  const r = play.rider;
  terrain.rides.value = r.sink != null ? 1 : 0;
  if (r.sink != null && r.grounded && !play.falling && !play.walking && !play.ride) {
    r.nose(nose).setY(0).normalize();
    terrain.board.value.set(r.pos.x, r.pos.z, nose.x, nose.z);
  } else terrain.board.value.set(0, 0, 0, 0);
}

// How hard the last blow was, 0..1: the picture pales and closes in a little, and opens again as the legs come back.
const ache = uniform(0);
const tick = uniform(0),
  pipeline = new THREE.RenderPipeline(renderer),
  view = pass(scene, cam, { stencilBuffer: true, samples: fourLooks ? 4 : 0 });
// Spray, blown snow and clouds write "no motion of my own" with no weight. three.js does not blend extra outputs unless told to: without this every flake
// wiped out the motion of the mountain behind it, and the smoothing tore the distance to shreds while riding.
view.setMRT(mrt({ output, velocity }).setBlendMode('velocity', new THREE.BlendMode(THREE.MaterialBlending)));
view.getTexture('velocity').format = THREE.RGFormat; // two numbers are kept of it; the fourth only says how much a thing covers what lies behind
// The last step of the picture is drawn at every point the screen has (2 on this Mac), and so is what the smoothing knows; the scene itself is painted in half as many each way, and each picture fills in others.
// Otherwise the browser stretches the finished picture, and that is soft.
// How much of that a weaker machine gets: `SHARP` in src/graphics.js.
let fine = SHARP[graphics.get('sharp')];
const size = { canvas: Math.min(fine.canvas, newSnow ? 2 : 1.5), smooth: fine.smooth, scene: +(q.get('scale') ?? fine.steps[fine.first]), share: 1 };
const sharpness = s => {
  size.scene = s;
  view.setResolutionScale(s * size.share);
  terrain.shape.setResolutionScale(s * size.share);
  terrain.finer = Math.min((s * size.share) / (size.grow ?? size.share), 1); // the ground is read as finely as the finished picture shows it
};
sharpness(size.scene);
const looks = fourLooks ? new Looks(renderer, view, terrain.viewProj, terrain.prevViewProj) : null, depthOf = looks ? looks.depth : view.getTextureNode('depth'); // one look a point, for everybody but the smoothing
view.deep = looks ? looks.flat.depthTexture : view.getTexture('depth');
const aa =
  q.get('aa') === '0'
    ? view.getTextureNode('output')
    : taau(view.getTextureNode('output'), depthOf, view.getTextureNode('velocity'), cam);
aa.looks = looks;
aa.shades = terrain.shades.target.texture;
aa.lit = () => [terrain.sunColor.value, terrain.ambient.value];
if (aa.rests && smoothly.startsWith('plain')) aa.plain = { draw: !smoothly.includes('step'), six: smoothly.includes('6') };
if (newSnow) {
  newSnow.join({ terrain, play, cam, sky, view, aa, ground, shutter, clear: () => clouds.here, lit: () => onRider * clouds.here, falls: () => eye.falls, cut: () => cut.now });
  aa.then = () => newSnow.air();
  if (wobble && aa.rests && q.get('rest') !== '0') terrain.resting(aa); // half the ground rests in every picture
}
// Real clouds, on days that ask for them.
const clouds = (weather.clouds = new Clouds({ renderer, terrain, cam, sky, depth: terrain.shape.getTextureNode('depth') }));
scene.add(clouds.group);
const snowfall = new Snowfall({ renderer, terrain, weather, cam, resort, shutter, balance, sky, depth: depthOf });
const snowState = q.get('snow') === '0' ? null : new SnowState({ ground, traffic: terrain.snowDay.traffic, houses: resort.boxes, near: (x, z) => inside(terrain.snowDay.lanes.numbers, meta, x, z) });
if (wobble) newSnow.flakes.rooms = () => snowfall.inside(cam.position, play.ride);
window.addEventListener('open-snow-start', () => snowState?.begin(weather.day), { once: true });
// How high the eye is over the ground decides how much of a snowy day it sees: beside him all of it, from above enough of the mountain to choose a run.
const snow = dt => {
  const up = replay.player ? 0 : Math.max(cam.position.y - ground.height(cam.position.x, cam.position.z), 0);
  weather.pace(dt, up);
  if (wobble && !replay.player) terrain.airToday = newSnow.thick(terrain.airToday, up);
  if (!wobble) snowfall.pass(dt, replay.player ? 0 : weather.now.snowing, up, spray.gust); // the new snow has its own flakes (src/wobble/flakes.js)
  ground.snow = replay.player ? null : snowState; // a film knows its own snow and never asks
  if (!replay.player) snowState?.step(dt, { hour: day.hour, snowing: weather.now.snowing, day: weather.day, x: play.at.x, z: play.at.z });
  terrain.ice.follow(ground.snow);
  if (wobble) terrain.snowDay.bury(ground.snow);
};
pipeline.outputColorTransform = false;
if (lightNew) camera = new Camera(aa, newSnow?.picture); // ?light=new: the camera draws snow as an action camera does (src/snowlight/)
// Through the film lens the middle of the drawn picture is shown half as large again: smooth it at that size, or all far things turn soft.
let onLens = () => {};
/** How many dots the smoothing knows, each way, against those of the screen. The film lens enlarges the middle and needs more. */
const spread = () => { size.grow = aa.grow = lens.now ? Math.min(size.share * 1.5, 1.125) : size.share; whole.value = aa.grow === 1 ? 1 : 0; };
lens.changed = () => {
  spread();
  onLens();
};
// Enlarging without softness: the four points round each one count with a curve that keeps edges steep (Catmull-Rom, in five smooth readings).
const enlargeOf = aa => Fn(([p]) => {
  const n = vec2(aa.size()),
    at = p.mul(n),
    m = at.sub(0.5).floor().add(0.5).toVar(),
    f = at.sub(m).toVar(),
    w0 = f.mul(f.mul(f.mul(-0.5).add(1)).sub(0.5)),
    w3 = f.mul(f).mul(f.mul(0.5).sub(0.5)).toVar(),
    w2 = f.mul(f.mul(f.mul(-1.5).add(2)).add(0.5)),
    w1 = f.mul(f).mul(f.mul(1.5).sub(2.5)).add(1),
    w = w1.add(w2).toVar(),
    a = m.sub(1).div(n).toVar(),
    b = m.add(w2.div(w)).div(n).toVar(),
    c = m.add(2).div(n).toVar(),
    v0 = w0.toVar(),
    k = [w.x.mul(v0.y), v0.x.mul(w.y), w.x.mul(w.y), w3.x.mul(w.y), w.x.mul(w3.y)].map(x => x.toVar()),
    mid = aa.sample(b).rgb.toVar(),
    most = mid.mul(1.6).add(0.02), // a sparkle must not leave a dark ring
    sum = mid.mul(k[2]);
  return sum
    .add(aa.sample(vec2(b.x, a.y)).rgb.min(most).mul(k[0]))
    .add(aa.sample(vec2(a.x, b.y)).rgb.min(most).mul(k[1]))
    .add(aa.sample(vec2(c.x, b.y)).rgb.min(most).mul(k[3]))
    .add(aa.sample(vec2(b.x, c.y)).rgb.min(most).mul(k[4]))
    .div(k[0].add(k[1]).add(k[2]).add(k[3]).add(k[4]))
    .max(0);
});
// Nothing is smeared by speed: a picture every hundredth of a second needs no streaks, and they rubbed the grain off the snow (half of the finest detail before him at 70 km/h).
const whole = uniform(0), crisp = uniform(0.5);
const seenOf = (aa, flying, from = p => p, mixed) => Fn(() => {
  const enlarge = enlargeOf(aa), p = from(through()).toVar(), sum = vec3(0).toVar();
  if (newSnow) If(whole.greaterThan(0.5), () => sum.assign(aa.sample(p).rgb)).Else(() => sum.assign(enlarge(p))); // `whole`: the smoothing knows every dot of the screen, there is nothing to enlarge
  else sum.assign(aa.sample(p).rgb);
  // Bring back the fine edges the smoothing takes away, never beyond what the neighbours allow, so nothing gets a halo.
  // A snow sparkle is many times brighter than the snow round it: it counts as only a little brighter, or it would draw a dark ring.
  {
    const e = vec2(1).div(vec2(aa.size())),
      beside = by => aa.sample(p.add(by)).rgb,
      a = beside(vec2(e.x, 0)),
      b = beside(vec2(e.x.negate(), 0)),
      c = beside(vec2(0, e.y)),
      d = beside(vec2(0, e.y.negate())),
      low = min(min(a, b), min(c, d)).min(sum),
      high = max(max(a, b), max(c, d)).max(sum),
      room = high.sub(low).mul(0.12),
      most = sum.mul(1.6).toVar();
    sum.assign(
      sum
        .add(
          sum
            .sub(min(a, most).add(min(b, most)).add(min(c, most)).add(min(d, most)).mul(0.25))
            .mul(mix(0.85, crisp, whole)),
        )
        .clamp(low.sub(min(room, low.mul(0.08))), high.add(room))
        .max(0),
    );
  }
  mixed?.(through(), sum);
  if (newSnow) {
    const air1 = flying(p).toVar(); // what flies lies over the finished picture
    return vec4(sum.mul(air1.a.oneMinus()).add(air1.rgb), 1);
  }
  return vec4(sum, 1);
})();
const seen = seenOf(aa, newSnow && (p => newSnow.picture.sample(p)));
const glare = glow(aa, 0.13, 12),
  corner = screenUV.sub(0.5).mul(vec2(1.05, 0.95)).length(),
  exposed = own => own
    .add(glare.getTextureNode().sample(through()).rgb)
    .mul(balance)
    .mul(mix(float(1), weather.rim.sub(ache.mul(0.3)), smoothstep(float(0.3).sub(ache.mul(0.16)), 0.8, corner)));
// Every real camera has a little sensor noise, more of it in the dark. It also hides banding in skies.
const drawn = Fn(([light]) => {
  const c = renderOutput(vec4(light, 1)).rgb.toVar(),
    l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  {
    const cold = smoothstep(0.02, 0.3, c.b.sub(c.r)),
      keep = mix(float(1.03), weather.colour, cold);
    c.assign(mix(vec3(l), c, keep.mul(ache.mul(0.4).oneMinus())).clamp(0, 1));
  } // shade on snow is a quiet blue-grey, never a loud blue
  const g = mix(c, c.mul(c).mul(c.mul(-2).add(3)), 0.36).toVar(),
    h = k => fract(sin(dot(floor(screenCoordinate.xy.div(1.5)).add(tick.mul(k)), vec2(12.9898, 78.233))).mul(43758.5453));
  const noise = h(1.7).add(h(3.1)).sub(1);
  return vec4(weather.film(g).add(noise.mul(mix(0.02, 0.007, smoothstep(0.05, 0.7, l)))), 1);
});
// The camera of wobble-fx: a little light round what is bright, darker corners, and its curve from light to picture.
const drawnThere = Fn(([light]) => {
  const dyed = smoothstep(0.55, 0.95, light.r.sub(light.b).div(light.r.max(1e-4))), cloth = mix(light, vec3(dot(light, vec3(0.2126, 0.7152, 0.0722))), dyed.mul(0.1)).mul(dyed.mul(-0.3).add(1)); // red and orange cloth burnt out like plastic under this steep curve
  const o = screenUV.sub(0.5).mul(vec2(0.9, 1)), c = squeeze({ c: cloth.mul(newSnow.exposure).mul(newSnow.balance).mul(dot(o, o).mul(-newSnow.corner.value).add(1)), by: newSnow.curve }).toVar(), l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return vec4(mix(vec3(l), c, ache.mul(0.4).oneMinus()).add(speck({ pixel: screenCoordinate.xy })), 1);
});
const pictured = both => Fn(() => {
  const own = seen.rgb.toVar(), light = exposed(own).toVar(), c = camera.draw(through(), own, light).toVar(), l = dot(c, vec3(0.2126, 0.7152, 0.0722)).toVar(),
    h = k => fract(sin(dot(floor(screenCoordinate.xy.div(1.5)).add(tick.mul(k)), vec2(12.9898, 78.233))).mul(43758.5453)),
    out = mix(vec3(l), c, ache.mul(0.4).oneMinus()).add(h(1.7).add(h(3.1)).sub(1).mul(mix(0.02, 0.007, smoothstep(0.05, 0.7, l))));
  return vec4(both ? mix(drawn(light).rgb, out, camera.on) : out, 1);
})();
pipeline.outputNode = wobble ? drawnThere(seen.rgb.add(newSnow.glare.over(through()))) : drawn(exposed(seen.rgb));
// Every second picture may be worked out from the last one (src/between.js).
const between = wobble ? new Between({ renderer, aa, view, shade: caster.texture, shadeOf: terrain.shadowMat, flying: () => newSnow.picture.value, figure: () => play.figure }) : null;
if (between) between.pipeline = Object.assign(new THREE.RenderPipeline(renderer, drawnThere(seenOf(between.picture, () => between.air.sample(between.fly(through())), p => between.from(p), (p, own) => between.mixed(p, own)).rgb.add(newSnow.glare.over(through())))), { outputColorTransform: false });
if (between) {
  settings.define({ 'graphics.between': false });
  page('Graphics', 3, [{ name: 'graphics.between', label: 'Pictures in between', kind: 'switch', hint: 'Every second picture is worked out from the one before instead of drawn: up to twice the FPS' }]);
  settings.on('graphics.between', v => (between.on = q.has('between') ? q.get('between') !== '0' : v && !q.has('test')));
}
let filming = null; // the real films keep their own camera: made when the first one runs
// ?light=new: three finished programs, because one with both curves in it costs a millisecond more all day. Only dusk and thick air need both.
const pictures = camera && [pipeline, ...[true, false].map(both => Object.assign(new THREE.RenderPipeline(renderer, pictured(both)), { outputColorTransform: false }))],
  picture = () => {
    if (wobble && terrain.snowDay.filmed.value) return (filming ??= Object.assign(new THREE.RenderPipeline(renderer, drawn(exposed(seen.rgb))), { outputColorTransform: false })).render();
    if (!camera) return pipeline.render();
    if (Object.hasOwn(renderer, 'render')) for (const p of pictures) p.render(); // the rehearsal (src/warm.js) makes all three
    else pictures[camera.on.value === 0 ? 0 : camera.on.value < 1 ? 1 : 2].render();
  };
const resize = () => {
  const ratio = Math.min(devicePixelRatio, size.canvas);
  size.share = Math.min(ratio, size.smooth, Math.sqrt(fine.most / (innerWidth * innerHeight))) / ratio;
  spread();
  glare.setResolutionScale(0.5 * Math.min(size.share, 0.75)); // light and flying powder are soft: three quarters of the screen's points each way are enough for them
  if (camera) camera.share = size.share;
  if (newSnow) newSnow.share = Math.min(size.share, 0.75) * size.flying;
  renderer.setPixelRatio(ratio);
  sharpness(size.scene);
  renderer.setSize(innerWidth, innerHeight);
  cam.aspect = innerWidth / innerHeight;
  cam.updateProjectionMatrix();
};
size.flying = 1;
addEventListener('resize', resize);
resize();

let castHour = day.hour,
  castWait = 0;
const mid = new THREE.Vector3();
// A list with nothing in it, or nothing in sight, costs the processor as much as a full one. It is skipped once the graphics chip has seen it, so that
// nothing stutters when it fills.
const sides = new THREE.Frustum(),
  wide = new THREE.Matrix4(),
  ball = new THREE.Sphere();
function skipUnseen() {
  sides.setFromProjectionMatrix(wide.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), THREE.WebGPUCoordinateSystem, cam.reversedDepth);
  for (const o of resort.group.children) {
    if (!o.visible || o.userData.held) continue; // held: src/warm.js
    const spots = whereabouts(o);
    if ((!o.isInstancedMesh && !spots) || (o.userData.seen = (o.userData.seen ?? 0) + 1) < 4) continue;
    if (o.count !== 0 && (!spots || spots.some(t => sides.intersectsSphere((ball.center.set(t.x, t.y, t.z), (ball.radius = t.span), ball))))) continue;
    o.layers.mask = 0;
  }
}
let flight = null; // the recorder of src/flight.js, on localhost
/** One picture. Its work comes in two halves (`first`, `second`), so that a picture in between fits evenly between them. */
export function frame() {
  first();
  second();
}
function first() {
  if (replay.busy) return;
  tick.value = (tick.value + 1) % 61;
  terrain.tick.value = tick.value;
  terrain.time.value = play.time % 3600;
  glare.threshold.value = 12 + (1.1 - 12) * sky.night;
  const away = ui.mode === 'title' || ui.sight.on;
  if (!landing) spot.copy(play.at);
  if (wobble) terrain.ridden(away ? spot : play.at, away); // from up there nobody sees the marks of earlier riders: they are laid where he stands
  newSnow?.step();
  clouds.step();
  tracks.flush(renderer, play.at.x, play.at.z);
  tracks.close?.flush(renderer, cam.position, play.at.x, play.at.z, play.walking);
  tracks.worked?.pass(cam.position, play.at.x, play.at.z);
  const moved = ++castWait > (day.held ? 3 : 90) && Math.abs(day.hour - castHour) > (day.held ? 0.03 : 0.004);
  if (moved) castWait = 0;
  if (moved) castHour = day.hour;
  cam.updateMatrixWorld();
  resort.frame();
  for (const o of resort.group.children) o.layers.mask = 1;
  resort.castShadows(renderer, sky.key, cam.position, false, moved, newSnow?.moves);
  skipUnseen();
  castShadow();
  resort.forest.choose(renderer, cam);
  stones.choose(renderer, cam);
  terrain.lens(cam, innerHeight * renderer.getPixelRatio() * view.getResolutionScale());
  terrain.follow(
    play.walking || play.ride || ui.mode === 'title' || q.has('fixed')
      ? cam.position
      : mid.copy(cam.position).lerp(play.at, Math.max(0, 1 - cam.position.distanceTo(play.at) / 40) * 0.6),
    away ? spot : undefined,
  );
  terrain.paint.follow(renderer, terrain.focus.value.x, terrain.focus.value.y);
}
function second() {
  if (replay.busy) return;
  dome.position.copy(cam.position);
  dome.updateMatrixWorld();
  terrain.camera(cam);
  terrain.mark(scene);
  picture();
  if (!wobble) snowfall.draw(play.ride);
  flight?.seal();
  renderer.backend.device.queue.submit([]); // all of it goes now, in one (src/onesend.js)
}
// He is about to stand somewhere else: the helpers work out the marks of earlier riders there while the camera is still coming down.
const spot = new THREE.Vector3();
let landing = null,
  fell = false; // he was already falling in the last picture
const ui = new UI({ ground, resort, play, day, onStart: () => window.dispatchEvent(new Event('open-snow-start')) });
opening.fit(ui.word);
const fps = showFps(ui, !q.has('test'));
const his = () => wobble; // all thrown snow is that of src/wobble/throw.js: the older chips on top of it looked like torn paper
play.rider.onLand = e => {
  if (!his()) spray.burst(play.rider, e.impact, e.soft);
  newSnow?.land(e.impact);
  if (!newSnow?.on && !his()) powder.burst(play.rider, e.impact, e.soft); // the new snow bursts by itself; both together were a fog he vanished in
  play.landed(e);
  const t = Math.round(Math.abs(e.spin) / 180) * 180,
    a = [];
  if (e.flips) a.push(`${Math.abs(e.flips) > 1 ? 'Double ' : ''}${e.flips > 0 ? 'Frontflip' : 'Backflip'}`);
  if (t >= 180) a.push(t);
  if (a.length) ui.say(a.join(' '));
  else if (e.air > 1.2) ui.say(`${e.air.toFixed(1)} s of air`);
};
// The day's weather: chosen on the title screen or with C, remembered for next time.
const pickDay = (name, slowly) => {
  weather.choose(name, slowly);
  relight(!slowly); // the sun stays where it is: laying down all shadows of the mountains anew took 90 ms at every press
  ui.$('weather').textContent = dayNames[weather.day];
};
ui.onWeather = () => {
  const names = Object.keys(days);
  pickDay(names[(names.indexOf(weather.day) + 1) % names.length], ui.mode === 'ride');
  settings.set('weather.day', weather.day);
  if (ui.mode === 'ride') ui.say(ui.$('weather').textContent);
};
settings.define({ 'weather.day': EVERYDAY }).inherit('open-snow-day', d => days[d] && settings.set('weather.day', d));
pickDay(q.get('day') ?? settings.get('weather.day'));
const sound = new Sound({ play, ground, resort, day, spray });
play.heard = e => {
  if (his()) newSnow.blow(e);
  else (play.rider.sink == null ? spray : powder).throwUp(e, play.rider.vel, 1 - ground.surface(e.point.x, e.point.z, 0));
  sound.contact(e);
};
play.flicked = (e, k) => sound.pole(e, k);
ui.onMute = b => sound.audio.setMuted(b);
ui.join(sound);
follow({ ui, sound, play, resort }); // what he chose on the pages Sound and Ride
ui.onIdle = () => idle(0);
ui.onPlace = () => {
  const { snowDay } = terrain,
    { x, z } = play.at,
    mine = (landing = ground.ahead?.prepare({ x, z, traffic: snowDay.traffic, until: snowDay.state.tracked }) ?? null);
  mine?.finally(() => landing === mine && (landing = null));
};
play.onSkip = s => {
  day.hour = (day.hour + s / 3600) % 24;
  relight(true);
  ui.say(`${Math.max(1, Math.round(s / 60))} min later`);
};
// Title view: a slow drift high over the valley, the whole mountain behind it.
let drift = 0;
const over = mountain.title ?? title(ground, resortData);
function idle(dt) {
  const { from, to, sway, turn } = over;
  drift += dt * 0.012;
  const s = Math.sin(drift);
  cam.position.set(from[0] + s * sway[0], from[1] + sway[1] * Math.cos(drift * 0.7), from[2] - s * sway[2]);
  cam.lookAt(to[0], to[1], to[2] + s * turn);
}
/** Is the camera out of his head just now? Then he has one. */
function watch() {
  play.figure.watch(ui.sight.on && cam.position.distanceTo(play.figure.eye((watch.eye ??= new THREE.Vector3()))) > 0.42);
}
/** The rider waits (the mountain from above, a pause, a view on its way down to him), everything round him goes on. */
function aloft(dt) {
  ui.aloft(dt);
  watch();
  spray.camVel.value.set(0, 0, 0);
  camWas.copy(cam.position);
  resort.update(dt, cam.position);
  snow(dt);
  ui.update(dt);
  ghosts.aloft();
  day.held = play.input.axis('earlier', 'later');
  day.update(dt);
  settle(dt);
  relight(false);
}
// What he chose on the page Graphics. Everything here takes effect in the next picture.
graphics.on('sharp', step => {
  if (fine === SHARP[step]) return;
  fine = SHARP[step];
  Object.assign(size, { canvas: Math.min(fine.canvas, newSnow ? 2 : 1.5), smooth: fine.smooth });
  if (!q.has('scale')) size.scene = fine.steps[fine.first];
  resize();
  size.renewed?.();
});
graphics.on('shadows', step => terrain.castDots(step) && resort.castShadows(renderer, sky.key, cam.position, true));
graphics.on('trees', step => ([resort.forest.far, resort.forest.thick, resort.forest.more, resort.forest.least] = { low: [0.7, 0.48, 1, 0], medium: [0.8, 0.52, 1, 0], high: [0.9, 0.56, 2, 0.6], ultra: [1, 0.6, 2.4, 0.8] }[step]));
graphics.on('ground', step => ([terrain.fault, terrain.least] = { low: [1.4, 6], medium: [1.1, 4.5], high: [0.9, 3.5], ultra: [0.8, 3] }[step]));
graphics.on('clouds', step => {
  clouds.off = step === 'off';
  [clouds.share, clouds.steps] = { off: [0.35, 80], low: [0.35, 80], medium: [0.42, 110], ultra: [0.5, 140] }[step];
});
graphics.on('powder', step => {
  size.flying = { low: 0.5, medium: 0.7, ultra: 1 }[step];
  if (newSnow) newSnow.share = Math.min(size.share, 0.75) * size.flying;
});
graphics.on('people', step => resort.people?.crowd.reach({ low: 0.4, medium: 0.65, ultra: 1 }[step]));
window.game = {
  crisp,
  graphics,
  shutter,
  between,
  lens,
  view,
  sharp: sharpness, size, resize, pipeline, aa, glare, camera,
  ui,
  sound,
  spray,
  powder,
  THREE,
  renderer,
  cam,
  ground,
  frame,
  sky,
  terrain,
  weather,
  clouds,
  snowfall,
  play,
  resort,
  stones,
  timer: new THREE.GPUTimer(renderer),
  sim(dt) {
    const wait = dt;
    play.input.poll();
    ui.fingers(dt);
    clouds.pass(dt);
    dt = replay.update(dt);
    if (dt === null) return ui.sight.on ? aloft(wait) : undefined;
    const real = dt;
    if (!replay.player) {
      dt = play.pace(dt);
      sound.before();
      if (ui.mode === 'title') idle(dt), ghosts.hide();
      else {
        ghosts.before();
        play.update(dt);
        ghosts.after(dt);
        const pole = resort.props.bending.push(play.at, dt);
        if (pole) play.flick(pole);
      }
      ui.sight.follow(real);
      watch();
    } else ghosts.hide();
    sound.update(real);
    if (dt > 0) spray.camVel.value.copy(cam.position).sub(camWas).divideScalar(Math.max(dt, 0.004)).clampLength(0, 45);
    camWas.copy(cam.position);
    spray.off = play.walking || !!play.ride || play.falling;
    powder.eye = play.first ? cam : null;
    powder.head = play.figure.eye((powder.head ??= new THREE.Vector3()));
    // The new snow flies only from the board, and he has just come off it: the moment he goes down throws its own cloud.
    if (newSnow && !his() && play.falling && !fell && play.rider.sink != null) powder.burst(play.rider, 3 + 0.4 * play.rider.vel.length(), 1 - ground.surface(play.at.x, play.at.z, 0));
    fell = play.falling;
    if (play.falling && !his()) powder.lie(play.figure.ragdoll.center);
    if (play.falling && !his() && play.figure.ragdoll.slide.speed > 1)
      (play.rider.sink == null ? spray : powder).plough(play.figure.ragdoll.slide, play.rider.vel, dt, 1 - ground.surface(play.at.x, play.at.z, 0));
    if (!his()) for (const e of play.steps) spray.kick(e, play.walker);
    if ((spray.calm = his())) spray.off = true;
    else if (!spray.off && dt > 0) for (const t of play.figure.touch) if (t.on > 0.05 && !t.bare) spray.brush(t, play.rider.vel, dt, 1 - ground.surface(t.p.x, t.p.z, 0));
    if (!play.walking && !play.ride && !play.falling && play.rider.grounded) play.hands.rideInto(play.rider.pos, play.rider.vel);
    else play.hands.rode = null;
    play.hands.pass(dt, play.figure.obstacles, play.at);
    spray.eye = cam.position;
    spray.update(play.rider, dt, ground);
    newSnow?.pass(dt);
    powder.update(play.rider, dt, ground, spray.off || !!newSnow, sky.key, spray.gust);
    wake.update(play.rider, dt, 1 - ground.surface(play.rider.pos.x, play.rider.pos.z, 0), spray.off);
    snow(dt);
    shutter.value = Math.min(SHUTTER / Math.max(dt, 1 / 240), 1.2); // only what flies draws a line, and a short one
    resort.seat = play.ride ? { at: play.at, room: play.ride.room, s: play.ride.s, first: play.first, eye: replay.player && play.first ? cam.position : null } : null;
    resort.update(dt, cam.position, cam);
    {
      const r = play.rider,
        x = Math.min(Math.max((r.strain - 0.55) / 0.4, 0), 1) * (play.walking || play.ride ? 0 : 1),
        goal = Math.max(0.3 * x * x * (3 - 2 * x), 0.85 * r.stumble); // pale at the blow, then only a trace while the legs are empty
      ache.value += (goal - ache.value) * (1 - Math.exp(-dt * (goal > ache.value ? 14 : 1.6)));
    }
    if (!replay.player) ui.update(dt);
    day.held = play.input.axis('earlier', 'later');
    if (!replay.player) day.update(dt);
    replay.record(dt);
    settle(dt);
    shadeRider(dt);
    relight(false);
    replay.player?.grade(balance.value);
  },
  look(x, z, up, tx, ty, tz) {
    cam.position.set(x, ground.height(x, z) + up, z);
    cam.lookAt(tx, ty, tz);
    resort.update(0, cam.position);
    resort.castShadows(renderer, sky.key, cam.position, true);
  },
  setHour(h) {
    day.hour = h;
    for (let i = 0; i < 9; i++) probe();
    eye.gain = eye.goal;
    relight(true);
    resort.castShadows(renderer, sky.key, cam.position, true);
  },
  day,
  snowState,
};
{
  // ?run=Name starts at the top of that run, facing down it. Otherwise the glacier.
  const way =
    q.has('run') &&
    resort.data.pistes
      .filter(p => p.name === q.get('run') && p.kind === 'downhill')
      .sort((a, b) => b.pts.length - a.pts.length)[0]?.pts;
  const spot = q.get('at')?.split(',') ?? [],
    [ax, az, aim = 0] = spot.map(Number);
  if (spot.length > 1 && Number.isFinite(ax + az)) {
    // ?at=x,z,compass[,walk]: exactly here
    play.start(ax, az, (aim * Math.PI) / 180, 0);
    if (spot[3] === 'walk') {
      play.toggleWalk();
      play.walker.place(ax, az, (aim * Math.PI) / 180);
      play.walker.pitch = -0.05;
    }
  } else if (way) {
    // clear of the lift station, where the run really begins to fall
    const fine = way.slice(1).flatMap((c, i) => {
      const a = way[i],
        n = Math.max(1, Math.round(Math.hypot(c[0] - a[0], c[1] - a[1]) / 5));
      return Array.from({ length: n }, (_, k) => [a[0] + ((c[0] - a[0]) * k) / n, a[1] + ((c[1] - a[1]) * k) / n]);
    });
    const i = Math.max(
        fine.findIndex((c, k) => k > 8 && k + 8 < fine.length && ground.height(...c) - ground.height(...fine[k + 8]) > 2.5),
        0,
      ),
      c = fine[i],
      far = fine[Math.min(i + 5, fine.length - 1)];
    play.start(c[0], c[1], Math.atan2(far[0] - c[0], -(far[1] - c[1])), 2);
  } else if (q.has('lift') && resort.data.lifts.some(l => l.name === q.get('lift'))) {
    // ?lift=Name: just off the top of that lift, looking down the valley it came from
    const e = resort.exit(resort.data.lifts.find(l => l.name === q.get('lift')));
    play.start(e.x, e.z, e.back, 0);
  } else {
    const { x, z, yaw } = mountain.start ? { x: mountain.start[0], z: mountain.start[1] } : start(ground, resort.data), n = ground.normal(x, z, new THREE.Vector3());
    play.start(x, z, yaw ?? Math.atan2(n.x, -n.z), 4);
  }
  play.update(0);
}
const ghosts = (game.ghosts = new Ghosts({ terrain, ground, resort, play, day, ui, cam, scene, setHour: game.setHour })); // his old runs (src/ghost/)
if (tracks.worked) tracks.worked.unsaved = () => ghosts.unsaved(); // the disk is full: one line for all of it
const replay = (films = attachReplay(game, wake));
opening.step('snow');
await play.figure.load?.();
await clouds.ready;
if (q.get('warm') !== '0') {
  // ?warm=0: without, to compare
  stones.ready = true;
  if (terrain.walls) terrain.walls.ready = true; // rock walls come in one by one, the first right after the start
  // The shadow of snow in his hands has a tiny program of its own; the rehearsal would mix it up with the one of his body.
  const { trace } = play.hands,
    { root } = play.figure;
  root.visible = !(trace.visible = true);
  for (const m of play.hands.things?.meshes ?? []) m.visible = true;
  castShadow();
  root.visible = !(trace.visible = false);
  for (const m of play.hands.things?.meshes ?? []) m.visible = false;
  if (play.figure.inner) scene.add(play.figure.inner);
  await resort.laid;
  await warm(
    game,
    () => idle(0),
    [tracks, tracks.close, terrain.paint, resort.forest, stones, newSnow, newSnow?.near, newSnow?.mid, newSnow?.wide, newSnow?.vast],
    [...(resort.hallMesh ? [resort.hallMesh] : []), ...resort.nightly, ...resort.seldom, resort.cabinOf('big').solid, resort.cabinOf('big').glass, ...(play.figure.inner ? [play.figure.inner] : []), resort.forest.fall.mesh, spray.mesh, wake.mesh, powder.mesh, powder.glass, powder.shade, ...ghosts.meshes, play.hands.sample, play.hands.crumbs.mesh, ...(play.hands.things?.meshes ?? []), ...(resort.people?.night.meshes.slice(0, 3) ?? []), ...(resort.people?.carLook?.samples ?? []), ...clouds.sheets.map(s => s.mesh), ...(tracks.worked ? [tracks.worked.mesh, terrain.pierced] : []), snowfall.mesh],
  );
  play.figure.inner = play.figure.inner?.removeFromParent() && null; // its program is made, it is not needed again
  if (terrain.walls) terrain.walls.ready = false;
  stones.ready = false;
  play.figure.dress?.cloth.rehearse();
  rehearse(ground, play.at);
  newSnow?.rehearse?.(play.at);
  await tracks.worked?.prepare();
}
if (graphics.unknown && handheld) graphics.found(Infinity); // a phone never tries the full picture: its maps and programs alone would be too much for it
if (graphics.unknown) {
  // The first start on this computer: how long does the full picture take here? The quickest of some, for other programs may be busy.
  const took = [];
  graphics.try('ultra');
  idle(0);
  for (let i = 0; i < 9; i++) {
    await new Promise(done => (requestAnimationFrame(done), setTimeout(done, 300)));
    const from = performance.now();
    game.sim(1 / 60);
    frame();
    await renderer.backend.device.queue.onSubmittedWorkDone();
    if (i > 1) took.push(performance.now() - from);
  }
  graphics.try(null);
  graphics.found(Math.min(...took));
}
if (programs) done(programs.end(), sort); // behind the loading screen: writing it down takes a moment, the first time
if (location.pathname.includes('sky.html')) (await import('./clouds/fly.js')).fly(game); // a camera that flies
const curtain = () => {
  ui.held = false;
  opening.fit(ui.word);
  opening.end();
};
if (q.has('test')) curtain();
if (q.has('test')) ui.show('ride');
// With pictures in between (src/between.js): one is worked out from the last while the next real one is begun, then that is finished and shown.
let half = 0, // 0: nothing begun, 1: a real picture is half done, 2: it is shown
  since = 0;
/** The next picture he sees, dt seconds after the last one. */
game.next = dt => {
  const doubled = between?.on && !replay.player;
  if (half === 1) {
    second();
    between.took(cam, play.at, since, shutter.value);
    half = doubled ? 2 : 0;
    if (half) game.sim((since = dt));
    else between.ready = false;
    return;
  }
  if (half === 2) between.draw(cam, play.at, since, shutter);
  half = 0;
  game.sim(dt);
  if (!doubled) return frame();
  shutter.value *= dt / Math.max(since + dt, 1e-4); // it stays open as long as before, and he goes twice as far from one real picture to the next
  since += dt;
  first();
  half = 1;
};
if (!q.has('test')) {
  // The film lens takes in far more than it shows sharply in the middle: it needs a finer picture to start from.
  const sharp = s => sharpness(s * (lens.now ? 1.2 : 1)),
    speed = q.has('scale') ? null : new Pace(fine);
  game.speed = speed;
  onLens = () => {
    if (!speed) return;
    if (between?.on) speed.level = Math.min(speed.level, fine.first); // a film has no pictures in between to carry the finest step
    sharp(speed.share);
  };
  const pace = ms => {
    if (!speed || document.hidden) return;
    if (speed.took(ms, { period })) sharp(speed.share);
  };
  let last = performance.now(),
    period = 0, // milliseconds a picture has at least, when he set a limit
    due = 0;
  graphics.on('limit', n => (period = n ? 1000 / n : 0));
  // Another sharpness begins in the middle again.
  size.renewed = () => {
    if (!speed) return;
    speed.renew(fine);
    sharp(speed.share);
  };
  if (/^(localhost|127\.|\[::1\])/.test(location.hostname) && q.get('flight') !== '0') {
    const { people, forest } = resort, { snowDay } = terrain, { history } = snowDay;
    flight = game.flight = new (await import('./flight.js')).Flight(game, {
      'his ride': [play, 'update'], 'his body': [play.figure, 'update', 'updateWalk'], cloth: [play.figure.dress, 'update'], 'his hands': [play.hands, 'update', 'pass'], sound: [sound, 'update'], screens: [ui, 'update'],
      'old runs': [ghosts, 'before', 'after'], 'lifts, houses': [resort, 'update'], poles: [resort.props, 'update'], people: [people, 'before', 'update'], 'people drawn': [people?.crowd, 'show'], 'near him': [resort, 'grow'],
      'sky and sun': [terrain, 'light'], 'light of the snow': [newSnow, 'relight'], 'kind of snow': [snowState, 'step'], weather: [weather, 'pace'], clouds: [clouds, 'step', 'pass'], 'does the sun reach': [ground, 'sunny'],
      'snow maps': [newSnow, 'step'], 'thrown snow': [newSnow?.throws, 'board', 'splash', 'wave', 'plough', 'kick'], 'air of the snow': [newSnow?.powder, 'step'], 'earlier riders': [history, 'draw'], 'banks of earlier riders': [history?.banks, 'paint'], 'ways of earlier riders': [history?.paths, 'collect', 'advance', 'trim'], 'day of the runs': [snowDay, 'follow'],
      'shaped snow': [tracks.worked, 'pass'], 'ground paint': [terrain.paint, 'follow'], 'far ground': [terrain.far, 'choose', 'horizon'], 'rock walls': [terrain.walls, 'update'], trees: [forest, 'choose'], 'under trees': [forest, 'sink'], stones: [stones, 'choose'],
      'pictures from the sun': [resort, 'castShadows'], 'what flies': [newSnow, 'air'], 'drawing': [renderer, 'render'], 'steps of the chip': [renderer, 'compute'], 'sent to the chip': [renderer.backend.device.queue, 'submit', ...(q.get('flight') === 'passes' ? ['writeBuffer', 'writeTexture'] : [])], // some 230 small ones a picture: to look at the clock twice for each took a quarter of a millisecond
    }, { snow: newSnow, fine: q.get('flight') === 'passes' });
  }
  renderer.setAnimationLoop(t => {
    if (period) {
      if (t < due - 1.5) return; // the screen is ready, but he wants fewer pictures
      due = Math.max(due + period, t);
    }
    if (!ui.sight.flying) pace(t - last);
    const dt = Math.min(Math.max((t - last) / 1000, 0), 0.1);
    last = t;
    flight?.begin(t);
    game.next(dt);
    flight?.end();
    ui.mode === 'title' ? fps.clear() : fps.tick(t); // the start is not his ride: its halts stood there as "slowest" for ten seconds
  });
  // The first pictures of a running game make the graphics chip stop for a third of a second. That happens behind the loading screen: it goes once a
  // dozen pictures in a row came on time, or after a second and a half on a computer where they never do.
  opening.step('calm');
  await new Promise(done => {
    let before = 0,
      calm = -1;
    const from = performance.now(),
      look = t => {
        calm = before && t - before < 40 ? calm + 1 : 0;
        before = t;
        calm > 12 || t - from > 1500 ? done() : requestAnimationFrame(look);
      };
    requestAnimationFrame(look);
    setTimeout(done, 3000); // a page in the background gets no pictures
  });
  if (q.has('map')) ui.above(); // ?map: he sees it from above first
  curtain();
}
// The address always holds the place you are standing, so a reload, or a link you send, brings you back to it.
if (!q.has('test'))
  setInterval(() => {
    if (ui.mode !== 'ride' || play.ride || document.hidden) return;
    const w = play.walking,
      p = w ? play.walker.pos : play.rider.pos,
      h = (((((w ? play.walker.yaw : play.rider.heading) * 180) / Math.PI) % 360) + 360) % 360;
    if (!w && !play.rider.grounded) return;
    history.replaceState(
      null,
      '',
      `?${address}at=${p.x.toFixed(1)},${p.z.toFixed(1)},${h.toFixed(0)}${w ? ',walk' : ''}&hour=${day.hour.toFixed(2)}`,
    );
  }, 2000);
game.ready = true;
