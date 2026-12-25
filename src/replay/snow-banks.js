// Sample the survey at its native 2 m spacing, once per incoming strip.
// The outer map spans 512 m. Leave two samples on each side for the
// gradient gutter and interpolation across strip boundaries.
const side = 260;
export function bankField(g, data, x, z, w, h) {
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
      data[k++] = 255 - t[c * 4 + 1];
    }
  }
  return { width, height };
}

export class Banks {
  data = new Uint8ClampedArray(side * side * 4);
  constructor(device, ground) {
    this.device = device;
    this.ground = ground;
    this.texture = device.createTexture({
      size: [side, side],
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
  }
  paint(x, z, w, h) {
    const size = bankField(this.ground, this.data, x, z, w, h);
    this.device.queue.writeTexture({ texture: this.texture }, this.data, { bytesPerRow: size.width * 4 }, size);
  }
}

export const banks = /* wgsl */ `
@group(0) @binding(4) var survey:texture_2d<f32>;
fn bank(p:vec2f)->vec2f {
  let at=(p-2.0*floor(strip.origin*0.5)+4.0)/${2 * side}.0;
  let field=textureSampleLevel(survey,tile,at,0.0);
  if(field.x<0.018 || field.x>0.985 || field.w<0.19){return vec2f(0.0);}
  let pitch=field.y*1.16;
  let bend=(field.z-0.502)*7.08;
  let q=vec2f(p.x*0.8-p.y*0.6,p.y*0.8+p.x*0.6);
  // A groomer deposits snow in stretches. Short lobes run out beyond
  // the blade and broken slabs collect on the uphill side of the turn.
  let loads=textureSampleLevel(clods,tile,q/153.0,0.0);
  let drift=textureSampleLevel(clods,tile,p/38.0,0.0);
  let broken=textureSampleLevel(clods,tile,q/14.7,max(0.0,log2(strip.pixel*70.0)));
  let edge=field.x+0.105*(drift.z-0.5)+0.05*(broken.z-0.5);
  let access=smoothstep(0.17,0.48,edge)*(1.0-smoothstep(0.67,0.85,edge));
  let slope=smoothstep(0.18,0.60,pitch);
  let foot=smoothstep(0.12,1.48,bend);
  // A sudden convex break can still have a high average grooming
  // value. Only its flat shoulder catches the last blade of snow.
  let lip=smoothstep(0.56,1.38,-bend+0.48*(broken.z-0.5))*(1.0-smoothstep(0.31,0.63,pitch));
  let stretch=smoothstep(0.24,0.68,0.75*loads.w+0.25*drift.w);
  let spill=smoothstep(0.13,0.72,0.55*drift.z+0.45*broken.w);
  let stable=1.0-smoothstep(0.52+0.14*spill,0.80+0.12*spill,pitch);
  let plough=access*(0.19+0.97*stretch)*stable*max(0.16+0.34*slope,foot);
  let rim=lip*smoothstep(0.44,0.69,edge)*(1.0-smoothstep(0.952,0.985,field.x))*(0.76+0.24*stretch);
  let amount=strip.lumps*smoothstep(0.02,0.46,strip.tracked)*smoothstep(0.19,0.86,field.w);
  // A shallow fracture on the exposed face leaves a sharp crown
  // above the debris and a soft toe below it.
  let cut=field.x+0.11*(loads.w-0.5)+0.046*(drift.z-0.5)+0.009*(broken.y-0.5);
  let slide=slope*smoothstep(0.43,0.78,loads.z)*smoothstep(0.32,0.324,cut)*(1.0-smoothstep(0.36,0.51,cut));
  let rubble=plough*(0.28+1.35*spill)+rim*0.6;
  let fines=textureSampleLevel(clods,tile,p/5.83,max(0.0,log2(strip.pixel*176.0)));
  let chips=textureSampleLevel(clods,tile,q/2.76,max(0.0,log2(strip.pixel*371.0)));
  let coarse=0.25*drift.x+0.159*broken.x+0.087*fines.x+0.038*chips.x;
  let height=rubble*(0.043+coarse)+rim*(0.235+0.094*broken.z);
  return amount*vec2f(height-0.033*slide,min(0.48,rubble*(0.078+coarse*1.37)+0.15*rim));
}`;
