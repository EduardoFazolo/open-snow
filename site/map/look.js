// How the land and the sky look: the snow, the rock and the air of the game (src/wobble/look.js, src/terrain-view.js), as they are from some hundred metres on, in one single pass.
import { CELLS, CURVE, EXTRA } from './gl.js';
export const PLACE = `vec2 skyPlace(vec3 w,vec3 s){ vec2 a=normalize(w.xz+1e-5),b=normalize(s.xz+1e-5); float r=acos(clamp(dot(a,b),-1.,1.))/3.14159265,u=asin(clamp(w.y,-1.,1.))/1.5707963;
  return clamp(vec2(sqrt(r),.5+.5*sign(u)*sqrt(abs(u))),vec2(.008),vec2(.992)); }`;
export const CAMERA = `uniform vec3 uCamera; uniform vec4 uCurve; uniform float uCorner; uniform vec2 uSize;
vec3 seen(vec3 c){ vec2 o=(gl_FragCoord.xy/uSize-.5)*vec2(.9,1.); c*=uCamera*(1.-dot(o,o)*uCorner); vec3 x=pow(max(c,vec3(0)),vec3(uCurve.x)),y=min(vec3(1),uCurve.z*x/(x+uCurve.y));
  float n=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5; return mix(12.92*y,1.055*pow(y,vec3(1./2.4))-.055,step(vec3(.0031308),y))+n/255.; }`;
