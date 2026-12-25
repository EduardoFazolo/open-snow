import * as THREE from 'three/webgpu';
import { sample, stances } from './format.js';
import { closeSpan } from './snow-history.js';

// One texel per 1/128 m terrain vertex. The eye can cross a cell
// without moving the snow. Only the fade at the rim follows the lens.
const size = 448;
const scale = 128;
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

// First build relief, then differentiate the same heights for light. Include
// a border on each workgroup so the normals agree across group boundaries.
const code = /* wgsl */ `
struct Marks { center: vec2f, count:f32, lumps:f32, hits:array<vec4f,16> }
@group(0) @binding(0) var<uniform> marks:Marks;
@group(0) @binding(1) var bed:texture_2d<f32>;
@group(0) @binding(2) var clods:texture_2d<f32>;
@group(0) @binding(3) var tile:sampler;
@group(0) @binding(4) var dst:texture_storage_2d<rgba8unorm,write>;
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
  let broken=max(0.1+0.76*loose,churn*(0.57+0.43*ridge));
  let flakes=textureSampleLevel(clods,tile,q/3.76,0.82);
  let fragments=clusters.x*0.054+max(chunks.x,flakes.x)*(0.026+0.024*ridge)+crumbs.x*0.019;
  // A few centimetres of displaced snow, with dips where weight landed.
  return vec2f(clamp((h.z-0.36)*0.03+marks.lumps*(broken*fragments+churn*((clusters.z-0.54)*0.039+(chunks.z-0.5)*0.012-0.003)), -0.03,0.085),broken);
}
@compute @workgroup_size(16,16)
fn build(@builtin(global_invocation_id) id:vec3u,@builtin(local_invocation_index) k:u32,@builtin(workgroup_id) group:vec3u){
  for(var i=k;i<324u;i+=256u) {
    let o=vec2f(group.xy*16u+vec2u(i%18u,i/18u))-vec2f(${size / 2 + 0.5});
    heights[i]=extra(marks.center+o/${scale}.0);
  }
  workgroupBarrier();
  let i=19u+k%16u+(k/16u)*18u;
  let slope=vec2f(heights[i+1].x-heights[i-1].x,heights[i+18].x-heights[i-18].x)*${scale / 2}.0;
  // Convex, thin edges let light through. A flat slab at the same
  // elevation does not. Estimate curvature over the adjacent 8 mm.
  let around=0.25*(heights[i+1].x+heights[i-1].x+heights[i+18].x+heights[i-18].x);
  let rim=smoothstep(0.0002,0.003,heights[i].x-around);
  textureStore(dst,id.xy,vec4f(0.502+slope*0.20,0.25+8.0*heights[i].x,heights[i].y*(0.32+0.68*rim)));
}`;

export class CloseSnow {
  data = new Float32Array(4 + 16 * 4);
  constructor(renderer, bed, brush, dst) {
    const backend = renderer.backend,
      device = (this.device = backend.device);
    renderer.initTexture(dst);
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
      ].map((resource, binding) => ({
        resource,
        binding,
      })),
    });
  }
  draw(detail, state, tracks, time) {
    this.data[0] = detail.x;
    this.data[1] = detail.y;
    this.data[3] = state.lumps;
    contacts(this.data, tracks, time);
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
