import * as THREE from 'three/webgpu';
import { sample, stances } from './format.js';
import { closeSpan } from './snow-history.js';

// One texel per 1/128 m terrain vertex. The eye can cross a cell
// without moving the snow. Only the fade at the rim follows the lens.
const size = 448;
const scale = 128;
export const across = size / 8;
export const span = size / scale;
export const snap = x => Math.round(x * scale) / scale;
export const patch = /* wgsl */ `
  let local=(p-detail.xy)*${scale / size}+0.5;
  let close=detail.z*(1.0-smoothstep(0.78,1.5,length(p-detail.xy)));
`;

export function closeMap() {
  return Object.assign(new THREE.StorageTexture(size, size), {
    generateMipmaps: false,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
  });
}

// Half-second contacts are fixed in the world, even when seeking backwards.
// Keep the impression after the rider has stood up, then release its slot.
export function contacts(out, tracks, time) {
  let n = 0;
  if (tracks?.stance && tracks.position) {
    const pos = [];
    for (let tick = Math.floor(time * 2); tick >= 0 && tick > Math.floor(time * 2) - 16; tick--) {
      const t = tick / 2;
      const stance = stances[sample(tracks, 'stance', t)];
      if (!['fall', 'lie', 'rise', 'sit'].includes(stance)) continue;
      const age = time - t;
      sample(tracks, 'position', t, pos);
      const strength = THREE.MathUtils.smoothstep(age, 0, 0.35) * (1 - THREE.MathUtils.smoothstep(age, 6, 8));
      out.set([pos[0], pos[2], strength, stance === 'rise' ? 0.8 : 1], 4 + 4 * n++);
    }
  }
  out[2] = n;
}

// The replay warms up 2.6 seconds of poses after a seek. Take prints from
// the same palm centres as the rider collision probes, including that warmup.
// Once planted, a hand stays put until the rider moves enough to plant again.
export class Handprints {
  prints = [];
  last = [];
  point = new THREE.Vector3();
  pose(t, play, tracks) {
    const state = play.rider.stance;
    if (!['lie', 'fall', 'rise'].includes(state)) return;
    if (tracks?.headPosition) {
      const [x, y, z] = sample(tracks, 'headPosition', t, (this.head ??= []));
      if (y - play.ground.height(x, z) >= 1.08) return;
    }
    const figure = play.figure;
    const planted = state === 'rise' && tracks?.headPosition && tracks.headOrientation && figure.posed;
    for (let i = 0; i < 2; i++) {
      const hand = figure.world?.[11 + i];
      if (!hand) continue;
      // The measured push-up pose puts the wrist under the shoulder on
      // the ground. Use that target even when the arm cannot reach it.
      const p = planted
        ? this.point.copy(figure.wish.wrist[i]).applyQuaternion(figure.frameQ).add(figure.frameP)
        : this.point.set(0, -0.08, 0).applyQuaternion(hand.q).add(hand.p);
      if (p.y - play.ground.height(p.x, p.z) > 0.18) continue;
      const prev = this.last[i];
      if (prev && t - prev.end < 0.24 && Math.hypot(p.x - prev.x, p.z - prev.z) < 0.22) {
        prev.end = t;
        continue;
      }
      if (prev && t - prev.t < 0.42) continue;
      const print = { x: p.x, z: p.z, t, end: t };
      this.last[i] = print;
      this.prints.push(print);
      if (this.prints.length > 12) this.prints.shift();
    }
  }
  write(data, time) {
    let n = 0;
    for (const p of this.prints) {
      const age = time - p.end;
      if (age >= 1.9 || time < p.t) continue;
      // A sliding hand only scrapes the surface. It takes time to put weight on it.
      const depth =
        THREE.MathUtils.smoothstep(Math.min(time, p.end) - p.t, 0, 0.17) * (1 - THREE.MathUtils.smoothstep(age, 1.3, 1.9));
      if (depth <= 0) continue;
      data.set([p.x, p.z, depth, 0], 72 + 4 * n++);
    }
    data[71] = n;
  }
}

