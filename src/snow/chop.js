import { wgslFn } from 'three/tsl';
import { NearestFilter, NoColorSpace, RepeatWrapping, LinearMipmapLinearFilter, Texture, ImageBitmapLoader } from 'three/webgpu';
import { bringPicture } from '../bring.js';
import { lightNew } from '../snowlight/on.js';
import { letGo, maps, smaller } from '../graphics.js';
import { closeSpan, midSpan, wideSpan, fitted } from '../replay/snow-history.js';
// Broken snow on a ridden run: lumps of every size with a true height (tools/bake_chop.py lays each one down for itself). Free riding only.
// How much of it lies somewhere is told by sinking the whole field into the ground: where little lies only the highest lumps look out, each still whole and in its
// own shape. Fading them instead would turn them into flat stains.
const wobbles = typeof location !== 'undefined' && new URLSearchParams(location.search).get('wobble') !== '0' && !location.pathname.includes('oldsnow'); // the snow of src/wobble/ lays the crumbs, the one before it the lumps
export const lumpMap = Object.assign(letGo(new Texture()), {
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
  bringPicture(lightNew || wobbles ? '/scan/crumble.webp' : '/scan/chop.webp', at => new ImageBitmapLoader().loadAsync(at)).then(image => smaller(image, maps === 2 ? 1 : 0.5)).then(image => Object.assign(lumpMap, { image, needsUpdate: true }));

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
  // On a steep bank next to nothing stays lying: it rolls down to the foot. And it lies in heaps with clean snow between, not strewn out evenly like gravel.
  let holds=smoothstep(0.80,0.90,slope.y); let heap=hand*(0.35+0.65*patchy);
  let edge=on*clamp(band*holds*(0.05+0.25*patchy+0.35*near+0.45*heap)+0.35*near*(0.4+0.6*hand)*(0.4+0.6*holds),0.0,1.0);
  let fine=on*clamp((0.05+0.35*heap+0.35*band*(0.3+0.7*heap))*(0.25+0.75*holds)+0.50*near*(0.5+0.5*holds),0.0,1.0);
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
// ?light=new. A run at noon IS broken snow (tools/bake_crumble.py, measured against the reference film): it lies everywhere in low heaps, and the old tracks
// (src/replay/snow-history.js, green) have swept it aside. Here is only said how thick it lies, how it leans and how much of the sun it hides; what light makes of it says
// the one rule in src/snowlight/rule.js. Near the eye one sees round the lumps (`q`): their front covers what lies behind.
const crumbs = `fn chopped(p:vec2f, dpx:vec2f, dpy:vec2f, eye:vec2f, groomed:f32, day:vec4f, bare:f32, cut:f32, slope:vec3f, sun:vec3f, wide:texture_2d<f32>, middle:texture_2d<f32>, close:texture_2d<f32>, crumb:texture_2d<f32>, map:texture_2d<f32>, ss:sampler, much:f32, view:vec3f)->vec4f{
  let free=vec4f(0.0,0.0,1.0,1.0);
  let r=length(p-eye);
  let on=smoothstep(0.03,0.16,groomed)*(1.0-bare)*(1.0-day.w)*smoothstep(0.08,0.36,day.x)*(1.0-smoothstep(110.0,190.0,r))*(1.0-smoothstep(0.002,0.012,abs(cut)))*much;
  if(on<=0.01){return free;}
  let pm=sqrt(max(length(dpx)*length(dpy),1e-8));
  let q0=max(abs(p.x-eye.x),abs(p.y-eye.y)); let m1=smoothstep(8.0,14.5,q0); let m2=smoothstep(30.0,52.0,q0); var old=0.0;
  var mine=0.0;
  if(m1<1.0){let t=textureSampleLevel(close,ss,p/SPAN0,max(log2(pm*96.0),0.0)).zw; old+=t.y*(1.0-m1); mine=t.x*0.4;}
  if(m1>0.0&&m2<1.0){let t=textureSampleLevel(middle,ss,p/SPAN1,max(log2(pm*27.4),0.0)).zw; old+=t.y*m1*(1.0-m2); if(m1>=0.5){mine=t.x*0.4;}}
  if(m2>0.0){old+=textureSampleLevel(wide,ss,p/SPAN2,max(log2(pm*6.0),0.0)).w*m2;}
  // How much lies here by itself: nearly everywhere, now thicker, now thinner, most at the edges of the run; on a steep bank it rolls down to the foot.
  let patchy=smoothstep(-0.14,0.12,textureSampleLevel(crumb,ss,vec2f(p.x*0.8-p.y*0.6,p.x*0.6+p.y*0.8)/23.0,4.3).z-0.5);
  let hand=smoothstep(-0.13,0.13,textureSampleLevel(crumb,ss,p.yx/4.3,4.6).z-0.5);
  let band=smoothstep(0.04,0.25,groomed)*(1.0-smoothstep(0.55,0.93,groomed));
  let holds=smoothstep(0.78,0.90,slope.y);
  let lies=clamp((0.42+0.45*patchy+0.35*hand+0.35*band)*holds,0.0,1.0);
  let here=on*clamp(lies*clamp((old-0.5)*4.0,0.0,1.0)+smoothstep(0.76,1.0,old)*(0.5+0.5*hand)*(0.4+0.6*holds),0.0,1.0);
  // The same snow twice, turned and of another size, each in its own patches: no repeat to be found.
  let which=textureSampleLevel(crumb,ss,p/11.0+0.21,4.0).z-0.5; let turned=which>0.0;
  // Where a track swept it aside the snow ends in a little torn wall, and the wall throws its shadow over the clean floor.
  let flat=max(length(sun.xz),0.001); let way=sun.xz/flat; let rise=sun.y/flat+dot(slope.xz,way)/max(slope.y,0.2);
  var wall=0.0; let near=(1.0-smoothstep(0.05,0.10,pm))*on;
  if(near>0.0){ let fine=pm<0.02; let l=max(log2(pm/0.00163),0.7); if(fine){mine+=0.8*crumbAt(map,ss,p*GRIT,turned,l+1.2)*here;}else{mine+=0.008*here;}
    var d=max(0.020,pm*0.6);
    for(var i=0;i<2;i++){ let b=crumbTop(close,middle,ss,p+way*d,m1,pm); var o=b.x; if(b.y>0.0){ if(fine){o+=0.8*crumbAt(map,ss,(p+way*d)*GRIT,turned,l+1.2)*b.y*lies;}else{o+=0.008*b.y*lies;} }
      wall=max(wall,smoothstep(0.0,0.005+0.10*d,o-mine-rise*d)); d*=2.5; }
    wall*=near; }
  if(here<0.03){return vec4f(0.0,0.0,1.0-0.8*wall,1.0-wall);}
  let sink=select(0.0232,0.0185,turned)*pow(1.0-here,1.55);
  let l0=log2(max(pm,1e-5)/0.00163)+0.35;
  let l1=max(l0,0.35);
  // The crumbs lie heaped in soft clumps of a foot or two: the same square once more, three times as large and without its crumbs.
  let clump=crumbHeap(map,ss,p,max(4.4,log2(max(pm,1e-5)/0.0059))); let heap=clump.z;
  let low=sink-0.45*heap;
  // Only the lumps themselves count here, not how thick they lie: a thick edge that faces the eye would draw them out into ribs like a zip.
  // How far one looks past them counts from the slope, not from the level: straight down onto a steep bank one looks past nothing.
  var q=p; let whole=1.0-smoothstep(0.012,0.045,pm); let past=(view-slope*dot(view,slope)).xz;
  if(pm<0.012){
    let look=past/max(dot(view,slope),0.22)*(1.0-smoothstep(0.007,0.012,pm));
    var top=0.019; var last=0.019; var was=0.0;
    for(var i=0;i<5;i++){ let h=crumbAt(map,ss,p+look*top,turned,l1)-0.004; if(h>=top){ let a=last-was; let b=h-top; top=mix(top,last,clamp(b/max(a+b,1e-5),0.0,1.0)); break; } last=top; was=h; top-=0.0038; }
    q=p+look*max(top,0.0);
  }
  // Read as sharp as the lens sees it: a grazing look must not smear them sideways. Never finer than the 4 mm light goes through snow.
  let fx=dpx*max(1.05,0.0036/max(length(dpx),1e-6)); let fy=dpy*max(1.05,0.0036/max(length(dpy),1e-6));
  var g:vec3f;
  if(turned){ let u=crumbTurn(q)/SMALLER+0.37; g=textureSampleGrad(map,ss,u,crumbTurn(fx)/SMALLER,crumbTurn(fy)/SMALLER).xyz; g=vec3f(g.x*0.28+g.y*0.96-0.62248,g.y*0.28-g.x*0.96+0.34136,g.z*HIGH2); }
  else { g=textureSampleGrad(map,ss,q/LARGER,fx/LARGER,fy/LARGER).xyz; g=vec3f(g.xy-0.502,g.z*HIGH1); }
  let h=g.z-low; let own=max(h,0.0);
  let shown=smoothstep(-0.002,0.003,h);
  let tilt=(g.xy*8.0*(1.0+0.9*smoothstep(0.003,0.022,pm))+clump.xy)*shown-past*0.16*shown*smoothstep(0.006,0.05,pm);
  var dark=0.0;
  if(whole>0.0){ let d0=max(0.0036,pm*0.7);
    for(var i=0;i<4;i++){ let d=d0*exp2(f32(i)*1.05); let o=crumbAt(map,ss,q+way*d,turned,max(l1-0.3,0.6)+f32(i)*0.3)-low+dot(clump.xy,way)*d;
      dark=max(dark,smoothstep(-0.0028,0.0042,o-own-rise*d)); } }
  // And the clumps throw a soft one over the hollow behind them.
  let over=crumbHeap(map,ss,p+way*0.11,4.6).z-heap-rise*0.11;
  dark=max(max(mix(0.10*shown,dark,whole),0.75*shown*smoothstep(-0.012,0.012,over)),wall);
  return vec4f(tilt,1.0-0.8*max(shown,dark),1.0-dark);
}
// Height of the snow as the tracks left it, and how much broken snow lies there (0 on a swept floor).
fn crumbTop(close:texture_2d<f32>, middle:texture_2d<f32>, ss:sampler, p:vec2f, m1:f32, pm:f32)->vec2f{
  var t:vec4f; if(m1<0.5){t=textureSampleLevel(close,ss,p/SPAN0,max(log2(pm*96.0),0.0));}else{t=textureSampleLevel(middle,ss,p/SPAN1,max(log2(pm*27.4),0.0));}
  return vec2f(t.z*0.4,clamp((t.w-0.5)*4.0,0.0,1.0));
}
fn crumbHeap(map:texture_2d<f32>, ss:sampler, p:vec2f, l:f32)->vec3f{ let c=textureSampleLevel(map,ss,p.yx/9.0+0.13,l).xyz; return vec3f((c.yx-0.502)*8.0,(c.z-0.198)*0.117)*1.7; }
fn crumbTurn(p:vec2f)->vec2f{return vec2f(0.28*p.x-0.96*p.y,0.96*p.x+0.28*p.y);}
fn crumbAt(map:texture_2d<f32>, ss:sampler, p:vec2f, turned:bool, l:f32)->f32{
  if(turned){return textureSampleLevel(map,ss,crumbTurn(p)/SMALLER+0.37,l+0.35).z*HIGH2;}
  return textureSampleLevel(map,ss,p/LARGER,l).z*HIGH1;
}`.replaceAll('SPAN0', `${closeSpan}.0`).replaceAll('SPAN1', `${midSpan}.0`).replaceAll('SPAN2', `${wideSpan}.0`)
  // How large the baked square of 7.68 m lies there, and how high: lumps of 0.5 to 4 cm, as in the film.
  .replaceAll('LARGER', '2.5').replaceAll('SMALLER', '1.98').replaceAll('HIGH1', '0.036').replaceAll('HIGH2', '0.0284').replaceAll('GRIT', '2.3');
/** x, y, w as above. z: 1 on open ground, 0 in and beside lumps. */
export const chop = wgslFn(fitted(lightNew ? crumbs : lumps));
