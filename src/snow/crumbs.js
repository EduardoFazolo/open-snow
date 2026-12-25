import { wgslFn } from 'three/tsl';
// Free riding only (the films keep the snow that was measured in them).

// Loose crumbs between the tracks of a ridden run: thick where many people turned, thin elsewhere. Scanned snow at two sizes, slope only, no colour.
export const crumbs =
  wgslFn(`fn looseCrumbs(n:vec3f, slope:vec3f, p:vec2f, dpx:vec2f, dpy:vec2f, eye:vec2f, groomed:f32, day:vec4f, bare:f32, sun:vec3f, wide:texture_2d<f32>, crumb:texture_2d<f32>, ss:sampler)->vec3f{
  let r=length(p-eye);
  let amt=smoothstep(0.10,0.45,groomed)*(1.0-bare)*(1.0-day.w)*smoothstep(0.08,0.55,day.x)*(1.0-smoothstep(120.0,230.0,r))*mix(0.40,1.0,smoothstep(0.08,0.42,dot(slope,sun))); // the lower the sun, the more every crumb shows by itself
  if(amt<=0.01){return n;}
  let pm=clamp(sqrt(max(length(dpx)*length(dpy),1e-8)),0.0001,0.0045*r+0.003);
  let a=textureSampleLevel(crumb,ss,p/17.0,4.5).z; let b=textureSampleLevel(crumb,ss,vec2f(p.x*0.8-p.y*0.6,p.x*0.6+p.y*0.8)/6.1,4.0).z;
  let band=smoothstep(0.12,0.30,groomed)*(1.0-smoothstep(0.50,0.86,groomed)); // the groomer pushes them to the edge of the run, and there they stay
  let used=textureSampleLevel(wide,ss,p/512.0,0.7);
  let near=smoothstep(0.0,0.05,abs(used.w-0.5)+abs(used.z-0.1)+0.35*length(used.xy-0.502)); // the tracks themselves throw the crumbs, so they lie along them
  let thick=(0.05+0.30*near+0.65*band)*mix(0.35,1.0,smoothstep(-0.09,0.09,(a-0.5)+0.6*(b-0.5)));
  let l1=log2(max(pm*640.0,1.0)); let l2=log2(max(pm*1900.0,1.0));
  let big=textureSampleLevel(crumb,ss,p/1.6,l1).xy-0.502;
  let small=textureSampleLevel(crumb,ss,vec2f(p.x*0.6+p.y*0.8,p.y*0.6-p.x*0.8)/0.54,l2).xy-0.502;
  let s=(big*(0.62+0.30*l1)+vec2f(small.x*0.6-small.y*0.8,small.x*0.8+small.y*0.6)*(0.42+0.16*l2)*(1.0-smoothstep(0.03,0.09,pm)))*thick*amt*(0.35+0.9*day.y);
  let t=vec3f(s.x,0.0,s.y);
  return normalize(n-(t-slope*dot(slope,t)));
}`);

// Snow glows: light that enters the sunny side of a crumb or a groove comes out again on the shaded side a few centimetres on. So a shaded side is never as
// dark as its angle to the sun alone would make it, while a side that faces the sun keeps all its light.
export const glow =
  wgslFn(`fn snowGlow(n:vec3f, slope:vec3f, sun:vec3f, bare:f32)->vec3f{
  let less=max(dot(slope,sun)-dot(n,sun),0.0);
  return normalize(mix(n,slope,(1.0-bare)*mix(0.30,0.16,smoothstep(0.10,0.45,dot(slope,sun)))*smoothstep(0.02,0.40,less)));
}`);