// First build relief, then differentiate the same heights for light. Include
// a border on each workgroup so the normals agree across group boundaries.
const code = /* wgsl */ `
struct Marks { center: vec2f, count:f32, lumps:f32, hits:array<vec4f,16>, sun:vec3f, palms:f32, prints:array<vec4f,12> }
@group(0) @binding(0) var<uniform> marks:Marks;
@group(0) @binding(1) var bed:texture_2d<f32>;
@group(0) @binding(2) var clods:texture_2d<f32>;
@group(0) @binding(3) var tile:sampler;
@group(0) @binding(4) var dst:texture_storage_2d<rgba8unorm,write>;
@group(0) @binding(5) var pieces:texture_storage_2d<rgba16float,write>;
var<workgroup> seats:array<vec4f,25>;
var<workgroup> heights:array<vec2f,324>;
fn extra(p:vec2f)->vec2f{
  let h=textureSampleLevel(bed,tile,p/${closeSpan}.0,0.0);
  var churn=0.0;
  for(var k=0u;k<u32(marks.count);k++){
    let hit=marks.hits[k];
    let v=(p-hit.xy)/hit.w;
    churn=max(churn,hit.z*(1.0-smoothstep(0.14,1.85,dot(v,v))));
  }
  let q=vec2f(0.8*p.x+0.6*p.y,0.8*p.y-0.6*p.x);
  let clusters=textureSampleLevel(clods,tile,p/6.37,0.5);
  let chunks=textureSampleLevel(clods,tile,p/2.53,1.12);
  let crumbs=textureSampleLevel(clods,tile,q/1.31,1.75);
  let loose=smoothstep(0.51,0.69,h.w);
  let ridge=smoothstep(0.24,0.72,chunks.w*0.55+crumbs.z*0.45);
  var hole=0.0;
  var lip=0.0;
  for(var i=0u;i<u32(marks.palms);i++){
    let palm=marks.prints[i];
    let v=p-palm.xy;
    let d=length(v)+0.034*(chunks.z-0.5)+0.019*(crumbs.y-0.5);
    hole=max(hole,palm.z*(1.0-smoothstep(0.039,0.106,d)));
    lip=max(lip,palm.z*(1.0-smoothstep(0.0,0.08,abs(d-0.105))));
  }
  let broken=max(max(0.018+0.84*loose,churn*(0.23+0.76*ridge)),lip)*(1.0-hole);

  let flakes=textureSampleLevel(clods,tile,q/3.76,0.82);
  let fragments=clusters.x*0.058+max(chunks.x,flakes.x)*(0.031+0.032*ridge)+crumbs.x*0.031;
  // A few centimetres of displaced snow, with dips where weight landed.
  let mound=broken*fragments+churn*((clusters.z-0.54)*0.047+(chunks.z-0.5)*0.012-0.003);
  let print=lip*(0.013+0.066*flakes.x+0.025*crumbs.x)-hole*(0.123+0.018*clusters.z);
  return vec2f(clamp(clamp(4.0*(h.z-0.1),-0.36,0.64)*0.03+marks.lumps*(mound+print), -0.15,0.099),broken);
}
// Four independent numbers per 6.25 cm world cell. Jitter the centre,
// and leave hard patches nearly empty. The same placement drives both
// the mesh and the contact shadow. No CPU readback or per-frame reseeding.
fn seat(cell:vec2i)->vec4f {
  var r=vec4u((bitcast<u32>(cell.x)*2654435761u) ^ (bitcast<u32>(cell.y)*2246822519u))+vec4u(0u,697u,379u,913u);
  r=(r^(r>>vec4u(16u)))*2146121005u;
  r=(r^(r>>vec4u(15u)))*2221713035u;
  let a=vec4f(r>>vec4u(8u))/16777216.0;
  let p=vec2f(cell)/16.0+a.xy/16.0;
  let offset=p-marks.center;
  let loose=extra(p).y;
  let weight=smoothstep(a.z-0.09,a.z+0.09,loose*1.26)*marks.lumps;
  let radius=(0.0026+0.0105*a.w*a.w*a.w*smoothstep(0.14,0.79,loose))*weight;
  return vec4f(offset,radius,fract(a.y*32.79));
}
@compute @workgroup_size(16,16)
fn build(@builtin(global_invocation_id) id:vec3u,@builtin(local_invocation_index) k:u32,@builtin(workgroup_id) group:vec3u){
  for(var i=k;i<324u;i+=256u) {
    let o=vec2f(group.xy*16u+vec2u(i%18u,i/18u))-vec2f(${size / 2 + 0.5});
    heights[i]=extra(marks.center+o/${scale}.0);
  }
  let start=vec2i(floor(marks.center*16.0))-vec2i(${across / 2});
  for(var i=k;i<25u;i+=256u){
    let cell=vec2i(group.xy)*2+vec2i(vec2u(i%5u,i/5u))-1;
    let s=seat(start+cell);
    seats[i]=s;
    if((i%5u==1u || i%5u==2u) && (i/5u==1u || i/5u==2u)){
      textureStore(pieces,cell,s);
    }
  }
  workgroupBarrier();
  let i=19u+k%16u+(k/16u)*18u;
  let slope=vec2f(heights[i+1].x-heights[i-1].x,heights[i+18].x-heights[i-18].x)*${scale / 2}.0;
  let at=(vec2f(id.xy)-vec2f(${size / 2 - 0.5}))/${scale}.0;
  let tileAt=vec2i(floor((marks.center+at)*16.0))-start-vec2i(group.xy)*2;
  let dir=normalize(marks.sun.xz+vec2f(0.0001));
  var shade=0.0;
  for(var y=0;y<3;y++){
    for(var x=0;x<3;x++){
      let slot=tileAt+vec2i(x,y);
      let s=seats[slot.x+5*slot.y];
      let v=at-s.xy;
      let along=clamp(-dot(v,dir),0.0,1.37*s.z);
      let d=length(v+dir*along);
      let ao=(1.0-smoothstep(0.5*s.z,1.42*s.z+0.004,d))*min(1.0,s.z*145.0);
      shade=max(shade,ao);
    }
  }
  // Convex, thin edges let light through. A flat slab at the same
  // elevation does not. Estimate curvature over the adjacent 8 mm.
  let around=0.25*(heights[i+1].x+heights[i-1].x+heights[i+18].x+heights[i-18].x);
  let rim=smoothstep(0.0002,0.003,heights[i].x-around);
  textureStore(dst,id.xy,vec4f(0.502+slope*0.20,0.60+4.0*heights[i].x,0.55+0.40*rim-0.51*shade));
}`;

