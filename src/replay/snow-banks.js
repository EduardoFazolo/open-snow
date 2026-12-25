// Sample the survey at its native 2 m spacing, once per incoming strip.
// The outer map spans 512 m. Leave two samples on each side for the
// gradient gutter and interpolation across strip boundaries.
const side = 260;
// The signed distance across a lane is linear on a straight piste.
// Its second difference measures how tightly the lane turns. At a
// junction reject discontinuities in the along-lane coordinate.
export function turnAt(lanes, k, stride) {
  const a = lanes[k],
    along = lanes[k + 1];
  if (!(Math.abs(a) < 25)) return 0;
  let bend = 0;
  for (let i = 0; i < 4; i++) {
    const j = k + (i < 2 ? 2 : stride) * (i % 2 ? 1 : -1);
    if (!(Math.abs(lanes[j + 1] - along) < 18 && Math.abs(lanes[j] - a) < 10)) return 0;
    bend += lanes[j] - a;
  }
  // Tight turns shelter loose deposits on their inside shoulder.
  const inside = Math.max(0, Math.min(1, (11 - Math.sign(bend) * a) / 10));
  return inside * Math.max(0, Math.min(1, (Math.abs(bend) - 1.1) / 2.6));
}

export function bankField(g, data, x, z, w, h, lanes) {
  const left = Math.floor(x / 2) - 2;
  const top = Math.floor(z / 2) - 2;
  const width = Math.ceil(w / 2) + 4;
  const height = Math.ceil(h / 2) + 4;
  const grid = g.data;
  let k = 0;
  for (let j = top; j < top + height; j++) {
    const v = j - g.north / 2;
    for (let i = left; i < left + width; i++) {
      const u = i - g.west / 2;
      if (u < 2 || v < 2 || u >= g.w - 2 || v >= g.h - 2) {
        data.fill(0, k, k + 4);
        k += 4;
        continue;
      }
      const q = v * g.w + u;
      const l = grid[q - 2],
        r = grid[q + 2],
        a = grid[q - 2 * g.w],
        b = grid[q + 2 * g.w];
      // A hollow collects snow. A convex break has a short lip on
      // the flatter side. Use curvature across the fall line as well.
      const bend = l + r + a + b - 4 * grid[q];
      const sx = (r - l) / 8,
        sz = (b - a) / 8;
      const pitch = Math.sqrt(sx * sx + sz * sz);
      // Bilinear grooming at the centre of the survey sample.
      const c = (v >> 1) * g.cw + (u >> 1),
        dx = (u & 1) * 2 - 1,
        dz = ((v & 1) * 2 - 1) * g.cw;
      const t = g.control;
      data[k++] = (9 * t[c * 4] + 3 * (t[(c + dx) * 4] + t[(c + dz) * 4]) + t[(c + dx + dz) * 4]) / 16;
      data[k++] = pitch * 220;
      data[k++] = 128 + bend * 36;
      // Spare half of the rock mask stores the turn. Interpolate at
      // survey centres, independently of the current strip origin.
      let turn = 0;
      if (lanes && data[k - 3] > 178 && t[c * 4 + 1] < 96) {
        const stride = (g.w >> 2) * 2;
        const i = (u - 1.5) * 0.25,
          j = (v - 1.5) * 0.25;
        const off = (i | 0) * 2 + (j | 0) * stride,
          du = i % 1,
          dv = j % 1;
        turn =
          (1 - dv) * ((1 - du) * turnAt(lanes, off, stride) + du * turnAt(lanes, off + 2, stride)) +
          dv * ((1 - du) * turnAt(lanes, off + stride, stride) + du * turnAt(lanes, off + stride + 2, stride));
      }
      data[k++] = (1 - t[c * 4 + 1] / 255) * (128 + turn * 127);
    }
  }
  return { width, height };
}

// A pile of rounded fragments. The highest exposed cap wins where
// two pieces overlap. Sizes are in metres on a 12 m square.
function pieces(n) {
  const h = new Uint8Array(n * n);
  let seed = 743641;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  function drop(x, y, r) {
    const a = random() * 6.283,
      c = Math.cos(a) / r,
      s = Math.sin(a) / r;
    const aspect = 1 + 0.48 * random(),
      peak = r * (0.51 + 0.48 * random()) * (12 / n) * (255 / 0.3);
    const cut = random() * 0.61 + 0.42;
    for (let j = Math.ceil(y - r); j <= y + r; j++) {
      for (let i = Math.ceil(x - r); i <= x + r; i++) {
        const u = (i - x) * c + (j - y) * s,
          v = ((i - x) * s - (j - y) * c) * aspect;
        const d = 1 - u * u - v * v;
        if (d <= 0) continue;
        const k = (i & (n - 1)) + (j & (n - 1)) * n;
        const cap = Math.min(Math.sqrt(d), cut + 0.21 * u, 1.8 + 1.46 * v);
        h[k] = Math.max(h[k], peak * cap);
      }
    }
  }
  for (let j = 0; j < 520; j++) {
    const x = random() * n,
      y = random() * n;
    const r = ((0.065 + 0.235 * random() ** 2.3) * n) / 12;
    drop(x, y, r);
    for (let i = 0; i < 11; i++) {
      const a = random() * 6.283,
        d = r * (0.75 + 2.25 * random());
      drop(x + d * Math.cos(a), y + d * Math.sin(a), r * (0.14 + 0.51 * random() ** 2));
    }
  }
  return h;
}