export const SKY = `uniform sampler2D uDome; uniform vec3 uTo; ${PLACE} vec3 dome(vec3 w){ return texture(uDome,skyPlace(w,uTo)).rgb; }`;
export const LIGHT = `uniform sampler2D uFall,uS0,uS1,uS2; uniform vec4 uS[3]; uniform float uEyeY; uniform highp sampler2DShadow uCast; uniform vec4 uCasts[4];
uniform vec3 uSun,uLight,uAmbient,uDims,uAround,uRockTint; uniform float uShines,uPale,uWet,uAir,uMist,uGold,uBack,uSunk,uGlowBack,uRockShade,uDusk; uniform vec3 uLow;
${SKY}
vec3 soaks(float f){ float x=.5*(f+sqrt(f*f+.0009)); float m=.4655*(1.-exp(-pow(x/.1613,1.5)))*exp(-max(0.,x-.2823)/.2374); return vec3(x)+m*(1.+vec3(-.19,0,.2)*exp(-x/.15)); }
float gloss(vec3 n,vec3 v,vec3 l,float a){ vec3 h=normalize(v+l+vec3(0,1e-5,0)); float nh=max(0.,dot(n,h)),nl=max(0.,dot(n,l)),nv=max(.05,dot(n,v)),b=nh*nh*(a-1.)+1.;
  return a/(b*b)*(.02+.98*pow(1.-clamp(dot(v,h),0.,1.),5.))*.5*nl/(nl*sqrt(nv*nv*(1.-a)+a)+nv*sqrt(nl*nl*(1.-a)+a)+1e-4); }
vec3 snow(vec3 way,vec2 slope,float lit){ float steep=atan(length(slope))/3.14159; vec3 up=normalize(vec3(-slope.x,1,-slope.y)); float open=.972*(1.-steep),sq=dot(up,uTo),falls=.5*(sq+sqrt(sq*sq+.0009)),on=lit*smoothstep(.1,.3,open);
  vec3 soaked=soaks(sq)*mix(vec3(.6,.78,1.38),vec3(1),min(1.,on*2.)),got=mix(vec3(falls*on),soaked*lit,vec3(.5,.56,.64)); got*=.9-.14*pow(max(0.,dot(way,uTo)),4.);
  vec3 sky=texture(uFall,skyPlace(normalize(mix(vec3(0,1,0),up,smoothstep(.15,.85,open))),uTo)).rgb*open/(1.-vec3(.68,.8,.91)*(1.-open));
  return (got*uSun+sky*vec3(1.13,1.11,1.07)*mix(1.+uPale*vec3(1.95,1.12,.5),vec3(1),smoothstep(0.,.22,falls*on)*uShines))*.86475*vec3(.91,.94,.97)+uWet*on*gloss(up,-way,uTo,.2)*uSun; }
vec3 rock(vec3 n,float lit,float far){ float up=n.y*.5+.5; vec3 blue=mix(uLight,vec3(.58,.92,1.4)*dot(uLight,vec3(.3,.5,.2)),.94);
  vec3 all=blue*uGlowBack*(1.25-n.y*.5)+uAmbient*up*.985,sky=mix(vec3(dot(all,vec3(.3,.52,.18)))*vec3(1.02,1,1.1),all,.42*(1.-.35*uDusk));
  return uLight*lit*max(dot(n,uTo),0.)*.64+sky*((1.-up)*.7/max(up,.25)+1.)*(1.+uRockTint*(1.-lit)*uRockShade*(exp(far/-250.)+2.*exp(far/-50.)))+blue*.1*(1.12-up)*(lit*.8+.2)+uLight*max(uTo.y,0.)*mix(.5,lit,.4)*(1.-up)*.5; }
float mean(float x){ return abs(x)<4e-3?1.-x*.5:(1.-exp(-x))/x; }
// exp(u)*mean(x) for an eye any height above a valley: taken one after the other, the first is nothing and the second without end from 15 km up, and valleys turned black
float thick(float u,float x){ return abs(x)<4e-3?exp(u)*(1.-x*.5):(exp(u)-exp(u-x))/x; }
// what the air lets through, and what it adds; sun: does it reach the place one looks at? Mist in a mountain's shade is blue, as in the game
void air(vec3 v,float d,float sun,out vec3 pass,out vec3 add){ vec3 w=v/d; float a=uEyeY,y=a+v.y; vec3 t=exp(d*exp(-a/2600.)*mean(v.y/2600.)*uAir*uDims);
  float a1=max(a,uLow.x),b1=max(y,uLow.x),m=exp(-9e-4*d*uMist*thick((uLow.y-a1)/170.,(b1-a1)/170.)*1.06),mu=max(dot(w,uTo),0.),glow=(pow(mu,6.)*.2+pow(mu,40.)*.45)*uGold;
  vec3 behind=mix(dome(normalize(vec3(w.x,max(w.y,.02),w.z))),uAround,uSunk),clean=behind*.85*mix(vec3(1),vec3(1.1,.9,.93),pow(mu,3.)*uGold)+uLight*vec3(1.18,.86,.78)*glow;
  vec3 bank=vec3(.88,1,1.15)*dot(uAmbient,vec3(.25,.5,.25))*.92+uLight*(pow(mu,5.)*.9+.26)*mix(.16,sun,smoothstep(300.,2500.,d)*.85);
  pass=t*m; add=clean*(1.-t)*m+bank*(1.-m)+uLight*vec3(.5,.79,1)*uBack*pow(mu,16.)*(1.-exp(d/-9000.)); }
float at(sampler2D s,vec2 q){ q-=.5; ivec2 a=ivec2(floor(q)); vec2 f=q-vec2(a); ivec2 m=textureSize(s,0)-1;
  return mix(mix(texelFetch(s,clamp(a,ivec2(0),m),0).r,texelFetch(s,clamp(a+ivec2(1,0),ivec2(0),m),0).r,f.x),mix(texelFetch(s,clamp(a+ivec2(0,1),ivec2(0),m),0).r,texelFetch(s,clamp(a+1,ivec2(0),m),0).r,f.x),f.y); }
float in1(vec4 s,vec2 q){ vec2 e=min(q,s.w-q); return clamp(min(e.x,e.y)/12.-.2,0.,1.); }
// Does the sun come over the mountains to a place? P: from the eye, its second number the true height.
float free(float y,float s,float cell){ float w=.45*cell+1.5; return smoothstep(-w*.4,w*1.6,y-s+w*.5); }
float sunlit(vec3 P){ vec2 q=(P.xz-uS[2].xy)*uS[2].z; float k=uS[2].w>0.?in1(uS[2],q):0.,l=0.; if(k>0.) l=k*free(P.y,at(uS2,q),1./uS[2].z); if(k<1.){ q=(P.xz-uS[1].xy)*uS[1].z; float j=in1(uS[1],q),r=0.; if(j>0.) r=j*free(P.y,at(uS1,q),1./uS[1].z);
  if(j<1.){ q=(P.xz-uS[0].xy)*uS[0].z; r+=(1.-j)*free(P.y,at(uS0,q),1./uS[0].z); } l+=(1.-k)*r; } return l; }
// And does a tree or a house stand in its way? (near.js) more: how far in front of the place one begins to look, metres.
float shaded(vec3 P,float more){ if(uCasts[3].x<.5) return 1.; vec4 p=vec4(P,1); vec3 c=vec3(dot(uCasts[0],p),dot(uCasts[1],p),dot(uCasts[2],p)-more*uCasts[3].y); vec2 e=min(c.xy,1.-c.xy); float k=clamp(min(e.x,e.y)*12.,0.,1.); if(k<=0.||c.z>=1.) return 1.;
  float d=uCasts[3].z,l=(texture(uCast,c+vec3(-d,-d*.4,0))+texture(uCast,c+vec3(d*.4,-d,0))+texture(uCast,c+vec3(d,d*.4,0))+texture(uCast,c+vec3(-d*.4,d,0)))*.25; return mix(1.,l,k*uCasts[3].w); }
`;
export const LAND = [`
in vec3 aG; uniform usampler2D uH,uPH; uniform vec4 uAt; uniform vec3 uHS; uniform vec4 uPHS; uniform float uK; uniform mat4 uView; out vec3 vP; out vec2 vT; out float vH;
float own(ivec2 p){ return uHS.x+uHS.y*float(texelFetch(uH,p,0).r); }
float old(ivec2 p){ return uPHS.x+uPHS.y*float(texelFetch(uPH,p,0).r); }
void main(){ vec2 c=floor(aG.xy*${CELLS}.+.5); float h=own(ivec2(c)+${EXTRA});
  if(uK<1.){ vec2 q=(uPHS.zw*${CELLS}.+c)*.5; ivec2 a=ivec2(floor(q))+${EXTRA},b=ivec2(ceil(q))+${EXTRA}; h=mix((old(a)+old(b))*.5,h,uK); }
  vec2 p=uAt.xy+aG.xy*uAt.z; vH=h; vT=aG.xy; vP=vec3(p.x,h-uHS.z-dot(p,p)/${CURVE}.-aG.z*uAt.w,p.y); gl_Position=uView*vec4(vP,1); }`, `
in vec3 vP; in vec2 vT; in float vH; out vec4 o;
uniform sampler2D uPaint,uLean,uPPaint,uPLean,uBare; uniform vec4 uPHS; uniform float uK,uFar,uNear,uTwigs; // uTwigs: 1 where broad-leaved woods stand bare in winter. uFar: where the next coarser tile takes over; uNear: woods painted on the ground beyond it, bare ground under real ones before it
${CAMERA}${LIGHT}void main(){ vec2 dX=dFdx(vT),dY=dFdy(vT); vec3 c=texture(uPaint,vT).rgb; vec2 s=texture(uLean,vT).rg;
  if(uNear>length(vP)) c=mix(c,textureGrad(uBare,vT,dX,dY).rgb,smoothstep(1.,.72,length(vP)/uNear));
  float k=uK*smoothstep(1.,.72,length(vP)/uFar); if(k<1.){ vec2 t=(uPHS.zw+vT)*.5; c=mix(textureGrad(uPPaint,t,dX*.5,dY*.5).rgb,c,k); s=mix(textureGrad(uPLean,t,dX*.5,dY*.5).rg,s,k); }
  vec3 P=vec3(vP.x,vH,vP.z); float d=length(vP),sun=sunlit(P),lit=sun; if(lit>0.) lit*=shaded(P,.6); float white=smoothstep(.3,.9,min(c.r,min(c.g,c.b))); vec3 way=vP/d,n=normalize(vec3(-s.x,1,-s.y)); vec3 rest=max(c-white,0.)*mix(vec3(2.,1.75,1.48),vec3(1),uTwigs*smoothstep(.55,.72,n.y)); // the snow is white in the picture, and only it. Painted from above, rock lies in its own cracks: seen from the side and in the sun it is brighter. Bare woods are not: they turned brown by it
  vec3 l=(white>0.?snow(way,s,lit)*min(white,mix(1.,c.g,white)):vec3(0))+rest*rock(n,lit,d);
  vec3 pass,add; air(vP,d,sun,pass,add); o=vec4(seen(l*pass+add),1); }`];