export class CloseSnow {
  data = new Float32Array(72 + 12 * 4);
  constructor(renderer, bed, brush, dst, pieces) {
    const backend = renderer.backend,
      device = (this.device = backend.device);
    renderer.initTexture(dst);
    renderer.initTexture(pieces);
    this.pipeline = device.createComputePipeline({
      layout: 'auto',
      compute: { module: device.createShaderModule({ code }), entryPoint: 'build' },
    });
    this.buffer = device.createBuffer({ size: this.data.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const repeat = device.createSampler({
      addressModeU: 'repeat',
      addressModeV: 'repeat',
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
    });
    const view = t => backend.get(t).texture.createView();
    this.bind = device.createBindGroup({
      layout: this.pipeline.getBindGroupLayout(0),
      entries: [
        { buffer: this.buffer },
        view(bed),
        view(brush),
        repeat,
        backend.get(dst).texture.createView({ mipLevelCount: 1 }),
        view(pieces),
      ].map((resource, binding) => ({
        resource,
        binding,
      })),
    });
  }
  draw(detail, state, player, sun) {
    this.data[0] = detail.x;
    this.data[1] = detail.y;
    this.data[3] = state.lumps;
    contacts(this.data, player?.ride.tracks, player?.time);
    sun.toArray(this.data, 68);
    this.data[71] = 0;
    player?.hands?.write(this.data, player.time);
    const device = this.device;
    device.queue.writeBuffer(this.buffer, 0, this.data);
    const cmd = device.createCommandEncoder();
    const pass = cmd.beginComputePass();
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, this.bind);
    pass.dispatchWorkgroups(size / 16, size / 16);
    pass.end();
    device.queue.submit([cmd.finish()]);
  }
}

// Add one finer ring at eye level. Reuse the mountain mesh's regular centre,
// sector culling and edge stitching. The previous centre becomes a ring.
export function refine(terrain, enabled) {
  const rings = terrain.rings;
  if (!rings?.length || enabled === !!terrain.snowDay.inner) return;
  const day = terrain.snowDay;
  if (enabled) {
    const [base, hollow] = rings;
    day.shell ??= new THREE.BufferGeometry()
      .setAttribute('position', hollow.geometry.attributes.position)
      .setIndex(hollow.geometry.index);
    const mesh = (day.inner = day.fine ??= new THREE.Mesh(base.geometry, base.material));
    mesh.material = base.material;
    mesh.userData.starts = base.userData.starts;
    mesh.userData.step = base.userData.step / 2;
    mesh.scale.set(mesh.userData.step, 1, mesh.userData.step);
    mesh.frustumCulled = false;
    base.geometry = day.shell;
    base.userData.starts = hollow.userData.starts;
    terrain.group.add(mesh);
    rings.unshift(mesh);
  } else {
    rings.shift();
    rings[0].geometry = day.inner.geometry;
    rings[0].userData.starts = day.inner.userData.starts;
    terrain.group.remove(day.inner);
    day.inner = null;
  }
}