function blockMap(device) {
  let n = 512,
    data = pieces(n);
  const texture = device.createTexture({
    size: [n, n],
    format: 'r8unorm',
    mipLevelCount: 5,
    usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING,
  });
  for (let i = 0; i < 5; i++) {
    device.queue.writeTexture({ texture, mipLevel: i }, data, { bytesPerRow: n }, [n, n]);
    for (let j = 0; j < n; j += 2)
      for (let x = 0; x < n; x += 2) {
        const k = j * n + x;
        data[(j * n) / 4 + x / 2] = (data[k] + data[k + 1] + data[k + n] + data[k + n + 1] + 2) >> 2;
      }
    n /= 2;
  }
  return texture;
}

export class Banks {
  data = new Uint8ClampedArray(side * side * 4);
  constructor(device, ground, lanes) {
    this.lanes = lanes;
    this.device = device;
    this.blocks = blockMap(device);
    this.ground = ground;
    this.texture = device.createTexture({
      size: [side, side],
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
  }
  paint(x, z, w, h) {
    const size = bankField(this.ground, this.data, x, z, w, h, this.lanes);
    this.device.queue.writeTexture({ texture: this.texture }, this.data, { bytesPerRow: size.width * 4 }, size);
  }
}

export const banks = /* wgsl */ `
@group(0) @binding(4) var survey:texture_2d<f32>;
@group(0) @binding(5) var blocks:texture_2d<f32>;
fn bank(p:vec2f)->vec2f {
  let at=(p-2.0*floor(strip.origin*0.5)+4.0)/${2 * side}.0;
  let field=textureSampleLevel(survey,tile,at,0.0);
  if(field.x<0.018 || field.w<0.095){return vec2f(0.0);}
  let pitch=field.y*1.16;
  let bend=(field.z-0.502)*7.08;
  let q=vec2f(p.x*0.8-p.y*0.6,p.y*0.8+p.x*0.6);
  // A groomer deposits snow in stretches. Short lobes run out beyond
  // the blade and broken slabs collect on the uphill side of the turn.
  let loads=textureSampleLevel(clods,tile,q/153.0,0.0);
  let drift=textureSampleLevel(clods,tile,p/38.0,0.0);
  let broken=textureSampleLevel(clods,tile,q/14.7,max(0.0,log2(strip.pixel*70.0)));
  let edge=field.x+0.105*(drift.z-0.5)+0.05*(broken.z-0.5);
  let crown=edge-0.455+0.084*(loads.w-0.5)+0.021*(broken.y-0.5);
  let access=smoothstep(-0.012,0.026,crown)*(1.0-smoothstep(0.64,0.766,edge));
  let slope=smoothstep(0.18,0.60,pitch);
  let foot=smoothstep(0.12,1.48,bend);
  // A sudden convex break can still have a high average grooming
  // value. Only its flat shoulder catches the last blade of snow.
  let lip=smoothstep(0.56,1.38,-bend+0.48*(broken.z-0.5))*(1.0-smoothstep(0.31,0.63,pitch));
  let stretch=smoothstep(0.24,0.68,0.75*loads.w+0.25*drift.w);
  let spill=smoothstep(0.13,0.72,0.55*drift.z+0.45*broken.w);
  let stable=1.0-smoothstep(0.61+0.14*spill,0.72+0.13*spill,pitch);
  let plough=access*(0.26+0.91*stretch)*stable*max(0.16+0.34*slope,foot);
  let rim=lip*smoothstep(0.44,0.69,edge)*(1.0-smoothstep(0.952,0.985,field.x))*(0.76+0.24*stretch);
  let amount=strip.lumps*smoothstep(0.02,0.46,strip.tracked)*smoothstep(0.095,0.43,field.w);
  // A shallow fracture on the exposed face leaves a sharp crown
  // above the debris and a soft toe below it.
  let cut=field.x+0.11*(loads.w-0.5)+0.046*(drift.z-0.5)+0.009*(broken.y-0.5);
  let slide=slope*smoothstep(0.43,0.78,loads.z)*smoothstep(0.32,0.324,cut)*(1.0-smoothstep(0.36,0.51,cut));
  let rubble=plough*(0.08+1.20*smoothstep(0.25,0.76,spill))+rim*0.55;
  let fines=textureSampleLevel(clods,tile,p/5.83,max(0.0,log2(strip.pixel*176.0)));
  let chips=textureSampleLevel(clods,tile,q/2.76,max(0.0,log2(strip.pixel*371.0)));
  // Lobes collect at the foot of the slope, with the larger
  // clumps rising above a layer of debris. Warp only at metre scale.
  var heap=0.0;
  if(rubble>0.001){
    let big=textureSampleLevel(blocks,tile,(q+0.36*drift.zw)/12.0,log2(strip.pixel*43.0)).x;
    let small=textureSampleLevel(blocks,tile,(p-0.18*drift.wz)/5.21,log2(strip.pixel*98.0)).x;
    heap=max(0.295*big,0.145*small)+0.036*small;
  }
  let coarse=heap+0.059*fines.x+0.026*chips.x;
  let height=rubble*(0.043+coarse)+rim*(0.235+0.094*broken.z);
  // Shallow fragments abandoned by earlier passes. At a tight
  // bend, braking riders shovel a deeper bed across the run.
  let busy=smoothstep(0.22,0.83,strip.tracked)*smoothstep(0.54,0.85,field.x);
  let turn=smoothstep(0.51,0.93,field.w);
  let crumbs=textureSampleLevel(clods,tile,p/1.89,max(0.0,log2(strip.pixel*538.0)));
  let dust=0.018*crumbs.x+0.006*chips.x+0.005*fines.x;
  let catchment=busy*turn*(0.13+1.06*spill);
  let churn=dust*busy*(0.07+1.11*broken.w)+catchment*(0.031*fines.x+0.035*chips.x+0.017*broken.x);
  let loose=rubble*(0.078+coarse*1.37)+0.15*rim+busy*0.009+churn*3.7;
  return amount*vec2f(height-0.033*slide+churn,min(0.48,loose));
}`;