// The sky, and under it the plain the land sinks to at the end of its map (tools/map/lib.py), on and on to the horizon: seen from high up the map has no edge.
export const HEAVEN = [`uniform mat4 uBack3; out vec3 vW; const vec2 C[3]=vec2[3](vec2(-1,-1),vec2(3,-1),vec2(-1,3)); void main(){ vec4 q=uBack3*vec4(C[gl_VertexID],1,1); vW=q.xyz/q.w; gl_Position=vec4(C[gl_VertexID],1,1); }`, `
in vec3 vW; out vec4 o; uniform float uNight,uPlain; uniform sampler2D uSign; uniform vec4 uSigned; ${CAMERA}${LIGHT}
void main(){ vec3 w=normalize(vW); float c=dot(w,uTo),apart=degrees(acos(clamp(c,-1.,1.)));
  float up=uEyeY-uPlain,hits=w.y*w.y-4.*up*dot(w.xz,w.xz)/${CURVE}.;
  if(w.y<0.&&hits>0.){ float d=2.*up/(sqrt(hits)-w.y); vec3 pass,add; air(w*d,d,1.,pass,add); o=vec4(seen(snow(w,vec2(0),1.)*pass+add),1); return; }
  vec3 l=dome(vec3(w.x,max(w.y,0.),w.z))+uSun*((.018*exp(-apart*.035)*smoothstep(60.,34.,apart))*mix(1.,.18,uNight)+(3.*exp(-apart*1.1)+.25*exp(-apart*.3))*(1.-uNight)+mix(900.,14.,uNight)*smoothstep(.9999865,.9999925,c)); o=vec4(seen(l),1);
  if(uSigned.z>0.){ vec2 q=(vec2(gl_FragCoord.x,uSize.y-gl_FragCoord.y)-uSigned.xy)/uSigned.zw; if(q==clamp(q,0.,1.)){ vec4 s=texture(uSign,q); o.rgb=o.rgb*(1.-s.a)+s.rgb; } } }`]; // a sign in the sky: every mountain stands before it
