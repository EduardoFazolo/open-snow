import * as THREE from 'three/webgpu';
import { SnowPaths, STRIDE } from './snow-paths.js';

const size = 3072,
  levels = 5,
  block = 1 << (levels - 1);
export const closeSpan = 32,
  midSpan = 112,
  wideSpan = 416;
const header = /* wgsl */ `
struct Strip { origin: vec2f, pixel: f32, lumps: f32, dims: vec2f, offset: vec2i, west: vec2f, scraped: f32, tracked: f32 }
@group(0) @binding(0) var<uniform> strip: Strip;
`;
const paint =
  header +
  /* wgsl */ `
@group(0) @binding(1) var lanes: texture_2d<f32>;
@vertex fn quad(@builtin(vertex_index) i:u32) -> @builtin(position) vec4f {
  return vec4f(f32((i<<1u)&2u)*2.0-1.0,f32(i&2u)*2.0-1.0,0,1);
}
@fragment fn groom(@builtin(position) p:vec4f) -> @location(0) vec4f {
  var h=0.0;
  if (strip.pixel<0.02) {
    let t=(strip.origin+(p.xy-1.0)*strip.pixel-strip.west)/8.0-0.5;
    let i=vec2i(floor(t));
    let a=textureLoad(lanes,i,0).x; let b=textureLoad(lanes,i+vec2i(1,0),0).x;
    let c=textureLoad(lanes,i+vec2i(0,1),0).x; let d=textureLoad(lanes,i+vec2i(1),0).x;
    if (abs(a)<60.0 && max(max(a,b),max(c,d))-min(min(a,b),min(c,d))<13.0) {
      let lane=mix(mix(a,b,fract(t.x)),mix(c,d,fract(t.x)),fract(t.y));
      h=0.0013*cos(139.63*lane);
    }
  }
  return vec4f(0.36+h*10.0,0.5,0,1);
}
struct V {
  @builtin(position) clip: vec4f,
  @location(0) profile: vec4f,
  @location(1) path: vec4f,
  @location(2) end: f32,
}
@vertex fn ribbon(@builtin(vertex_index) i:u32, @location(0) a:vec4f, @location(1) b:vec4f,
                  @location(2) push:vec4f,@location(3) path:vec4f) -> V {
  let t=f32(i>>1u)*0.25;
  let u=1.0-t;
  let dir=mix(a.z,b.z,t);
  // Hermite centre line with shared tangents, subdivided every half metre.
  let p=mix(a.xy-strip.origin,b.xy-strip.origin,t*t*(3.0-2.0*t))+2.0*t*u*(u*vec2f(cos(a.z),sin(a.z))-t*vec2f(cos(b.z),sin(b.z)));
  let width=mix(a.w,b.w,t);
  let across=(path.x+width*1.32+0.24)*select(-1.0,1.0,(i&1u)!=0u);
  let edge=(p+vec2f(-sin(dir),cos(dir))*across)/strip.pixel+1.0;
  var v:V;
  v.clip=vec4f((edge/strip.dims*2.0-1.0)*vec2f(1,-1),0,1);
  v.profile=vec4f(across,width,mix(push.x,push.y,t),mix(push.z,push.w,t));
  v.path=vec4f(path.xyz,(abs(path.w)+t)*2.0);
  v.end=select(2.0,2.0*u,path.w<0.0);
  return v;
}
@group(0) @binding(2) var clods: texture_2d<f32>;
@group(0) @binding(3) var tile: sampler;
@fragment fn cut(v:V)->@location(0) vec4f {
  let x=v.profile.x;
  let w=v.profile.y;
  let skid=smoothstep(0.08,0.46,w);
  // The feet close into one scrape when both edges break loose.
  let d=x-sign(x)*v.path.x*(1.0-smoothstep(0.07,0.21,w));
  let outer=clamp(0.5+sign(d)*v.profile.w,0.0,1.0);
  let along=v.path.w;
  let uv=vec2f(x+along*0.27,along-x*0.27)+v.path.y;
  let lod=log2(strip.pixel*112.0);
  let broken=textureSampleLevel(clods,tile,uv*0.38,lod+0.5);
  let slow=textureSampleLevel(clods,tile,uv*vec2f(0.13,0.051),max(0.0,lod-1.0));
  // Riders break the same soft deposits, while hard crust resists them.
  // Use world coordinates for that layer, independent of ribbon orientation.
  let world=strip.origin+(v.clip.xy-1.0)*strip.pixel;
  let crust=textureSampleLevel(clods,tile,world/27.0,0.0);
  let chips=textureSampleLevel(clods,tile,uv*0.89,lod+1.65);
  // Undercut at a bitten edge, then a low shelf where the blade was flat.
  let tear=(broken.y-0.5)*0.043+(broken.z-0.5)*(0.032+0.22*skid);
  let end=w*0.62+0.15-v.end+0.28*d;
  let outside=max(abs(d)-w,end)-tear*(0.45+outer);
  let stop=smoothstep(-0.45,0.0,end);
  let aa=strip.pixel*0.65+0.002;
  let base=1.0-smoothstep(-aa,aa,outside);
  let blade=1.0-smoothstep(0.0,aa+0.014,abs(outside+0.007));
  let bite=mix(0.19,1.0,max(outer,stop));
  // Outside ski carries more of the weight. In easy turns the
  // unweighted ski often leaves only a few broken marks.
  let balance=select(1.0,1.0+0.54*sign(x)*v.profile.w*(1.0-skid),v.path.x>0.0);
  let load=v.profile.z*(0.52+0.68*v.path.z/strip.tracked)*balance;
  let pressure=min(1.0,load*(0.29+1.18*slow.w+0.34*broken.w));
  let grip=smoothstep(0.12,0.75,slow.z*0.66+broken.w*0.34+load*0.24);
  let cut=pressure*grip;
  let hard=smoothstep(0.25,0.85,0.54*slow.z+0.46*broken.z);
  let scrape=base*min(1.0-0.42*skid*hard,cut*(0.83+strip.scraped*(0.68+0.52*skid)));
  let depth=-(0.004+0.013*pressure+0.002*skid)*scrape-0.011*blade*bite*cut;
  // Chunks stay in irregular drifts below a turn. Narrow cuts shed only
  // a thin rim. Side-slips and stops plough a much wider, broken bank.
  let width=(0.038+0.245*skid)*(0.44+1.12*broken.w);
  let lip=1.0-smoothstep(0.0,width+aa,abs(outside-width*0.53));
  let bank=(1.0-smoothstep(0.0,width+0.125+aa,abs(outside-width*0.6)))*(1.0-base*0.95);
  let pile=(bite+stop*0.75)*strip.lumps*min(1.0,load*1.37)*(0.05+0.80*slow.z+0.67*hard);
  let drift=smoothstep(0.28,0.76,crust.w*0.68+crust.z*0.32);
  let pieces=(broken.x+chips.x*0.89)*bank*pile*(0.48+1.06*drift);
  let raised=(0.006+skid*0.027)*lip*pile*broken.z+0.043*pieces;
  let coverage=clamp(scrape+pile*lip*0.3+pieces*1.8,0.0,1.0);
  // Store loose material separately. Smooth bottoms keep their albedo.
  return vec4f(0.36*coverage+(depth+raised)*10.0,0.5*coverage+min(0.48,raised*13.0),0.0,coverage);
}`;

