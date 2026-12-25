import * as THREE from 'three/webgpu';
import { pass, mrt, output, vec4, vec3, positionWorld, mix, smoothstep, length } from 'three/tsl';
import { traa } from 'three/addons/tsl/display/TRAANode.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Forest } from './forest.js';
import { standOf } from './stand.js';
import { plainAir } from './air.js';
import { kinds } from './library.js';
// The forest on its own: an empty scene with a flat floor. One of every kind in rows, a small wood behind. Nothing of the game is loaded, which is the test
// that src/trees/ stands alone. ?kind=spruce_tall shows one tree, ?wood=0 leaves the wood out.
const ask = new URLSearchParams(location.search), renderer = new THREE.WebGPURenderer({ reversedDepthBuffer: true, antialias: false, requiredLimits: { maxTextureDimension2D: 16384 } }); // the forest needs reversed depth and one tall sheet of pictures
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 0.5;
await renderer.init();
document.body.append(renderer.domElement);
const air = plainAir(), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 1, 0.05, 8000), trees = [];
let seed = 7;
const chance = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
if (ask.get('kind')) trees.push({ x: 0, z: 0, kind: ask.get('kind') });
else kinds.forEach((k, i) => trees.push({ x: ((i % 7) - 3) * 9, z: Math.floor(i / 7) * -13, kind: k.name, chance: chance() }));
if (ask.get('wood') !== '0' && !ask.get('kind'))
  for (let i = 0; i < 2500; i++) {
    const k = kinds[Math.floor(chance() * kinds.length)];
    trees.push({ x: (chance() - 0.5) * 700, z: -60 - chance() * 600, kind: k.name, height: k.H * (0.8 + chance() * 0.35), chance: chance(), snow: 0.3 + chance() * 0.5 });
  }
const forest = new Forest(standOf(trees), air, scene), floor = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2), new THREE.MeshBasicNodeMaterial());
floor.material.colorNode = air.haze(vec3(0.88, 0.91, 0.95).mul(air.sunColor.mul(air.sunDir.y).add(air.skyLight(vec3(0, 1, 0)))), positionWorld);
floor.material.mrtNode = mrt({ velocity: air.velocity(positionWorld) });
scene.add(floor);
scene.backgroundNode = air.skyLight(vec3(0, 1, 0)).mul(1.3);
const one = ask.get('kind') && kinds.find(k => k.name === ask.get('kind')), controls = new OrbitControls(camera, renderer.domElement);
camera.position.set(0, one ? one.H * 0.5 : 5, one ? one.H * 1.3 : 34);
controls.target.set(0, one ? one.H * 0.48 : 7, one ? 0 : -14);
const view = pass(scene, camera, { samples: 0 });
view.setMRT(mrt({ output, velocity: vec4(0) }));
const post = new THREE.RenderPipeline(renderer);
post.outputNode = traa(view.getTextureNode('output'), view.getTextureNode('depth'), view.getTextureNode('velocity'), camera);
const fit = () => {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
};
fit();
addEventListener('resize', fit);
addEventListener('click', e => e.shiftKey && forest.shake(Math.floor(Math.random() * forest.n), 0.8, Math.random() * 6));
let frames = 0;
renderer.setAnimationLoop(now => {
  controls.update();
  camera.updateMatrixWorld();
  air.time.value = now / 1000;
  air.tick.value = frames % 64;
  air.look(camera);
  forest.choose(renderer, camera);
  post.render();
  window.look = { frames: ++frames, forest, camera, controls, renderer, kinds };
});
