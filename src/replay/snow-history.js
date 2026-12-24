import * as THREE from 'three/webgpu';
import { SnowPaths, STRIDE } from './snow-paths.js';

const size = 3072,
  levels = 5,
  block = 1 << (levels - 1);
export const closeSpan = 32,
  wideSpan = 320;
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
}
@vertex fn ribbon(@builtin(vertex_index) i:u32, @location(0) a:vec4f, @location(1) b:vec4f,
                  @location(2) push:vec4f,@location(3) path:vec4f) -> V {
  let t=f32(i>>1u)*0.25;
  let u=1.0-t;
  let dir=mix(a.z,b.z,t);
  // Hermite centre line with shared tangents, subdivided every half metre.
  let p=mix(a.xy-strip.origin,b.xy-strip.origin,t*t*(3.0-2.0*t))+2.0*t*u*(u*vec2f(cos(a.z),sin(a.z))-t*vec2f(cos(b.z),sin(b.z)));
  let width=mix(a.w,b.w,t);
  let across=(path.x+width*1.55+0.17)*select(-1.0,1.0,(i&1u)!=0u);
  let edge=(p+vec2f(-sin(dir),cos(dir))*across)/strip.pixel+1.0;
  var v:V;
  v.clip=vec4f((edge/strip.dims*2.0-1.0)*vec2f(1,-1),0,1);
  v.profile=vec4f(across,width,mix(push.x,push.y,t),mix(push.z,push.w,t));
  v.path=vec4f(path.xyz,(path.w+t)*2.0);
  return v;
}
@group(0) @binding(2) var clods: texture_2d<f32>;
@group(0) @binding(3) var tile: sampler;
@fragment fn cut(v:V)->@location(0) vec4f {
  let d=v.profile.x-sign(v.profile.x)*v.path.x;
  let w=v.profile.y;
  let skid=smoothstep(0.055,0.26,w);
  let outer=clamp(0.5+sign(d)*v.profile.w,0.0,1.0);
  let outside=abs(d)-w;
  let aa=max(strip.pixel*0.55,0.009);
  let floor1=1.0-smoothstep(-aa,aa,outside);
  let lip=0.026+0.074*skid+0.016*outer;
  let ridge=1.0-smoothstep(0.0,lip+aa,abs(outside-lip*0.7));
  let bank=(1.0-smoothstep(0.0,0.16+skid*0.14,abs(outside-lip)))*(0.28+outer*0.72);
  let xz=vec2f(v.profile.x,v.path.w)+v.path.y;
  let coarse=select(0.0,1.0,strip.pixel>0.02);
  let big=textureSampleLevel(clods,tile,xz/4.4,coarse*3.0).r;
  let bits=textureSampleLevel(clods,tile,xz/1.64,coarse*4.0).r;
  let loose=(big*0.83+bits*0.53)*bank*strip.lumps;
  let bumps=textureSampleLevel(clods,tile,xz/16.5,coarse*2.0).r;
  let force=min(1.0,v.profile.z*(0.43+0.87*v.path.z/strip.tracked)*(0.69+2.0*bumps));
  let blade=(1.0-smoothstep(0.0,0.008+aa,abs(outside+0.007)))*outer;
  let coverage=clamp(force*(floor1*(1.0+strip.scraped*0.7)+ridge*0.47+loose*1.7),0.0,1.0);
  let depth=-(0.011+0.007*skid)*floor1-0.014*blade+(0.008+0.020*skid)*ridge*(0.25+0.75*outer)*strip.lumps+0.063*loose;
  let tone=-floor1*(0.035+0.02*strip.scraped)+0.10*ridge+0.55*loose; // pressed snow is as white as loose snow: its edges show it, not its colour
  return vec4f(0.36*coverage+depth*force*10.0,0.5*coverage+tone*force,0.0,coverage);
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
  constructor(renderer, ground, lanes, bed, near, far) {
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
    const scratch = device
      .createTexture({
        size: [size + 2, size + 2],
        format: 'rgba8unorm',
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      })
      .createView();
    this.scratch = scratch;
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
      device.createSampler({ addressModeU: 'repeat', addressModeV: 'repeat', magFilter: 'linear', minFilter: 'linear' }),
    );
    const code = device.createShaderModule({ code: finish });
    this.reduce = ['gradient', 'down'].map(entryPoint =>
      device.createComputePipeline({ layout: 'auto', compute: { module: code, entryPoint } }),
    );
    this.levels = [near, far].map((tex, i) => {
      const gpu = view(tex);
      const mips = Array.from({ length: levels }, (_, m) => gpu.createView({ baseMipLevel: m, mipLevelCount: 1 }));
      return {
        pixel: (i ? wideSpan : closeSpan) / size,
        groups: mips.map((v, m) => bind(this.reduce[m ? 1 : 0], unif, m ? mips[m - 1] : scratch, v)),
      };
    });
  }
  follow({ x, z }, state) {
    const { x: oldX, z: oldZ } = this.levels[1];
    if (x !== this.lastX || z !== this.lastZ) this.paths.advance();
    this.lastX = x;
    this.lastZ = z;

    for (const level of this.levels) {
      const center = v => Math.round(v / (level.pixel * block)) * block - size / 2;
      for (const rect of strips(level, center(x), center(z))) this.draw(level, state, ...rect);
    }
    if (this.levels[1].x !== oldX || this.levels[1].z !== oldZ) {
      this.paths.trim(x, z, wideSpan / 2);
    }
  }
  draw(level, state, x, z, w, h) {
    const { pixel, groups } = level;
    // Bounds include one full segment and its widest stop plus the gutter.
    const left = x * pixel - 4,
      top = z * pixel - 4,
      width = w * pixel + 8,
      height = h * pixel + 8;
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
        // A stop can throw material up to 1.4 m beyond the centre line.
        const x0 = data[i],
          z0 = data[i + 1],
          x1 = data[i + 4],
          z1 = data[i + 5];
        const reach = 0.55 + data[i + 12] + 1.55 * Math.max(data[i + 3], data[i + 7]);
        if (
          Math.max(x0, x1) + reach < left + 4 ||
          Math.min(x0, x1) - reach > left + width - 4 ||
          Math.max(z0, z1) + reach < top + 4 ||
          Math.min(z0, z1) - reach > top + height - 4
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
    const pass = cmd.beginRenderPass({ colorAttachments: [{ view: this.scratch, loadOp: 'load', storeOp: 'store' }] });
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
    groups.forEach((group, i) => {
      cs.setPipeline(this.reduce[i ? 1 : 0]);
      cs.setBindGroup(0, group);
      cs.dispatchWorkgroups(Math.ceil(w / (8 << i)), Math.ceil(h / (8 << i)));
    });
    cs.end();
    device.queue.submit([cmd.finish()]);
  }
}