// Reduce just the new strips into a mip chain of gradient, height and
// compaction. The gutter supplies the samples on both sides of each join.
const finish =
  header +
  /* wgsl */ `
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var dst: texture_storage_2d<rgba8unorm,write>;
fn heightAt(i:vec2i)->f32 { return textureLoad(src,i,0).x; }
@compute @workgroup_size(8,8) fn gradient(@builtin(global_invocation_id) id:vec3u){
  let i=vec2i(id.xy)+1;
  let dh=vec2f(heightAt(i+vec2i(1,0))-heightAt(i-vec2i(1,0)),heightAt(i+vec2i(0,1))-heightAt(i-vec2i(0,1)));
  let h=textureLoad(src,i,0).xy;
  textureStore(dst,(strip.offset+vec2i(id.xy))%vec2i(textureDimensions(dst)),vec4f(0.502+dh*(0.05/strip.pixel),h));
}
@compute @workgroup_size(8,8) fn down(@builtin(global_invocation_id) id:vec3u){
  let n=vec2i(textureDimensions(dst));
  let scale=${size}/n.x;
  if(any(vec2i(id.xy)*scale>=vec2i(strip.dims)-2)){return;}
  let i=(strip.offset/scale+vec2i(id.xy))%n;
  let q=2*i;
  let m=(textureLoad(src,q,0)+textureLoad(src,q+vec2i(1,0),0)+textureLoad(src,q+vec2i(0,1),0)+textureLoad(src,q+1,0))*0.25;
  textureStore(dst,i,m);
}`;

export function snowMap() {
  return Object.assign(new THREE.StorageTexture(size, size), {
    generateMipmaps: true,
    // WGSL shares the terrain’s repeat/trilinear sampler. Suppress Three's
    // unused per-map samplers to fit the 16-sampler fragment limit.
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
  });
}

