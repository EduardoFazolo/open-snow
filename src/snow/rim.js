// The torn edge where a run meets calm deep snow. Machine and boards break the deep snow off there: it ends in a low wall, bitten into, with a narrow heap of torn lumps at its foot,
// here thick, there thin, in some stretches trodden away. Laid down before anybody rides (src/replay/snow-history.js), so every track that crosses it goes through it. Numbers of the ground map only: every run of every mountain has it.
/** Wants the noise of wobble-fx, `survey`, `chopped`, `tile` and `strip` of the pass it stands in. x: how much higher the calm snow stands, y: the lumps, both in metres; z: how much broken snow lies there, w: how far beyond the edge it is, both 0 to 1. */
export const rim = (surveyed, spare) => `
// The ground map knows the edge every four metres. Read straight, it has corners; read this way it bends like a machine drives.
fn runAt(p:vec2f)->f32{
  let q=(p-2.0*floor(strip.origin*0.5)+${spare}.0)*0.5-0.5; let i=floor(q); let f=q-i; let g=1.0-f;
  let w0=g*g*g/6.0; let w1=(4.0-3.0*f*f*(2.0-f))/6.0; let w3=f*f*f/6.0; let w2=1.0-w0-w1-w3; let a=w0+w1; let b=w2+w3;
  let lo=(i-0.5+w1/a)/${surveyed / 2}.0; let hi=(i+1.5+w3/b)/${surveyed / 2}.0;
  return a.y*(a.x*textureSampleLevel(survey,tile,lo,0.0).x+b.x*textureSampleLevel(survey,tile,vec2f(hi.x,lo.y),0.0).x)+b.y*(a.x*textureSampleLevel(survey,tile,vec2f(lo.x,hi.y),0.0).x+b.x*textureSampleLevel(survey,tile,hi,0.0).x);
}
fn torn(p:vec2f)->vec4f{
  let field=textureSampleLevel(survey,tile,(p-2.0*floor(strip.origin*0.5)+${spare}.0)/${surveyed}.0,0.0);
  if(strip.calm<=0.0||field.w<0.2){return vec4f(0.0);}
  // Four looks three metres round it: the corners of the map's squares are gone, and how it rises comes with it.
  let a=runAt(p+vec2f(-3.0,-3.0)); let b=runAt(p+vec2f(3.0,-3.0)); let c=runAt(p+vec2f(-3.0,3.0)); let d=runAt(p+vec2f(3.0,3.0)); let run=0.25*(a+b+c+d); let steep=0.0833*length(vec2f(b+d-a-c,c+d-a-b));
  if(run<0.004){return vec4f(0.0,0.0,0.0,1.0);} if(run>0.97){return vec4f(0.0);}
  // Where grooming fades out over many metres there is no edge to tear.
  let sharp=smoothstep(0.010,0.022,steep)*smoothstep(0.2,0.45,field.w); if(sharp<=0.0){return vec4f(0.0);}
  // Metres from the edge, outward. Bitten into: bays of a metre or two, and bites of a hand.
  let e=(0.47-run)/max(steep,0.012)+0.85*wbWave(p*0.13+17.0)+0.24*wbWave(p*0.61+41.0)+0.11*wbWave(p*1.9+7.0)+0.045*wbWave(p*5.3+23.0);
  let beyond=smoothstep(-0.15,0.35,e)*sharp;
  if(e<-2.2||e>8.0){return vec4f(0.0,0.0,0.0,beyond);}
  let along=wbWave(p*0.047+63.0); let there=sharp*smoothstep(-0.42,0.02,along+0.45*wbWave(p*0.21+90.0)); if(there<=0.0){return vec4f(0.0,0.0,0.0,beyond);}
  let far=smoothstep(0.03,0.15,strip.pixel); let wall=mix(0.13,0.36,smoothstep(-0.1,0.6,wbWave(p*0.37+11.0)))+1.4*strip.pixel; // here broken off sharp, there slid down
  let lift=there*(0.10+0.09*wbWave(p*0.11+37.0))*smoothstep(0.0,0.30,run)*smoothstep(-0.5*wall,wall,e)*(1.0-smoothstep(1.2,7.5,e))*(1.0-0.65*far);
  // The heap: most at the foot of the wall, running out onto the run, and a few pieces thrown up onto the calm snow.
  let wide=0.30+0.55*smoothstep(-0.4,0.6,wbWave(p*0.17+5.0)); let q=(e+0.35*wide)/wide; let holds=1.0-smoothstep(0.50,0.80,field.y*1.16);
  let much=there*(0.35+0.65*holds)*(0.55+0.45*smoothstep(-0.3,0.3,wbWave(p*0.9+71.0)))*exp(-q*q*select(1.3,0.8,q<0.0)); if(much<0.03){return vec4f(lift,0.0,0.0,beyond);}
  let texels=f32(textureDimensions(chopped).x); let k=1.0-much; let t=mat2x2f(0.6,0.8,-0.8,0.6);
  // Chunks of all sizes, each as high as it is wide: a hand and more, a fist, a nut. Where little lies, only the largest look out of the snow.
  let big=textureSampleLevel(chopped,tile,t*p/19.0+0.71,max(0.0,log2(strip.pixel*texels/19.0))).z*0.20-0.060-0.075*k; let fist=textureSampleLevel(chopped,tile,p.yx/8.3+0.13,max(0.0,log2(strip.pixel*texels/8.3))).z*0.090-0.024-0.050*k;
  let small=max(fist,textureSampleLevel(chopped,tile,t*p.yx/3.7+0.41,max(0.0,log2(strip.pixel*texels/3.7))).z*0.044-0.010-0.030*k);
  let h=max(max(big,small),0.0)*smoothstep(0.03,0.25,much); let bed=0.05*much*much;
  return vec4f(lift,(h+bed)*(1.0-0.55*far),clamp(0.62*smoothstep(0.0,0.012,h)+0.25*smoothstep(0.0,0.03,bed),0.0,1.0),beyond);
}`;
