import { Banks, banks, surveyed, spare } from './snow-banks.js';
import * as THREE from 'three/webgpu';
import { SnowPaths, STRIDE } from './snow-paths.js';
import { maps } from '../graphics.js';
import { rim } from '../snow/rim.js';
import { NOISE } from '../wobble/noise.js';
import { traces } from '../snow/traces.js';
import { his, HIS } from '../wobble/trail.js';

const full1 = maps === 2 ? 3072 : 1536, size = full1, // weak machines keep them half as fine (src/graphics.js)
  levels = 5,
  HOP = maps === 2 ? 64 : 32; // points the maps move on at a time: 0.67, 2.3 and 10.7 m, less than what their rims leave free (the ground reads them 15.5, 54 and 247 m out). A multiple of 16, for the smaller copies. In steps of 16 the many short jobs cost more than what they painted
export const LOW = 0.1; // the three wider maps hold heights from so many metres below the snow to 0.4 m above that. At 0.04 every deep track was cut off flat: from 6 m on it had no walls and threw no shade
export const closeSpan = 32,
  midSpan = 112,
  wideSpan = 512;
/** Code that reads these maps, the scan of crumbs or the lumps (`map`) counts its fineness for the full ones: in half as fine a map the same spot lies one step lower. */
export const fitted = code => {
  if (maps === 2) return code;
  let out = '';
  for (const part of code.split(/(?=textureSampleLevel\((?:bed|middle|distant|close|wide|crumb|map),)/)) {
    if (!part.startsWith('textureSampleLevel(')) { out += part; continue; }
    let i = 18, deep = 0;
    do deep += part[i] === '(' ? 1 : part[i] === ')' ? -1 : 0; while (deep && ++i);
    out += part.slice(0, i) + ' - 1.0' + part.slice(i);
  }
  return out;
};
const header = /* wgsl */ `
struct Strip { origin: vec2f, pixel: f32, lumps: f32, dims: vec2f, offset: vec2i, west: vec2f, scraped: f32, tracked: f32, calm: f32, broken: f32, kept: f32, combed: f32 }
@group(0) @binding(0) var<uniform> strip: Strip;
`;
const paint =
  header +
  banks +
  /* wgsl */ `
@group(0) @binding(1) var lanes: texture_2d<f32>;
@vertex fn quad(@builtin(vertex_index) i:u32) -> @builtin(position) vec4f {
  return vec4f(f32((i<<1u)&2u)*2.0-1.0,f32(i&2u)*2.0-1.0,0,1);
}
fn combed(b:f32,left:f32)->f32 { return select(b,0.1*left+0.9*min(1.0,b),strip.combed>0.5); } // left: how much of the ribs still stands. See looseOf
@fragment fn groom(@builtin(position) p:vec4f) -> @location(0) vec4f {
  var h=0.0; LUMPS
  if (strip.pixel<0.02) {
    let t=(strip.origin+(p.xy-1.0)*strip.pixel-strip.west)/8.0-0.5;
    let i=vec2i(floor(t))+LANES;
    let a=textureLoad(lanes,i,0).x; let b=textureLoad(lanes,i+vec2i(1,0),0).x;
    let c=textureLoad(lanes,i+vec2i(0,1),0).x; let d=textureLoad(lanes,i+vec2i(1),0).x;
    if (abs(a)<60.0 && max(max(a,b),max(c,d))-min(min(a,b),min(c,d))<13.0) {
      let lane=mix(mix(a,b,fract(t.x)),mix(c,d,fract(t.x)),fract(t.y));
      // Rib remnants are short and very shallow once the run has seen traffic.
      let ribs=textureSampleLevel(clods,tile,(strip.origin+(p.xy-1.0)*strip.pixel)/9.0,1.0);
      h=0.00125*cos(139.63*lane+2.5*ribs.z)*smoothstep(0.22,0.74,ribs.w)*(1.0-0.82*strip.tracked);
      // Only where the machine really was: the lanes are known sixty metres to both sides of a run, and thin parallel lines ran through all the deep snow beside it.
      h*=smoothstep(0.35,0.80,textureSampleLevel(survey,tile,(strip.origin+(p.xy-1.0)*strip.pixel-2.0*floor(strip.origin*0.5)+SPARE)/SURVEY,0.0).x);
    }
  }
  if (strip.calm>0.0) { h=0.0; } // free riding: the ribs are drawn dot by dot in wbCombed (src/wobble/look.js), here only stands where they are left
  let pile=bank(strip.origin+(p.xy-1.0)*strip.pixel);
  // Free riding: green says how much broken snow lies here. 0.75 is what the ground itself holds (src/snow/chop.js), 0.5 swept clean, 1 thrown up at an edge.
  if(strip.broken>0.0){BROKEN return vec4f(0.36+min(0.0,pile.x)*10.0,min(1.0,0.75+pile.y),max(0.0,pile.x-max(0.0,pile.x-0.043)*0.88)/0.095,max(0.0,pile.x-0.043)*0.88/0.31);}
  // Boots and edges crush the loose top, leaving the compacted
  // body of the deposit below. Alpha is unchanged by later strokes.
  let body=max(0.0,pile.x-0.043)*0.88;
  LAID
  return vec4f(0.36+(h+min(0.0,pile.x))*10.0,0.5+pile.y,max(0.0,pile.x-body)/0.095,body/0.31);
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
  let long1=select(2.0,distance(a.xy,b.xy),path.y<=HISf); // his own pieces are not all two metres long
  let p=mix(a.xy-strip.origin,b.xy-strip.origin,t*t*(3.0-2.0*t))+long1*t*u*(u*vec2f(cos(a.z),sin(a.z))-t*vec2f(cos(b.z),sin(b.z)));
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
@fragment fn cut(v:V)->@location(0) vec4f { TRACES return clamp(stroke1(v),vec4f(0.0),vec4f(1.0)); } // a picture of whole numbers does it by itself, a finer one does not
fn stroke1(v:V)->vec4f {
  let x=v.profile.x;
  // The sweep of a braking board controls how much it scrapes.
  // Only the edge bites into a packed run, even in a wide skid.
  let sweep=v.profile.y;
  let skid=smoothstep(0.08,0.46,sweep);
  let groove=smoothstep(0.86,0.96,fract(v.path.y));
  let w=select(min(0.093,sweep*(0.29+0.26*fract(v.path.y*7.0)+0.32*groove)),sweep,v.path.y<0.0);
  // The feet close into one scrape when both edges break loose.
  let d=x-sign(x)*v.path.x*(1.0-smoothstep(0.07,0.21,w));
  let outer=clamp(0.5+sign(d)*v.profile.w,0.0,1.0);
  let along=v.path.w;
  let uv=vec2f(x+along*0.27,along-x*0.27)+v.path.y;
  let lod=log2(strip.pixel*112.0);
  let broken=textureSampleLevel(clods,tile,uv*0.159,lod-0.47);
  let slow=textureSampleLevel(clods,tile,uv*vec2f(0.13,0.051),max(0.0,lod-1.0));
  if (strip.broken>0.0 && (v.path.y<=-80.0 || (v.path.y<0.0 && v.path.y>=-54.0))) {
    // Seen from close by, an old cut in soft snow has two long even walls. Here and there one of them has come down: there it is wide and shallow, and what fell lies in the bottom in pieces.
    // Torn alike all the way, the edge became a string of beads.
    let own=vec2f(along,0.37*sign(x)+v.path.y*0.61);
    let long=textureSampleLevel(clods,tile,own*vec2f(0.031,1.0),max(3.0,lod-2.4));
    let mid=textureSampleLevel(clods,tile,own*vec2f(0.083,1.0)+0.31,max(2.0,lod-1.4));
    let fell=smoothstep(0.58,0.76,0.72*long.w+0.28*mid.w);
    let powder=v.path.y<=-80.0;
    let size=select(0.42,1.0,powder); // on a bank wind and sun have packed it: the cut is narrow, and less comes down
    // Nobody holds two skis at the same distance, or a line without a waver: ruled lines on a bank gave the picture away at once.
    let skis=step(0.01,v.path.x);
    let sway=0.050*sin(along*0.55+v.path.y*9.0)+0.022*sin(along*1.7+v.path.y*23.0);
    let foot=sign(x-sway);
    let beat=v.path.y*17.0+foot*1.9;
    let apart=v.path.x+skis*(0.034*sin(along*0.83+beat)+0.018*sin(along*2.1+beat*2.7));
    let carries=mix(1.0,0.62+0.38*sin(along*0.31+beat*1.3),skis); // now one of them bears him, now the other
    let halfWidth=w*(0.72+0.50*mid.w+0.30*fell)*mix(1.0,0.75+0.25*carries,skis);
    let gap=abs(x-sway-foot*apart)-halfWidth+size*(0.030*(mid.z-0.5)+mix(0.006,0.075,fell)*(broken.z-0.5)+mix(0.003,0.030,fell)*(broken.y-0.5));
    let aa=0.030*size+1.34*strip.pixel;
    let core=1.0-smoothstep(-0.82*halfWidth-aa,size*(0.050+0.10*fell)+aa,gap);
    let deep=select(0.75*clamp(v.profile.z*(0.46+0.72*v.path.z/max(strip.tracked,0.01))*smoothstep(0.0,0.19,v.end)*(0.48+0.62*slow.z),0.0,1.0),v.profile.z*((0.17+0.83*v.path.z)*(0.38+0.84*slow.w)),powder);
    let weight=deep*carries*smoothstep(0.0,0.07,v.path.x+w*1.32+0.24-abs(x)); // nothing left at the edge of the strip
    let bits=smoothstep(0.10,0.42,broken.x);
    let trough=core*weight*(1.0-0.30*fell-0.34*fell*bits*core);
    let lip=1.0-smoothstep(0.0,0.24*size+aa,abs(gap-0.10*size));
    let roll=lip*weight*mix(0.16+0.22*mid.w,0.10+0.95*bits*broken.w,fell)*strip.lumps*size;
    let cover=min(1.0,trough+roll);
    return vec4f(0.36*cover-0.31*trough+0.42*roll,0.5*cover-0.39*trough+0.10*roll,0.0,cover);
  }
  if (v.path.y<=-80.0) {
    // A deep, continuous trough and a soft roll along either side.
    // Store depth beyond the red channel's range in the otherwise
    // unused lower half of green. The same profile survives crossings.
    let halfWidth=w*(0.81+0.44*slow.z);
    let gap=abs(x-sign(x)*v.path.x)-halfWidth+0.036*(broken.z-0.5)+0.022*(broken.y-0.5);
    let aa=0.044+1.34*strip.pixel;
    let core=1.0-smoothstep(-0.82*halfWidth-aa,0.055+aa,gap);
    let lip=1.0-smoothstep(0.0,0.217+aa,abs(gap-0.081));
    let weight=v.profile.z*((0.17+0.83*v.path.z)*(0.38+0.84*slow.w));
    let trough=core*weight;
    let roll=lip*weight*(0.17+0.54*broken.w+1.29*broken.x)*strip.lumps;
    let cover=min(1.0,trough+roll);
    return vec4f(0.36*cover-0.31*trough+0.42*roll,0.5*cover-0.39*trough+0.10*roll,0.0,cover);
  }
  if (strip.broken>0.0 && v.path.y>=0.0) {
    // A run at noon is broken snow, and every track that is still to be seen swept it aside: a clean floor a little lower than its surroundings, the crumbs along its rim.
    // Three in ten lie flat on the snow and sweep a hand's breadth or more, the others leave the line of their edge.
    let one=fract(v.path.y*13.7); let two=fract(v.path.y*5.3);
    let flatly=step(one,0.25); let skis=step(0.01,v.path.x);
    let true1=max(mix(0.014+0.022*two,mix(0.04+0.075*two,0.034+0.022*two,skis),flatly),min(0.20,(sweep-0.05)*0.5)*(0.3+0.7*flatly))*(0.45+0.55*smoothstep(1.9,6.0,along)*smoothstep(0.0,0.2,v.profile.z));
    // In the wider maps such a line is thinner than a cell. It is drawn as wide as one can be seen, or ten metres on every track is gone and the run is evenly rough like plaster.
    let half=max(true1,min(1.5*strip.pixel,0.11)*smoothstep(0.012,0.03,strip.pixel));
    let q=abs(x-sign(x)*v.path.x*(1.0-smoothstep(0.07,0.21,half)));
    let ragged=0.012*(broken.y-0.5)+(0.004+0.05*skid)*(broken.z-0.5)+half*0.35*(slow.w-0.5);
    // The broken snow thins out towards the swept floor over a few centimetres. As a little wall, torn by the hand's breadth, its edge was a row of beads.
    let aa=0.006+0.9*strip.pixel+mix(0.004,0.009,flatly);
    // Snow comes back between two turns: where he hardly pressed, the crumbs stay.
    // It comes back over metres, never at once: a track that ends like a cut strip of tape was laid by nobody.
    let far=textureSampleLevel(clods,tile,uv*vec2f(0.13,0.051),max(5.5,lod-1.0));
    let ends=smoothstep(1.9,5.0,along)*smoothstep(0.0,0.12,v.profile.z)*smoothstep(0.0,1.2,v.end);
    let hold=smoothstep(mix(0.13,0.24,flatly),mix(0.42,0.56,flatly),0.55*mix(slow.w,far.w,0.7)+0.30*mix(slow.z,far.z,0.7)+0.30*min(1.0,v.profile.z)+0.10*flatly-0.08)*ends;
    // Whoever came later threw his crumbs into the older tracks: the first of the day are nearly filled again.
    let fade=smoothstep(0.30,0.95,v.path.z/max(strip.tracked,0.01)+0.35*(two-0.5)+0.25*(slow.w-0.5));
    let stays=smoothstep(0.26,0.50,hold*fade+0.30*(broken.w-0.5)+0.14*(broken.z-0.5));
    // He sweeps most of it away, not all: here and there some lies on his floor again.
    let left=0.55+0.42*smoothstep(0.30,0.62,0.5*slow.z+0.5*far.w);
    let clean=(1.0-smoothstep(-aa,aa,q-half-ragged))*stays*left*mix(0.96,0.76+0.2*broken.w,skid);
    // A ski that chatters tears its floor into scales, a hand's breadth of ripples across the way it went.
    let step1=fract((along+(0.8*(two-0.5)+0.7*(slow.w-0.5))*x+0.22*slow.z+0.16*broken.w)/(0.040+0.05*two)); let scales=smoothstep(0.50,0.66,mix(slow.z,far.w,0.4)+0.25*skid)*flatly*smoothstep(0.42,0.70,broken.z)*smoothstep(0.35,0.6,broken.y);
    let torn=scales*(smoothstep(0.0,0.7,step1)*(1.0-smoothstep(0.75,1.0,step1))-0.45);
    let rim=0.030+0.030*broken.w+0.13*skid+0.02*flatly;
    let beyond=(q-half-ragged)/rim;
    let room=1.0-smoothstep(0.7,1.0,abs(x)/(v.path.x+sweep*1.32+0.24));
    let side=mix(0.45,1.0,outer);
    let thrown=smoothstep(-0.25,0.10,beyond)*(1.0-smoothstep(0.35,1.0,beyond))*stays*room*side*(0.35+0.65*smoothstep(0.35,0.65,slow.w*0.6+broken.y*0.4))*min(1.0,0.35+0.5*v.profile.z+0.6*skid);
    let floor=-(0.0005+0.002*two+0.003*skid)-0.0015*(1.0-smoothstep(0.0,0.018+aa,abs(q-half*0.86)))*outer+0.0024*torn;
    let lay=thrown*(1.0-clean)*0.85; let cover=clean+lay;
    return vec4f(0.36*cover+10.0*(floor*clean+0.001*lay),0.5*clean+(0.68+0.16*broken.w)*lay,0.0,cover);
  }
  // Riders break the same soft deposits, while hard crust resists them.
  // Use world coordinates for that layer, independent of ribbon orientation.
  let world=strip.origin+(v.clip.xy-1.0)*strip.pixel;
  let crust=textureSampleLevel(clods,tile,world/27.0,0.0);
  let chips=textureSampleLevel(clods,tile,uv*0.87,lod+1.5);
  // Vary the bite along the blade. The last stroke of a stop has a
  // rounded toe, with the pile continuing around the front of the board.
  let hard=smoothstep(0.23,0.79,0.49*slow.z+0.32*broken.z+0.19*crust.w);
  let tear=(broken.y-0.5)*0.019+(broken.z-0.5)*(0.015+0.036*skid);
  let worn=smoothstep(0.20,0.84,strip.tracked)*(1.0-smoothstep(0.86,1.0,v.path.z/strip.tracked));
  let edge=w*(0.74+0.42*slow.z+0.48*worn*(broken.w-0.5))+tear*(0.45+outer);
  let toe=w+0.34-v.end+0.15*d+0.13*(broken.w-0.5);
  let outside=length(vec2f(d,max(0.0,toe)))-edge;
  let stop=smoothstep(-0.15,0.5,toe);
  let fade=smoothstep(0.0,0.19,v.end);
  // A skid crushes part of the old bed over a broad transition. Snow
  // islands survive even inside it. A carving edge still leaves a cut.
  let aa=strip.pixel*0.68+0.004+skid*(0.016+0.022*hard);
  let base=1.0-smoothstep(-aa,aa,outside);
  let blade=1.0-smoothstep(0.0,aa+0.014,abs(outside+0.008));
  let bite=mix(0.085,1.0,max(outer,stop));
  let balance=select(1.0,1.0+0.63*sign(x)*v.profile.w*(1.0-skid),v.path.x>0.0);
  let load=v.profile.z*(0.46+0.72*v.path.z/strip.tracked)*balance*fade;
  let pressure=min(1.0,load*(0.15+1.15*slow.w+0.58*broken.w));
  let grip=smoothstep(0.32,0.73,slow.z*0.39+broken.w*0.43+crust.z*0.18+pressure*0.135);
  // A lightly loaded ski still slices the crust. A sliding board
  // flattens earlier marks over a much wider area.
  let slicing=(1.0-skid)*smoothstep(0.0,0.24,load)*(0.42+0.58*grip);
  let cut=max(pressure*(0.10+0.90*grip),0.40*slicing);
  let remnants=smoothstep(0.28,0.72,0.43*crust.y+0.34*broken.z+0.23*broken.y);
  let scrape=base*min(0.95-skid*(0.18+0.41*hard+0.26*remnants),cut*(0.86+strip.scraped*0.73));
  let depth=-(0.002+0.009*cut)*scrape-0.009*blade*bite*max(cut*grip,slicing*0.45);
  // Spread loose fragments down the lower bank instead of tracing the
  // edges. Large fragments collect together, fines travel further.
  let width=(0.032+0.043*skid)*(0.40+1.15*broken.w);
  let lip=1.0-smoothstep(0.0,width+aa,abs(outside-width*0.41));
  let bank=(1.0-smoothstep(0.0,width+0.036+0.095*skid+aa,abs(outside-width*0.48)))*(1.0-base*0.56);
  let drift=smoothstep(0.23,0.79,crust.w*0.62+crust.z*0.38);
  // Fall to zero before the edge of the strip, including on a wide skid.
  let room=v.path.x+w*1.32+0.24-abs(x);
  let fringe=smoothstep(0.0,0.06+0.18*skid,room);
  // Brake chatter throws snow in bursts along the edge, also across
  // previous riders' cuts. Hard spots stay partly exposed.
  let scatter=0.35+1.2*smoothstep(0.21,0.79,0.53*crust.y+0.47*broken.w);
  let pile=scatter*fringe*(bite+stop*0.68)*strip.lumps*min(1.0,load*1.12)*(0.18+0.88*slow.z+0.51*hard);
  let pieces=(broken.x*(0.2+1.28*drift)+chips.x*(0.30+0.83*broken.w))*bank*pile;
  // A sliding board crushes most of the surface but skips over
  // harder fragments. Keep these inside wide sweeps, away from the lip.
  let islands=strip.lumps*skid*scrape*remnants*(broken.x+0.45*chips.x);
  let raised=(0.009+skid*0.02)*lip*pile*(0.15+0.9*broken.z)+0.052*pieces+0.025*islands;
  if(v.path.y<0.0){
    // Tracks crossing the uncompressed face bite deeper. Some
    // traverses are boot steps with alternating weight on each foot.
    let walk=v.path.y < -54.0;
    let pace=along/0.63+0.23*slow.z;
    let heel=vec2f(x+0.075*cos(3.14159*floor(pace)),(fract(pace)-0.5)*0.31);
    let print=length(heel)+0.023*(broken.y-0.5);
    let sole=1.0-smoothstep(0.038,0.096+aa,print);
    let c=clamp(load*(0.48+0.62*slow.z),0.0,1.0);
    let pressureCut=select(base,sole,walk)*c;
    let rim=select(lip*fringe,1.0-smoothstep(0.0,0.04,abs(print-0.095)),walk);
    let heave=rim*c*strip.lumps*(0.33+1.28*broken.x);
    let cover=min(1.0,pressureCut+0.47*heave);
    return vec4f(0.36*cover-0.31*pressureCut+heave*0.18,cover*0.5+0.16*heave,0.0,cover);
  }
  // As the rider unloads, let the old surface show through again.
  // Only a small fraction of blades stay buried all the way round.
  let touch=mix(0.08,1.0,smoothstep(0.23,0.60,0.71*slow.w+0.29*broken.w+0.16*groove));
  let biteDepth=0.36+0.26*slow.z+0.26*groove;
  if(v.path.y>=64.0){
    // The shallow extra traffic scuffs the top of older deposits
    // without planing them away. Only the loaded edge still reads.
    let press=fade*fringe*(0.14+0.86*grip)*(0.44+0.56*bite);
    let trace=touch*fade*fringe*(0.32+0.68*grip)*(0.36*base+0.54*blade);
    let crumbs=touch*press*bank*(0.002*lip+0.008*chips.x)*strip.lumps;
    let cover=0.7*trace;
    return vec4f(0.36*cover-0.096*biteDepth*trace+crumbs*10.0,0.50*cover+crumbs*14.0,0.0,cover);
  }

  // A clean edge survives only briefly. The crust preserves
  // some of each older groove, softened by subsequent traffic.
  let stroke=touch*mix(1.0,0.28+0.38*broken.w+0.18*grip,worn);
  let coverage=clamp((scrape+pile*lip*0.46+pieces*2.25)*stroke,0.0,1.0);
  // Store loose material separately. Smooth bottoms keep their albedo.
  let throwHeight=raised*mix(0.76,0.32,worn)*touch;
  let h=depth*touch*biteDepth*mix(1.0,0.71,worn)+throwHeight;
  return vec4f(0.36*coverage+h*10.0,0.5*coverage+min(0.48,throwHeight*13.0),0.0,coverage);
}`;

// Reduce just the new strips into a mip chain of gradient, height and
// compaction. The gutter supplies the samples on both sides of each join.
const finish =
  header +
  /* wgsl */ `
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var dst: texture_storage_2d<rgba8unorm,write>;
// Preserve the fine profile in red throughout blending. Blue and
// alpha hold the loose and compacted parts of the bank in metres.
// While the groomer's ribs still stand (strip.combed) the first tenth of blue says how much of them is left: 0.1 on what nobody has ridden, and every track takes it away with everything else it covers. Above it lies loose snow as ever.
fn looseOf(b:f32)->f32 { return select(b,max(0.0,b-0.1)/0.9,strip.combed>0.5); }
fn ribsLeft(b:f32)->f32 { return select(0.0,clamp(b*10.0,0.0,1.0),strip.combed>0.5)*strip.kept; }
// The finished pictures tell it a little below the middle of alpha, where nothing broken lies.
fn told1(green:f32,b:f32)->f32 { return green-0.06*ribsLeft(b)*(1.0-smoothstep(0.50,0.56,green)); }
fn heightAt(i:vec2i)->f32 {
  let a=textureLoad(src,i,0);
  // Broken snow lies two or three centimetres thick on the packed ground: where a track swept it aside it ends in a little wall, one side in the sun, the other in shade.
  return ((a.x-0.36)*0.1-0.21*max(0.0,0.498-a.y)+looseOf(a.z)*0.095+a.w*0.31+min(strip.broken*8.0,1.0)*0.010*clamp(a.y-0.5,0.0,0.3))*strip.kept;
}
@compute @workgroup_size(8,8) fn gradient(@builtin(global_invocation_id) id:vec3u){
  let i=vec2i(id.xy)+1;
  let dh=vec2f(heightAt(i+vec2i(1,0))-heightAt(i-vec2i(1,0)),heightAt(i+vec2i(0,1))-heightAt(i-vec2i(0,1)));
  let h=vec2f((heightAt(i)+0.04)*2.5,mix(0.5,told1(textureLoad(src,i,0).y,textureLoad(src,i,0).z),strip.kept));
  textureStore(dst,(strip.offset+vec2i(id.xy))%vec2i(textureDimensions(dst)),vec4f(0.502+dh*(0.5/strip.pixel),h));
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

const lie = `// The broken snow itself, piece by piece and as high as it really lies (tools/bake_crumble.py): lumps of 2 to 9 cm wherever the run is broken, and in heaps blocks of twice that size. They are heights like every other snow here,
// so they stand out from the side, throw shade, and the board planes them away. Where little lies, all of it is sunk into the ground and only the highest look out.
// The map covers 16 m and the picture is laid once and twice into it, counted in whole cells: the paint beyond this map (wbCrumbs in src/wobble/look.js) finds every lump at the same place, and close by wbPieces there draws the same lumps sharp: whoever changes a number here changes it there.
@group(0) @binding(3) var lumps1: texture_2d<f32>;
@group(0) @binding(4) var tile1: sampler;
fn pieces(c:vec2i,p:vec2f,much:f32)->f32{
  if(strip.broken<=0.0||much<0.02){return 0.0;}
  let at=(vec2f(c)+0.5)*strip.pixel/16.0; let fine=log2(f32(textureDimensions(lumps1).x)*strip.pixel/16.0);
  let wide=textureSampleLevel(lumps1,tile1,p/64.0,5.0).z; let some=clamp(much*(1.05+1.9*wide),0.0,1.0); let rest=1.0-some;
  let heaps=smoothstep(0.19,0.28,textureSampleLevel(lumps1,tile1,p/25.6+0.4,5.0).z+0.10*(much-0.6));
  let small=textureSampleLevel(lumps1,tile1,at*4.0,max(0.0,fine+2.0)).z-0.05-0.62*rest*sqrt(rest); let tiny=textureSampleLevel(lumps1,tile1,at.yx*2.0+0.13,max(0.0,fine+1.0)).z-0.08-0.40*(1.0-some*heaps);
  let large=textureSampleLevel(lumps1,tile1,at+0.31,max(0.0,fine)).z-0.24-0.60*(1.0-some*smoothstep(0.70,1.0,heaps));
  // Between the heaps lies what is left of them: crumbs of one to three centimetres, strewn thinly over the packed snow.
  let few=1.0-smoothstep(0.02,0.30,much); let strewn=textureSampleLevel(lumps1,tile1,at.yx*7.0+0.57,max(0.0,fine+2.8)).z-0.09-0.27*few;
  return max(0.0,max(max(small*0.058,tiny*0.092),max(large*0.14,strewn*0.040)));
}`;
// In the three wider maps the same pieces lie at the same place: as heights only, their lean is drawn sharper than any map (wbPieces in src/wobble/look.js). So he sees the real snow far beyond the near map, and nothing turns into something else as he comes.
const wider = finish.replace('vec2f((heightAt(i)+0.04)*2.5,mix(0.5,told1(textureLoad(src,i,0).y,textureLoad(src,i,0).z),strip.kept))', 'vec2f((heightAt(i)+pieces(strip.offset+vec2i(id.xy),strip.origin+(vec2f(id.xy)+0.5)*strip.pixel,clamp(2.2*(mix(0.5,textureLoad(src,i,0).y,strip.kept)-0.5),0.0,1.0))*strip.kept+LOW)*2.5,mix(0.5,told1(textureLoad(src,i,0).y,textureLoad(src,i,0).z),strip.kept))').replace('LOW', LOW) + lie;
// Under the snow of wobble-fx (src/wobble/) a track is real shape: the finest map holds heights in metres, and the snow of that map is made on top of it. x: height, y: how much broken snow lies there, z: how much of the groomer's work is left.
const shape = finish.replace('rgba8unorm,write', 'rgba16float,write').replace(/fn gradient\([\s\S]*?\n}/, `fn gradient(@builtin(global_invocation_id) id:vec3u){
  let i=vec2i(id.xy)+1; let green=mix(0.5,textureLoad(src,i,0).y,strip.kept);
  let much=clamp(2.2*(green-0.5),0.0,1.0); textureStore(dst,(strip.offset+vec2i(id.xy))%vec2i(textureDimensions(dst)),vec4f(heightAt(i)+pieces(strip.offset+vec2i(id.xy),strip.origin+(vec2f(id.xy)+0.5)*strip.pixel,much)*strip.kept,much,ribsLeft(textureLoad(src,i,0).z)*(1.0-smoothstep(0.02,0.15,much)),0.0));
}
${lie}`);
// Broken lumps on a run, laid down before anybody rides: every track that comes after sweeps them aside. Where they lie: along the edges of the run, in heaps with clean snow between, hardly any on a steep bank.
const lumps = {
  // Along the edge of a run the heaps stood one behind the other at the same distance, and from sixty metres on it was a dashed line round the whole mountain. They lie in stretches of ten to forty metres with nothing between, the lip of a shoulder is a soft roll,
  // and the coarse pictures, which make every slope steeper than it is, get them lower.
  edges: code => [
    ['let few=strip.calm*smoothstep(0.40,0.54,broken.w+0.35*(drift.w-0.5));', 'let there=smoothstep(0.44,0.62,0.62*loads.z+0.38*drift.z); let few=strip.calm*there*smoothstep(0.34,0.60,broken.w+0.35*(drift.w-0.5));'],
    ['-bend+0.48*(broken.z-0.5)', '-bend+0.34*(drift.z-0.5)+0.10*(broken.z-0.5)'],
    ['rim*(0.235+0.094*broken.z)', 'rim*(0.030+0.13*smoothstep(0.35,0.75,drift.w)+0.03*broken.z)'],
    ['return amount*vec2f(height-', 'return amount*vec2f(height*(1.0-0.55*smoothstep(0.04,0.2,strip.pixel))-'],
  ].reduce((all, [was, now]) => { if (!all.includes(was)) throw new Error('snow-banks.js has changed: ' + was); return all.replace(was, now); }, code),
  // Every hour more of the groomer's work is ridden to crumbs, first here, then there; they roll off a steep bank.
  BROKEN: `let here=strip.origin+(p.xy-1.0)*strip.pixel; let place=textureSampleLevel(survey,tile,(here-2.0*floor(strip.origin*0.5)+SPARE)/SURVEY,0.0);
    let wide=textureSampleLevel(clods,tile,here.yx/47.0,0.0); let hand=textureSampleLevel(clods,tile,here/9.0,1.0); let thick=smoothstep(0.0,0.75,strip.broken*1.55-0.90*wide.w-0.35*hand.w)*smoothstep(0.22,1.0,place.x+0.30*(hand.w-0.5)+0.25*(wide.z-0.5))*(1.0-smoothstep(0.55,0.95,place.y*1.16));
    let far2=textureSampleLevel(clods,tile,vec2f(here.x*0.8-here.y*0.6,here.x*0.6+here.y*0.8)/131.0,0.0); let stretch=0.34+0.82*smoothstep(0.38,0.62,0.45*far2.w+0.35*wide.z+0.20*hand.z);
    let before=older(here)*smoothstep(0.30,0.62,place.x); let lies=thick*stretch*(0.75+0.5*hand.z)*(1.0-0.90*before.x+0.45*before.y); let body1=max(0.0,pile.x-0.043)*0.88;
    return vec4f(0.36+(h*(1.0-thick)*(1.0-edge.w)+min(0.0,pile.x)-0.004*before.x+0.003*before.y)*10.0,min(1.0,0.5+max(0.25*lies+(pile.y+0.5*laid.y)*(1.0-0.6*before.x),0.48*edge.z)),combed(max(max(0.0,pile.x-body1)+laid.x,edge.y)/0.095,(1.0-min(1.0,1.6*before.x))*(1.0-thick*stretch)),(body1+edge.x)/0.31);`,
  LUMPS: 'let laid=lumped(strip.origin+(p.xy-1.0)*strip.pixel); let edge=torn(strip.origin+(p.xy-1.0)*strip.pixel);',
  LAID: 'return vec4f(0.36+(h*(1.0-edge.w)+min(0.0,pile.x))*10.0,min(1.0,0.5+max(pile.y+laid.y,0.48*edge.z)),combed(max(max(0.0,pile.x-body)+laid.x,edge.y)/0.095,1.0),(body+edge.x)/0.31);',
  // The hundreds who rode here since the morning. The last few are laid down one by one, with their turns (snow-paths.js); of all before them there is this: swept lines and smears that follow the run, bend as people swing, cross each other and fade.
  // Without them the broken snow lay evenly between the last tracks, and ten metres on a run looked like plaster. x: how clean it is swept, y: what was thrown up beside it. Nobody has to remember them, and in the wide maps a line stays as wide as one can see.
  more: `
fn older(p:vec2f)->vec2f{
  let t=(p-strip.west)/8.0-0.5; let i=vec2i(floor(t))+LANES; let f=fract(t);
  let a=textureLoad(lanes,i,0).x; let b=textureLoad(lanes,i+vec2i(1,0),0).x; let c=textureLoad(lanes,i+vec2i(0,1),0).x; let d=textureLoad(lanes,i+vec2i(1),0).x;
  if(abs(a)>60.0||max(max(a,b),max(c,d))-min(min(a,b),min(c,d))>13.0){return vec2f(0.0);}
  // Where the way across the run does not grow by a metre a metre (beside a run, where two meet, in its tightest bends) its lines would bend like the lines of a map.
  let true2=length(vec2f(mix(b-a,d-c,f.y),mix(c-a,d-b,f.x)))*0.125; let sure=smoothstep(0.62,0.86,true2)*(1.0-smoothstep(1.14,1.38,true2)); if(sure<=0.0){return vec2f(0.0);}
  let lane=mix(mix(a,b,f.x),mix(c,d,f.x),f.y); let torn1=textureSampleLevel(clods,tile,p*0.77,max(1.0,log2(strip.pixel*300.0))); let thin=textureSampleLevel(clods,tile,p/13.0,2.0); var all=vec2f(0.0);
  for(var k=0;k<3;k++){
    // They swing to and fro over ten to thirty metres and never by more than half a right angle: bent within a metre, neighbours ran in rings round each other like the lines of a thumb.
    let g=f32(k); let bend=(2.6+0.7*g)*wbWave(p/(10.0+3.0*g)+7.3*g)+(5.0+2.0*g)*wbWave(p.yx/(31.0+7.0*g)+3.1*g); let there=textureSampleLevel(clods,tile,p/(23.0+7.0*g)+0.61*g,2.0);
    let line=lane*(1.0+0.06*g)+bend+17.0*g; let wide=0.42+0.17*g; let n=floor(line/wide); let r1=fract(sin(n*12.9898+g*78.233)*43758.5453); let r2=fract(r1*57.31); let r3=fract(r2*91.7);
    let from1=(n+0.3+0.4*r1)*wide-line; let true1=mix(0.018,0.13,r2*r2); let half=max(true1,min(1.2*strip.pixel,0.16)); let aa=0.008+0.7*strip.pixel; let q=abs(from1)-half+0.030*(torn1.z-0.5)+0.016*(torn1.y-0.5);
    let shows=smoothstep(0.35,0.62,0.55*there.z+0.45*thin.w+0.35*(r3-0.5))*mix(0.45,1.0,r3)*sqrt(min(1.0,(true1+0.02)/half))*smoothstep(-0.12,0.12,1.10*strip.broken-fract(r3*37.3)); // every hour some more
    let swept=(1.0-smoothstep(-aa,aa,q))*shows; let side=(smoothstep(-0.5*aa,aa,q)*(1.0-smoothstep(0.02+aa,0.07+aa,q)))*shows; all=vec2f(max(all.x,swept),max(all.y*(1.0-swept),side*(1.0-swept)));
  }
  return all*sure;
}
@group(0) @binding(6) var chopped:texture_2d<f32>;
fn lumped(p:vec2f)->vec2f{
  let at=(p-2.0*floor(strip.origin*0.5)+SPARE)/SURVEY; let field=textureSampleLevel(survey,tile,at,0.0);
  let on=smoothstep(0.03,0.16,field.x)*smoothstep(0.05,0.45,strip.tracked)*smoothstep(0.095,0.43,field.w)*step(0.01,strip.lumps); if(on<=0.01){return vec2f(0.0);}
  let q=vec2f(p.x*0.8-p.y*0.6,p.x*0.6+p.y*0.8); let wide=textureSampleLevel(clods,tile,q/170.0,0.0); let some=textureSampleLevel(clods,tile,p.yx/61.0,0.0);
  let patchy=smoothstep(0.40,0.66,wide.z); let hand=smoothstep(0.46,0.66,some.z); let band=smoothstep(0.04,0.25,field.x)*(1.0-smoothstep(0.55,0.93,field.x)); let holds=1.0-smoothstep(0.48,0.75,field.y*1.16); let heap=hand*(0.35+0.65*patchy);
  let edge=on*clamp(band*holds*(0.10*patchy+0.65*heap),0.0,1.0); let fine=on*clamp((0.50*heap+0.25*band*heap)*(0.25+0.75*holds),0.0,1.0); if(max(edge,fine)<0.03){return vec2f(0.0);}
  let k1=1.0-edge; let k2=1.0-fine; let sink1=0.062*k1*k1+0.004*k1; let sink2=0.026*k2*k2+0.0012*k2; let t=mat2x2f(0.28,0.96,-0.96,0.28); let texels=f32(textureDimensions(chopped).x);
  let h1=textureSampleLevel(chopped,tile,p/19.0,max(0.0,log2(strip.pixel*texels/19.0))).z*0.20-0.06-sink1; let h2=textureSampleLevel(chopped,tile,t*p/8.3+0.37,max(0.0,log2(strip.pixel*texels/8.3))).z*0.09-0.03-sink2; let much=max(edge,fine); let bed=0.062*much*much*smoothstep(0.08,0.45,field.x); let h=max(max(h1,h2),0.0)*smoothstep(0.10,0.35,much);
  return vec2f(h+bed,0.28*smoothstep(0.0,0.012,h)+0.2*smoothstep(0.0,0.03,bed));
}`,
};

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
/** What fits none of the pictures it could pass through, in pieces of a quarter of the map at most. */
export const bands = ([x, z, w, h]) => (w <= HOP * 2 || h <= size / 4 ? [[x, z, w, h]] : Array.from({ length: Math.ceil((h * 4) / size) }, (_, k) => [x, z + (k * size) / 4, w, Math.min(size / 4, h - (k * size) / 4)]));

export class SnowHistory {
  /** own: { map, n, span, move, lumps }: the map of the snow of wobble-fx, painted when that snow asks for a strip. */
  constructor(renderer, ground, lanes, bed, near, middle, far, lifts, own) {
    this.paths = new SnowPaths(ground, lanes.numbers, lifts);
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
      buffer: (this.settings = device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST })),
    };
    // A moving edge is only one or two blocks wide. Give it a matching
    // render target so tile GPUs needn't load and store a large image.
    // Whatever is larger is drawn in bands of a quarter of the map: a picture as large as all of it would lie there unused nearly always.
    const scratch = (w, h, format = 'rgba8unorm') =>
      device
        .createTexture({
          size: [w + 2, h + 2],
          format,
          usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
        })
        .createView();
    this.scratch = [scratch(size, size / 4), scratch(HOP * 2, size), scratch(size, HOP * 2)];
    const module = device.createShaderModule({
      code: lumps.edges(paint).replace('LANES', `vec2i(${-lanes.box.x},${lanes.box.rows - lanes.box.z})`).replace('BROKEN', lumps.BROKEN.replace('SURVEY', `${surveyed}.0`).replace('SPARE', `${spare}.0`)).replace('LUMPS', lumps.LUMPS).replace('LAID', lumps.LAID).replace('HISf', `${HIS}.0`).replace('TRACES', `if(v.path.y<=${HIS}.0){return his(v);} if(v.path.y<=-200.0){return trace(v);}`).replace('SURVEY', `${surveyed}.0`).replace('SPARE', `${spare}.0`) + (own ? NOISE + lumps.more.replace('LANES', `vec2i(${-lanes.box.x},${lanes.box.rows - lanes.box.z})`).replace('SURVEY', `${surveyed}.0`).replace('SPARE', `${spare}.0`) + rim(surveyed, spare) + traces + his : ''),
    });
    const pipeline = (vertex, fragment, buffers, blend, format = 'rgba8unorm') =>
      device.createRenderPipeline({
        layout: 'auto',
        vertex: { module, entryPoint: vertex, buffers },
        fragment: { module, entryPoint: fragment, targets: [{ format, blend }] },
        primitive: { topology: 'triangle-strip' },
      });
    this.groom = pipeline('quad', 'groom', []);

    // Premultiplied alpha applies h' = (1-coverage)*h + profile in rider order.
    const color = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' };
    const strokes = [
      'ribbon',
      'cut',
      [
        {
          arrayStride: STRIDE * 4,
          stepMode: 'instance',
          attributes: [0, 1, 2, 3].map(i => ({ shaderLocation: i, offset: i * 16, format: 'float32x4' })),
        },
      ],
      { color, alpha: { srcFactor: 'zero', dstFactor: 'one' } },
    ];
    this.ribbon = pipeline(...strokes);
    const brush = view(bed).createView();
    const tile = device.createSampler({
      addressModeU: 'repeat',
      addressModeV: 'repeat',
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
    });
    this.banks = new Banks(device, ground, lanes.numbers);
    const beds = groom => bind(groom, unif, view(lanes).createView(), brush, tile, this.banks.texture.createView(), this.banks.blocks.createView(), view(own.lumps).createView());
    this.base = beds(this.groom);
    this.coat = bind(this.ribbon, unif, null, brush, tile);
    const code = device.createShaderModule({ code: wider });
    this.reduce = ['gradient', 'down'].map(entryPoint =>
      device.createComputePipeline({ layout: 'auto', compute: { module: code, entryPoint } }),
    );
    const fine = 'rgba16float', groom = pipeline('quad', 'groom', [], undefined, fine), ribbon = pipeline(...strokes, fine), make = device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code: shape }), entryPoint: 'gradient' } }), { n, move } = own; let lumpy = view(own.lumps).createView();
    const targets = [[move * 2, n], [n, move * 2], [n, n / 4]].map(([w, h]) => { const v = scratch(w, h, fine); return { w, h, view: v, get gradient() { return (this.kept ??= bind(make, unif, v, own.map.createView(), lumpy, tile)); } }; });
    const beds2 = () => { this.lumpy = view(own.lumps); lumpy = this.lumpy.createView(); for (const t of targets) t.kept = null; return Object.assign(this.own, { base: beds(groom) }); };
    this.own = { pixel: own.span / n, n, groups: [], targets, groom, ribbon, make, coat: bind(ribbon, unif, null, brush, tile), stale: true, fresh: () => { if (!this.lumpy || (own.lumps.image && !this.sure)) { this.sure = !!own.lumps.image; beds2(); this.base = beds(this.groom); this.dress?.(); return true; } } };
    this.own.fresh();
    this.levels = [near, middle, far].map((tex, i) => {
      const gpu = view(tex);
      const mips = Array.from({ length: levels }, (_, m) => gpu.createView({ baseMipLevel: m, mipLevelCount: 1 }));
      return {
        pixel: [closeSpan, midSpan, wideSpan][i] / size,
        gradient: null, dress: () => this.scratch.map(v => bind(this.reduce[0], unif, v, mips[0], this.lumpy.createView(), tile)),
        groups: mips.slice(1).map((v, m) => bind(this.reduce[1], unif, mips[m], v)),
      };
    });
    (this.dress = () => { for (const l of this.levels) l.gradient = l.dress(); })();
  }
  /** gently: nobody looks at this place yet, so the three maps are made band by band, one a picture. */
  follow({ x, z }, state, gently) {
    const { x: oldX, z: oldZ } = this.levels[2];
    if (x !== this.lastX || z !== this.lastZ) this.paths.advance();
    this.lastX = x;
    this.lastZ = z;

    let updated = false;
    for (const level of this.levels) {
      const center = v => Math.round(v / (level.pixel * HOP)) * HOP - size / 2;
      const i = center(x),
        j = center(z);
      // The two wider maps have an unused border of at least 2 m. Stagger
      // their edge updates within it. Seeks always repaint immediately.
      const delta = Math.max(Math.abs(i - level.x), Math.abs(j - level.z));
      if (updated && level.x != null && delta === HOP && !level.deferred) {
        level.deferred = true;
        continue;
      }
      if (gently && !(delta < size)) {
        if (updated) continue;
        updated = true;
        // x is NaN while bands are missing. Whoever asks for a fresh map sets it to null, and then they begin again.
        if (!Number.isNaN(level.x) || level.bands.i !== i || level.bands.j !== j)
          Object.assign(level, { x: NaN, bands: Object.assign([0, 1, 2, 3], { i, j }) });
        this.draw(level, state, i, j + (level.bands.shift() * size) / 4, size, size / 4);
        if (!level.bands.length) Object.assign(level, { x: i, z: j, times: (level.times ?? 0) + 1 });
        continue;
      }
      if (Number.isNaN(level.x)) level.x = null; // now somebody looks: all of it
      level.deferred = false;
      for (const rect of strips(level, i, j)) {
        if (rect[2] === size && rect[3] === size) level.times = (level.times ?? 0) + 1; // how often all of it was made anew
        for (const band of bands(rect)) this.draw(level, state, ...band);
        updated = true;
      }
    }
    if (this.levels[2].x !== oldX || this.levels[2].z !== oldZ) {
      this.paths.trim(x, z, wideSpan / 2);
    } else if (this.his) this.mine({ x, z }, state);
  }
  /** What he has cut since goes into the widest picture a little behind him, in small squares, one a picture: it is not seen there before he is 23 m on (wbBefore in src/wobble/look.js). */
  mine({ x, z }, state) {
    const { his, levels: [, , level] } = this, { pixel } = level, most = HOP * 2;
    if (!this.calm || !(level.x != null) || Number.isNaN(level.x)) return;
    if (!(this.laid <= his.count)) this.laid = 0; // his trail began anew
    if (this.laid === his.count) return;
    const cells = box => { const a = Math.floor(box[0] / pixel / 16) * 16, b = Math.floor(box[1] / pixel / 16) * 16; return [a, b, Math.ceil(box[2] / pixel / 16) * 16 - a, Math.ceil(box[3] / pixel / 16) * 16 - b]; };
    let all = null, i = this.laid;
    for (; i < his.count; i++) {
      const box = his.box(i);
      if (!box) continue;
      if (Math.hypot((box[0] + box[2]) / 2 - x, (box[1] + box[3]) / 2 - z) < 14 && his.count - i < 40) break;
      const more = all ? [Math.min(all[0], box[0]), Math.min(all[1], box[1]), Math.max(all[2], box[2]), Math.max(all[3], box[3])] : box, c = cells(more);
      if (all && (c[2] > most || c[3] > most)) break;
      all = more;
    }
    if (i < his.count && this.laid === i) return;
    this.laid = i;
    if (!all) return;
    const [a, b, w, h] = cells(all), x0 = Math.max(a, level.x), z0 = Math.max(b, level.z), x1 = Math.min(a + w, level.x + size), z1 = Math.min(b + h, level.z + size);
    if (x1 > x0 && z1 > z0) this.draw(level, state, x0, z0, x1 - x0, z1 - z0, true);
  }
  /** All of it anew, at the next chance. */
  again() {
    for (const level of this.levels) level.x = level.vertical = level.horizontal = null;
    this.own.stale = true;
  }
  /** One strip of the map of the snow of wobble-fx: cells of the world. */
  shape(state, [x, z, w, h]) {
    const { own } = this, most = own.n / 4;
    if (w > own.targets[0].w && h > most) for (let k = 0; k < h; k += most) this.draw(own, state, x, z + k, w, Math.min(most, h - k));
    else this.draw(own, state, x, z, w, h);
  }
  /** alone: a small piece of a picture in between, not one of its moving edges. */
  draw(level, state, x, z, w, h, alone) {
    const { pixel, groups } = level, size = level.n ?? full1, own = level.targets?.find(t => w <= t.w && h <= t.h);
    // Bounds include one full segment and its widest stop plus the gutter.
    const margin = 5;
    const left = x * pixel - margin,
      top = z * pixel - margin,
      width = w * pixel + 2 * margin,
      height = h * pixel + 2 * margin;
    // Keep a sorted candidate list just beyond each advancing edge. Most
    // updates only need to cull a few metres of its segments.
    const axis = alone ? 'alone' : w < h ? 'vertical' : 'horizontal';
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
    // His own trail (src/wobble/trail.js) lies over theirs in the widest picture; the nearer ones never show it, there the maps of the snow itself hold it.
    const mine = level === this.levels[2] && this.his && this.calm ? this.his.strokes(left + margin - 2, top + margin - 2, left + width - margin + 2, top + height - margin + 2) : [];
    let n = mine.length;
    for (const p of paths) n += p.data.length;
    const device = this.device;
    if (!this.data || this.data.length < n) {
      this.data = new Float32Array(Math.max(n * 1.1, 65536));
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
    this.data.set(mine, end);
    end += mine.length;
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
      this.calm, // 1 in free riding, 0 for the films
      this.calm * Math.min(1, Math.max(0, (state.tracked - 0.1) / 0.4)), // how far the day has broken the snow of the runs
      1 - (this.buried ?? 0), // new snow has filled them (src/snow/state.js)
      this.calm && state.tracked < 0.52 ? 1 : 0, // the groomer's ribs still stand somewhere (`ribs` in src/snow/state.js)
    ]);
    new Int32Array(cfg.buffer).set([((x % size) + size) % size, ((z % size) + size) % size], 6);
    this.banks.paint(x * pixel, z * pixel, w * pixel, h * pixel);
    device.queue.writeBuffer(this.settings, 0, cfg);
    // On the chip only as much room as is really drawn, not all the paths round here.
    if (!this.vertex || this.vertex.size < end * 4) {
      this.vertex?.destroy();
      this.vertex = device.createBuffer({ size: Math.max(Math.ceil(end * 1.05), 65536) * 4, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    }
    if (end) device.queue.writeBuffer(this.vertex, 0, this.data, 0, end);
    const cmd = device.createCommandEncoder();
    const target = w <= HOP * 2 ? 1 : h <= HOP * 2 ? 2 : 0;
    const pass = cmd.beginRenderPass({ colorAttachments: [{ view: own ? own.view : this.scratch[target], loadOp: 'clear', storeOp: 'store' }] });
    pass.setViewport(0, 0, w + 2, h + 2, 0, 1);
    pass.setScissorRect(0, 0, w + 2, h + 2);
    pass.setPipeline(own ? level.groom : this.groom);
    pass.setBindGroup(0, own ? level.base : this.base);
    pass.draw(3);
    if (end) {
      pass.setPipeline(own ? level.ribbon : this.ribbon);
      pass.setBindGroup(0, own ? level.coat : this.coat);
      pass.setVertexBuffer(0, this.vertex);
      pass.draw(10, end / STRIDE);
    }
    pass.end();
    const cs = cmd.beginComputePass();
    cs.setPipeline(own ? level.make : this.reduce[0]);
    cs.setBindGroup(0, own ? own.gradient : level.gradient[target]);
    cs.dispatchWorkgroups(w / 8, h / 8);
    if (groups.length) cs.setPipeline(this.reduce[1]);
    groups.forEach((group, i) => {
      cs.setBindGroup(0, group);
      cs.dispatchWorkgroups(Math.ceil(w / (16 << i)), Math.ceil(h / (16 << i)));
    });
    cs.end();
    device.queue.submit([cmd.finish()]);
  }
}