// Two disjoint rectangles when moving diagonally, one full square on a seek.
export function strips(level, x, z) {
  const a = level.x,
    b = level.z;
  level.x = x;
  level.z = z;
  if (a == null || Math.abs(x - a) >= size || Math.abs(z - b) >= size) return [[x, z, size, size]];
  const rects = [];
  if (a !== x) rects.push([x < a ? x : a + size, z, Math.abs(x - a), size]);
  if (b !== z) rects.push([Math.max(x, a), z < b ? z : b + size, size - Math.abs(x - a), Math.abs(z - b)]);
  return rects;
}

export class SnowHistory {
  constructor(renderer, ground, lanes, bed, near, middle, far) {
    this.paths = new SnowPaths(ground, lanes.image.data);
    const backend = renderer.backend,
      device = (this.device = backend.device);
    const view = t => {
      renderer.initTexture(t);
      return backend.get(t).texture;
    };
    const bind = (pipeline, ...resources) =>
      device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: resources.map((resource, binding) => ({ binding, resource })).filter(e => e.resource),
      });
    const unif = {
      buffer: (this.settings = device.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST })),
    };
    // A moving edge is only one or two blocks wide. Give it a matching
    // render target so tile GPUs needn't load and store a full 3072² image.
    const scratch = (w, h) =>
      device
        .createTexture({
          size: [w + 2, h + 2],
          format: 'rgba8unorm',
          usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
        })
        .createView();
    this.scratch = [scratch(size, size), scratch(block * 2, size), scratch(size, block * 2)];
    const module = device.createShaderModule({ code: paint });
    const pipeline = (vertex, fragment, buffers, blend) =>
      device.createRenderPipeline({
        layout: 'auto',
        vertex: { module, entryPoint: vertex, buffers },
        fragment: { module, entryPoint: fragment, targets: [{ format: 'rgba8unorm', blend }] },
        primitive: { topology: 'triangle-strip' },
      });
    this.groom = pipeline('quad', 'groom', []);
    this.base = bind(this.groom, unif, view(lanes).createView());
    // Premultiplied alpha applies h' = (1-coverage)*h + profile in rider order.
    const color = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' };
    this.ribbon = pipeline(
      'ribbon',
      'cut',
      [
        {
          arrayStride: STRIDE * 4,
          stepMode: 'instance',
          attributes: [0, 1, 2, 3].map(i => ({ shaderLocation: i, offset: i * 16, format: 'float32x4' })),
        },
      ],
      { color, alpha: color },
    );
    this.coat = bind(
      this.ribbon,
      unif,
      null,
      view(bed).createView(),
      device.createSampler({
        addressModeU: 'repeat',
        addressModeV: 'repeat',
        magFilter: 'linear',
        minFilter: 'linear',
        mipmapFilter: 'linear',
      }),
    );
    const code = device.createShaderModule({ code: finish });
    this.reduce = ['gradient', 'down'].map(entryPoint =>
      device.createComputePipeline({ layout: 'auto', compute: { module: code, entryPoint } }),
    );
    this.levels = [near, middle, far].map((tex, i) => {
      const gpu = view(tex);
      const mips = Array.from({ length: levels }, (_, m) => gpu.createView({ baseMipLevel: m, mipLevelCount: 1 }));
      return {
        pixel: [closeSpan, midSpan, wideSpan][i] / size,
        gradient: this.scratch.map(v => bind(this.reduce[0], unif, v, mips[0])),
        groups: mips.slice(1).map((v, m) => bind(this.reduce[1], unif, mips[m], v)),
      };
    });
  }
  follow({ x, z }, state) {
    const { x: oldX, z: oldZ } = this.levels[2];
    if (x !== this.lastX || z !== this.lastZ) this.paths.advance();
    this.lastX = x;
    this.lastZ = z;

    let updated = false;
    for (const level of this.levels) {
      const center = v => Math.round(v / (level.pixel * block)) * block - size / 2;
      const i = center(x),
        j = center(z);
      // The two wider maps have an unused border of at least 2 m. Stagger
      // their edge updates within it. Seeks always repaint immediately.
      const delta = Math.max(Math.abs(i - level.x), Math.abs(j - level.z));
      if (updated && level.x != null && delta === block && !level.deferred) {
        level.deferred = true;
        continue;
      }
      level.deferred = false;
      for (const rect of strips(level, i, j)) {
        this.draw(level, state, ...rect);
        updated = true;
      }
    }
    if (this.levels[2].x !== oldX || this.levels[2].z !== oldZ) {
      this.paths.trim(x, z, wideSpan / 2);
    }
  }
  draw(level, state, x, z, w, h) {
    const { pixel, groups } = level;
    // Bounds include one full segment and its widest stop plus the gutter.
    const margin = 5;
    const left = x * pixel - margin,
      top = z * pixel - margin,
      width = w * pixel + 2 * margin,
      height = h * pixel + 2 * margin;
    // Keep a sorted candidate list just beyond each advancing edge. Most
    // updates only need to cull a few metres of its segments.
    const axis = w < h ? 'vertical' : 'horizontal';
    const cache = level[axis];
    const pad = pixel < 0.02 ? 3 : 6;
    let paths;
    if (
      cache &&
      cache.tracked === state.tracked &&
      left >= cache.x &&
      top >= cache.z &&
      left + width <= cache.right &&
      top + height <= cache.bottom
    ) {
      paths = cache.paths;
    } else {
      const full = w === size && h === size;
      const reach = full ? pad + 4 : pad;
      paths = this.paths.collect(left - reach, top - reach, width + 2 * reach, height + 2 * reach, state.tracked);
      if (!full)
        level[axis] = {
          x: left - pad,
          z: top - pad,
          right: left + width + pad,
          bottom: top + height + pad,
          paths,
          tracked: state.tracked,
        };
    }
    let n = 0;
    for (const p of paths) n += p.data.length;
    const device = this.device;
    if (!this.data || this.data.length < n) {
      this.data = new Float32Array(Math.max(n * 1.1, 65536));
      this.vertex?.destroy();
      this.vertex = device.createBuffer({ size: this.data.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    }
    let end = 0;
    for (const path of paths) {
      if (path.right < left || path.left > left + width || path.bottom < top || path.top > top + height) continue;
      const data = path.data;
      for (let i = 0; i < data.length; i += STRIDE) {
        if (data[i] < left || data[i] > left + width || data[i + 1] < top || data[i + 1] > top + height) continue;
        // A stop can throw material up to 1.9 m beyond the centre line.
        const x0 = data[i],
          z0 = data[i + 1],
          x1 = data[i + 4],
          z1 = data[i + 5];
        const reach = 0.68 + data[i + 12] + 1.32 * Math.max(data[i + 3], data[i + 7]);
        if (
          Math.max(x0, x1) + reach < left + margin ||
          Math.min(x0, x1) - reach > left + width - margin ||
          Math.max(z0, z1) + reach < top + margin ||
          Math.min(z0, z1) - reach > top + height - margin
        )
          continue;
        for (let j = 0; j < STRIDE; j++) this.data[end++] = data[i + j];
      }
    }
    const { west, north } = this.paths.ground;
    const cfg = new Float32Array([
      x * pixel,
      z * pixel,
      pixel,
      state.lumps,
      w + 2,
      h + 2,
      0,
      0,
      west,
      north,
      state.scraped,
      state.tracked,
    ]);
    new Int32Array(cfg.buffer).set([((x % size) + size) % size, ((z % size) + size) % size], 6);
    device.queue.writeBuffer(this.settings, 0, cfg);
    if (end) device.queue.writeBuffer(this.vertex, 0, this.data, 0, end);
    const cmd = device.createCommandEncoder();
    const target = w <= block * 2 ? 1 : h <= block * 2 ? 2 : 0;
    const pass = cmd.beginRenderPass({ colorAttachments: [{ view: this.scratch[target], loadOp: 'clear', storeOp: 'store' }] });
    pass.setViewport(0, 0, w + 2, h + 2, 0, 1);
    pass.setScissorRect(0, 0, w + 2, h + 2);
    pass.setPipeline(this.groom);
    pass.setBindGroup(0, this.base);
    pass.draw(3);
    if (end) {
      pass.setPipeline(this.ribbon);
      pass.setBindGroup(0, this.coat);
      pass.setVertexBuffer(0, this.vertex);
      pass.draw(10, end / STRIDE);
    }
    pass.end();
    const cs = cmd.beginComputePass();
    cs.setPipeline(this.reduce[0]);
    cs.setBindGroup(0, level.gradient[target]);
    cs.dispatchWorkgroups(w / 8, h / 8);
    cs.setPipeline(this.reduce[1]);
    groups.forEach((group, i) => {
      cs.setBindGroup(0, group);
      cs.dispatchWorkgroups(Math.ceil(w / (16 << i)), Math.ceil(h / (16 << i)));
    });
    cs.end();
    device.queue.submit([cmd.finish()]);
  }
}
