import { wgslFn } from 'three/tsl';
import { NearestFilter, NoColorSpace, RepeatWrapping, LinearMipmapLinearFilter, Texture, ImageBitmapLoader } from 'three/webgpu';
import { bringPicture } from '../bring.js';
import { lightNew } from '../snowlight/on.js';
import { closeSpan, midSpan, wideSpan } from '../replay/snow-history.js';
// Broken snow on a ridden run: lumps of every size with a true height (tools/bake_chop.py lays each one down for itself). Free riding only.
// How much of it lies somewhere is told by sinking the whole field into the ground: where little lies only the highest lumps look out, each still whole and in its
// own shape. Fading them instead would turn them into flat stains.
export const lumpMap = Object.assign(new Texture(), {
  wrapS: RepeatWrapping,
  wrapT: RepeatWrapping,
  flipY: false,
  colorSpace: NoColorSpace,
  generateMipmaps: true,
  // read through the sampler of `grain`, a shader may hold only 16
  minFilter: NearestFilter,
  magFilter: NearestFilter,
});
if (typeof document !== 'undefined')
  bringPicture('/scan/chop.webp', at => new ImageBitmapLoader().loadAsync(at)).then(image => Object.assign(lumpMap, { image, needsUpdate: true }));

// x, y: slope of the lumps east and south. w: how much sun gets past the lumps beside it.
const lumps =
  `fn chopped(p:vec2f, dpx:vec2f, dpy:vec2f, eye:vec2f, groomed:f32, day:vec4f, bare:f32, cut:f32, slope:vec3f, sun:vec3f, wide:texture_2d<f32>, middle:texture_2d<f32>, close:texture_2d<f32>, crumb:texture_2d<f32>, map:texture_2d<f32>, ss:sampler, much:f32)->vec4f{
  let free=vec4f(0.0,0.0,1.0,1.0);
  let r=length(p-eye);
  let on=smoothstep(0.03,0.16,groomed)*(1.0-bare)*(1.0-day.w)*smoothstep(0.05,0.45,day.x)*(1.0-smoothstep(90.0,170.0,r))*(1.0-smoothstep(0.002,0.012,abs(cut)))*much;
  if(on<=0.01){return free;}
  // Where it lies: pushed to the edge of the run by the groomer and by everybody who brakes there, thin and in patches further in, more along old tracks.
  let patchy=smoothstep(-0.10,0.10,textureSampleLevel(crumb,ss,vec2f(p.x*0.8-p.y*0.6,p.x*0.6+p.y*0.8)/23.0,4.3).z-0.5);
  let hand=smoothstep(-0.11,0.11,textureSampleLevel(crumb,ss,p.yx/4.3,4.6).z-0.5);
  let band=smoothstep(0.04,0.25,groomed)*(1.0-smoothstep(0.55,0.93,groomed));
  // Everybody who came by pushed snow aside: it lies along both sides of the old tracks, never as an island by itself.
  let q=max(abs(p.x-eye.x),abs(p.y-eye.y)); let m1=smoothstep(8.0,14.5,q); let m2=smoothstep(30.0,52.0,q); var old=vec2f(0.0);
  if(m1<1.0){old+=textureSampleLevel(close,ss,p/SPAN0,3.0).zw*(1.0-m1);}
  if(m1>0.0&&m2<1.0){old+=textureSampleLevel(middle,ss,p/SPAN1,1.2).zw*m1*(1.0-m2);}
  if(m2>0.0){old+=textureSampleLevel(wide,ss,p/SPAN2,0.5).zw*m2;}
  let near=clamp(smoothstep(0.004,0.10,old.x-0.1)+smoothstep(0.503,0.55,old.y),0.0,1.0);
  // Two squares of different size and turn, whichever stands higher: nothing repeats that anybody could find. The large one holds the thrown-up chunks of the edges,
  // the small one, the same snow broken two and a half times finer, the crumbs further in.
  let edge=on*clamp(band*(0.15+0.35*patchy+0.35*near+0.30*hand)+0.35*near*(0.4+0.6*hand),0.0,1.0);
  let fine=on*clamp(0.30*(0.5+0.5*hand)+0.10*patchy+0.50*near+0.40*band,0.0,1.0);
  if(max(edge,fine)<0.03){return free;}
  let k1=1.0-edge; let k2=1.0-fine; let sink1=0.062*k1*k1+0.004*k1; let sink2=0.026*k2*k2+0.0012*k2;
  let u1=p/7.68; let t=mat2x2f(0.28,0.96,-0.96,0.28); let u2=t*p/3.1+0.37;
  let s1=textureSampleGrad(map,ss,u1,dpx/7.68,dpy/7.68).xyz; let s2=textureSampleGrad(map,ss,u2,t*dpx/3.1,t*dpy/3.1).xyz;
  let h1=s1.z*0.16-sink1; let h2=s2.z*0.064-sink2; let first=h1>=h2; let h=max(h1,h2);
  let tilt=select(((s2.xy-0.502)*8.0)*t,(s1.xy-0.502)*8.0,first);
  let shown=smoothstep(0.0,0.0030,h);
  let pm=sqrt(max(length(dpx)*length(dpy),1e-8));
  // Their shadows, from the same heights, along the sun over the slope of the ground.
  let flat=max(length(sun.xz),0.001); let way=sun.xz/flat; let rise=sun.y/flat+dot(slope.xz,way)/max(slope.y,0.2);
  var dark=0.0; let own=max(h,0.0);
  if(pm<0.05){ let lod=max(log2(pm/0.005),0.0); let d0=max(0.008,pm*0.8);
    // The crumbs' shadows are short, those of the chunks long: each is only looked for where it can reach.
    for(var i=0;i<5;i++){ let d=d0*exp2(f32(i)*0.9); let q=p+way*d; let l=lod+f32(i)*0.3; var o=0.0;
      if(i<3){o=textureSampleLevel(map,ss,t*q/3.1+0.37,l+1.3).z*0.064-sink2;}
      if(i>1){o=max(o,textureSampleLevel(map,ss,q/7.68,l).z*0.16-sink1);}
      dark=max(dark,smoothstep(0.0,0.004+0.16*d,o-own-rise*d)); } }
  return vec4f(tilt*shown*0.7,1.0,1.0-0.42*dark*(1.0-smoothstep(0.025,0.05,pm)));
}`.replace('SPAN0', `${closeSpan}.0`).replace('SPAN1', `${midSpan}.0`).replace('SPAN2', `${wideSpan}.0`);
// ?light=new. Light goes a centimetre or two through snow: a small lump glows on its far side, only large ones have a dark one, and no edge of a shadow is sharp.
// So slope and shadow are read that wide. The numbers are fitted to traced snow (tools/snowlight/, the same formula stands in ours.py as `soft`).
const soft = `  let l1=max(log2(max(length(dpx),length(dpy))/0.005),0.0);
  let g1=textureSampleLevel(map,ss,u1,max(l1,1.6)).xyz; let g2=textureSampleLevel(map,ss,u2,max(l1+1.3,2.9)).xyz;
  let e1=g1.z*0.16-sink1; let e2=g2.z*0.064-sink2; let first=e1>=e2; let h=max(e1,e2); let own=max(h,0.0);
  let shown=smoothstep(-0.005,0.005,h);
  var tilt=select(((g2.xy-0.502)*8.0)*t,(g1.xy-0.502)*8.0,first)*shown*0.605;
  // Not all light goes round: the finest form stays, half as strong.
  let s1=textureSampleGrad(map,ss,u1,dpx/7.68,dpy/7.68).xyz; let s2=textureSampleGrad(map,ss,u2,t*dpx/3.1,t*dpy/3.1).xyz; let f1=s1.z*0.16-sink1; let f2=s2.z*0.064-sink2;
  tilt+=select(((s2.xy-0.502)*8.0)*t,(s1.xy-0.502)*8.0,f1>=f2)*smoothstep(0.0,0.003,max(f1,f2))*0.315;
  let pm=sqrt(max(length(dpx)*length(dpy),1e-8));
  let flat=max(length(sun.xz),0.001); let way=sun.xz/flat; let rise=sun.y/flat+dot(slope.xz,way)/max(slope.y,0.2);
  // The side turned away gets what comes through and round: there the slope along the sun is made as steep as the ground's own rule needs for that light.
  let low=1.0/sqrt(1.0+rise*rise); let level=rise*low; let c=dot(tilt,way); let size=sqrt(1.0+dot(tilt,tilt)); let nl=(rise-c)/size*low;
  if(nl<level&&level>0.02){ let want=(sqrt(nl*nl+2.25)+nl)/(sqrt(level*level+2.25)+level)*(level+0.067)-0.067; tilt+=way*(rise-want*size/low-c); }
  var dark=0.0;
  if(pm<0.05){ let d0=max(0.010,pm*0.8);
    for(var i=0;i<5;i++){ let d=d0*exp2(f32(i)*0.9); let q=p+way*d; let l=max(l1,0.8)+f32(i)*0.3; var o=0.0;
      if(i<3){o=textureSampleLevel(map,ss,t*q/3.1+0.37,l+1.3).z*0.064-sink2;}
      if(i>1){o=max(o,textureSampleLevel(map,ss,q/7.68,l).z*0.16-sink1);}
      dark=max(dark,smoothstep(-0.006,0.009,o-own-rise*d)); }
    let none=smoothstep(-0.006,0.009,-rise*d0); dark=max(dark-none,0.0)/(1.0-none)*(1.0-smoothstep(0.025,0.05,pm)); }
  return vec4f(tilt,1.0-max(shown,dark),1.0-0.85*dark);
}`;
/** x, y, w as above. z: 1 on open ground, less in and beside lumps, whose shade is blue (snowBounce would warm it). */
export const chop = wgslFn(lightNew ? lumps.slice(0, lumps.indexOf('  let s1=textureSampleGrad')) + soft : lumps);
