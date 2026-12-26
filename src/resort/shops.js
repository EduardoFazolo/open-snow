// The shops along the avenue: which bays of a ground floor belong to one shop, what it sells, whether it is lit, and the room one sees through its panes. A flat piece of wall draws all of it: the ray of the eye goes on
// behind the glass and meets floor, ceiling, shelves on the walls, a rack in the room and what stands in the window. In the reference film (docs/VILLAGE.md) these windows are the brightest thing in the street.
export const BAYS = 3; // so many panes to a shop
const mix = n => ((n % 1009) * (n % 1009)) % 1009;
/** bay: counted along the wall, with the offset of its wing. code: what the map says is sold here (`trade` in architecture.js), else the dice decide. what: 0 skis and boards, 1 clothes, 2 food and presents, 3 restaurant. The same sums stand in `trade` below. */
export function shop(seed, bay, code = 1, wing = 0) {
  const n = Math.round(seed * 65535) + Math.floor(bay / BAYS) * 193 + 4391, kind = mix(n * 7 + 311) % 8;
  const told = Math.floor((code - 1) / 5 ** Math.min(5, Math.floor(bay / BAYS) - Math.floor(wing / BAYS))) % 5;
  return { lit: mix(n) % 100 >= 14, what: told ? told - 1 : kind < 3 ? 0 : kind < 5 ? 1 : kind < 6 ? 2 : 3 };
}

export const shopWgsl = `
fn trade(seed: f32, bay: f32, code: f32, wing: f32) -> vec3<f32> { // lit, what it sells, a number of its own
  let n = u32(round(seed*65535.0)) + u32(floor(bay/${BAYS}.0))*193u + 4391u;
  let a = n%1009u; let b = (n*7u+311u)%1009u; let k = ((b*b)%1009u)%8u;
  var told = u32(max(round(code)-1.0,0.0)); let at = i32(floor(bay/${BAYS}.0)-floor(wing/${BAYS}.0)); for (var i = 0; i < min(at,5); i++) { told /= 5u; } told = told%5u;
  return vec3<f32>(select(0.0,1.0,((a*a)%1009u)%100u>=14u), select(select(select(select(3.0,2.0,k<6u),1.0,k<5u),0.0,k<3u),f32(told)-1.0,told>0u), f32((a*a+b)%1009u)/1009.0);
}
fn dye(h: f32) -> vec3<f32> {
  let k = i32(floor(fract(h)*9.0));
  let c = array<vec3<f32>,9>(vec3<f32>(0.03,0.05,0.14),vec3<f32>(0.42,0.035,0.03),vec3<f32>(0.55,0.27,0.04),vec3<f32>(0.03,0.20,0.22),vec3<f32>(0.72,0.70,0.66),vec3<f32>(0.025,0.026,0.03),vec3<f32>(0.62,0.12,0.02),vec3<f32>(0.17,0.22,0.12),vec3<f32>(0.10,0.24,0.46))[k];
  return c;
}
/** The few colours one shop keeps to, with black and off-white between them. */
fn stock(h: f32, id: f32) -> vec3<f32> {
  let k = floor(fract(h)*6.0);
  if (k < 1.0) { return vec3<f32>(0.03,0.031,0.036); }
  if (k < 2.0) { return vec3<f32>(0.46,0.44,0.41); }
  let c = dye(id*5.7+k*0.29); return mix(vec3<f32>(dot(c,vec3<f32>(0.3,0.55,0.15))),c,0.78)*0.85;
}
/** Distance to a rod from a to b, r thick. */
fn rod(p: vec2<f32>, a: vec2<f32>, b: vec2<f32>, r: f32) -> f32 { let d = b-a; return length(p-a-d*clamp(dot(p-a,d)/dot(d,d),0.0,1.0))-r; }
/** What stands on a wall of shelves: along it, height, over how many metres a pixel reaches. */
fn wares(at: vec2<f32>, id: f32, what: i32, px: f32) -> vec3<f32> {
  let plain = fract(id*23.0); let back = select(select(select(vec3<f32>(0.40,0.39,0.37),vec3<f32>(0.15,0.10,0.065),plain<0.62),vec3<f32>(0.075,0.08,0.088),plain<0.3),vec3<f32>(0.16,0.082,0.040),what>=2);
  if (what == 0 && fract(id*7.0+floor(at.x/2.6)*0.37) < 0.6) { // skis and boards side by side against the wall, helmets over them
    let w = select(0.13,0.34,fract(id*13.0+floor(at.x/2.6)*0.61)<0.4);
    let i = floor(at.x/w); let h = h2(vec2<f32>(i,id*91.0)); let x = abs(fract(at.x/w)-0.5)*w;
    let on = smoothstep(px,-px,max(x-w*0.40,at.y-1.52-0.28*h))*step(0.12,at.y);
    let band = step(0.55,fract(at.y*(0.7+h)+h*5.0));
    var c = mix(back,mix(stock(h,id),stock(h*7.3,id),band),on);
    let j = floor(at.x/0.34); let o = vec2<f32>((fract(at.x/0.34)-0.5)*0.34,at.y-2.08);
    c = mix(c,stock(h2(vec2<f32>(j,id*17.0)),id)*(0.8+1.6*o.y),smoothstep(px,-px,length(o*vec2<f32>(1.0,1.15))-0.125));
    return mix(c,mix(back,vec3<f32>(0.20,0.17,0.16),0.6),smoothstep(0.07,0.22,px));
  }
  if (what == 3 && fract(id*3.0+floor(at.x/2.4)*0.43) < 0.62) { // panelled wall with a picture or two
    let x = (fract(at.x/2.4)-0.5)*2.4; let h = h2(vec2<f32>(floor(at.x/2.4),id*7.0)); let o = abs(vec2<f32>(x-(h-0.5)*0.7,at.y-1.62))-vec2<f32>(0.34+0.2*h,0.24+0.1*h);
    let board = 0.82+0.3*h2(vec2<f32>(floor(at.x/0.14),3.0)); let e = max(o.x,o.y);
    var c = back*1.35*mix(board,0.97,smoothstep(0.04,0.12,px));
    c = mix(c,mix(vec3<f32>(0.36,0.42,0.47),vec3<f32>(0.10,0.15,0.20),step(at.y,1.55+0.12*sin(x*7.0+h*9.0)+0.05*sin(x*17.0))),smoothstep(px,-px,e+0.03));
    return mix(c,vec3<f32>(0.03),smoothstep(px,-px,abs(e+0.012)-0.016));
  }
  let tall = select(0.44,0.34,what>=2); let wide = select(0.36,0.13,what>=2);
  let row = floor((at.y-0.12)/tall); let y = (at.y-0.12)-row*tall; let i = floor(at.x/wide+row*0.37); let x = (fract(at.x/wide+row*0.37)-0.5)*wide;
  let h = h2(vec2<f32>(i+row*57.0,id*131.0)); let high = tall*(0.35+0.5*h);
  let inside = smoothstep(px,-px,max(abs(x)-wide*0.42,y-high))*step(0.14,h);
  let under = 0.45+0.55*smoothstep(tall,tall*0.3,y); // each board shades what lies right under it
  let fold = select(1.0,0.78+0.22*step(0.4,fract(y/0.055)),what==1 && px<0.02);
  var c = mix(back*under,mix(stock(h,id+0.1*floor(row*0.5)),vec3<f32>(0.17,0.10,0.045)*(0.5+h),select(0.0,0.75,what==3))*fold*(0.6+0.5*under),inside);
  c = mix(c,back*1.15,smoothstep(px+0.004,0.0,y-0.028));
  return mix(c,mix(back,select(vec3<f32>(0.24,0.21,0.20),vec3<f32>(0.17,0.10,0.05),what>=2),0.5),smoothstep(0.06,0.2,px));
}
/** A dressed figure without a face: xyz colour, w how much of the pixel it covers. */
fn dummy(p: vec2<f32>, h: f32, id: f32, px: f32) -> vec4<f32> {
  // One leg takes the weight, one hand rests on the hip or hangs: no two alike.
  let turn = select(-1.0,1.0,h>0.5); let x = p.x*turn; let q = vec2<f32>(abs(p.x),p.y); let up = vec2<f32>(x,p.y);
  let legs = min(rod(up,vec2<f32>(0.075,0.30),vec2<f32>(0.085,0.98),0.068),rod(up,vec2<f32>(-0.15,0.31),vec2<f32>(-0.075,0.98),0.066));
  let shoes = min(rod(up,vec2<f32>(0.075,0.30),vec2<f32>(0.12,0.29),0.055),rod(up,vec2<f32>(-0.15,0.31),vec2<f32>(-0.20,0.30),0.055));
  let wide = 0.158+0.055*smoothstep(0.95,1.45,p.y)-0.10*smoothstep(1.47,1.62,p.y)+0.012*cos(p.y*62.0);
  let body = max(abs(x)-wide,max(0.92-p.y,p.y-1.61));
  let left = rod(up,vec2<f32>(0.20,1.48),vec2<f32>(0.262,1.04),0.055);
  let bent = min(rod(up,vec2<f32>(-0.20,1.48),vec2<f32>(-0.345,1.23),0.054),rod(up,vec2<f32>(-0.345,1.23),vec2<f32>(-0.18,1.06),0.046));
  let arms = min(left,select(rod(up,vec2<f32>(-0.20,1.48),vec2<f32>(-0.255,1.03),0.055),bent,fract(h*7.0)>0.45));
  let head = min(length((p-vec2<f32>(0.0,1.775))*vec2<f32>(1.22,1.0))-0.108,rod(p,vec2<f32>(0.0,1.60),vec2<f32>(0.0,1.70),0.052));
  let coat = min(body,arms); let d = min(min(min(legs,shoes),coat),head);
  let lit = 0.42+0.58*smoothstep(-0.10,0.0,d*-1.0-0.055)+0.0*q.x; // darker where it turns away
  var c = stock(h*5.1+0.3,id)*0.55;
  if (shoes < legs) { c = vec3<f32>(0.03); }
  if (coat < min(legs,shoes)) {
    c = select(dye(h),stock(h*3.3,id),p.y>1.36);
    let near = (1.0-smoothstep(0.006,0.022,px));
    c *= 1.0-near*0.34*pow(0.5+0.5*cos(p.y*62.0),4.0); // quilted
    c *= 1.0-near*0.6*(1.0-smoothstep(0.004,0.009,abs(x)))*step(body,arms);
    c *= 1.0-0.5*smoothstep(0.02+px,0.0,abs(arms))*step(body,0.0);
  }
  if (head < min(coat,legs)) { c = select(vec3<f32>(0.33,0.29,0.255),stock(h*9.7,id)*(0.85+0.3*step(0.5,fract(p.y*60.0))),p.y>1.80); }
  let round = lit;
  return vec4<f32>(c*round,smoothstep(px,-px,d));
}
/** The room behind the panes. p: metres from the middle of the shop and over its floor, ray: how far the eye's ray goes sideways and up with each metre inwards. Colour; bright lamps are above 1. */
fn shopRoom(p: vec2<f32>, ray: vec2<f32>, half: f32, id: f32, what: i32, px: f32) -> vec3<f32> {
  let deep = 4.6+2.6*fract(id*5.3); let high = 2.62;
  let tx = (select(-half,half,ray.x>0.0)-p.x)/select(min(ray.x,-1e-4),max(ray.x,1e-4),ray.x>0.0);
  let ty = (select(0.0,high,ray.y>0.0)-p.y)/select(min(ray.y,-1e-4),max(ray.y,1e-4),ray.y>0.0);
  let d = min(deep,min(tx,ty)); let hit = p+ray*d; let w = px*(1.0+0.22*d); let eat = what==3;
  var c: vec3<f32>;
  if (d == ty && ray.y > 0.0) {
    let g = (fract(vec2<f32>(hit.x/1.25,d/1.25+0.3))-0.5)*1.25;
    c = select(vec3<f32>(0.62,0.62,0.61),vec3<f32>(0.24,0.13,0.065),eat)*(0.75+0.25*exp(-3.0*dot(g,g)));
    c += vec3<f32>(select(7.0,2.2,eat))*mix(smoothstep(0.10+w,0.10-w,length(g)),0.020,smoothstep(0.1,0.4,w));
  } else if (d == ty) {
    let board = h2(vec2<f32>(floor(hit.x/0.16),floor(d/1.7+hit.x*0.0)+id*50.0));
    c = select(vec3<f32>(0.40,0.38,0.35),vec3<f32>(0.23,0.135,0.07),what>0)*(0.86+0.28*mix(board,0.5,smoothstep(0.03,0.12,w)))*(0.72+0.10*d);
  } else {
    let along = select(hit.x+31.0,d+17.0,d==tx);
    c = wares(vec2<f32>(along,hit.y),id+select(0.0,0.31,d==tx)+select(0.0,0.17,ray.x>0.0 && d==tx),what,w)*(0.70+0.30*smoothstep(0.1,1.9,hit.y))*select(1.0,0.82,d==tx);
  }
  // Spots along the walls: a row of pale cones, dim between them.
  let row1 = (fract(select(hit.x,d,d==tx)/1.25)-0.5)*1.25; let fall = high-hit.y;
  if (d != ty) { c *= 0.48+1.15*exp(-pow(row1/(0.16+0.34*fall),2.0))*exp(-0.55*fall); } else { c *= 0.8; }
  c *= 0.55+0.45*smoothstep(0.0,0.5,min(min(half-abs(hit.x),hit.y),high-hit.y)+max(0.0,deep-d)*0.3); // corners
  // A rail with coats in the middle of the room, or the tables of a restaurant with a lamp over each.
  let t1 = 2.1+0.9*fract(id*11.0);
  if (t1 < d) {
    let q = p+ray*t1; let v = px*(1.0+0.22*t1);
    if (eat) {
      let i = floor(q.x/1.5+id*9.0); let x = (fract(q.x/1.5+id*9.0)-0.5)*1.5; let h = h2(vec2<f32>(i,id*61.0));
      let side = sign(x); let s = vec2<f32>(abs(x)-0.47,q.y);
      let who = min(length((s-vec2<f32>(0.0,1.22))*vec2<f32>(1.2,1.0))-0.105,max(rod(s,vec2<f32>(0.03,0.72),vec2<f32>(0.02,0.92),0.17),0.45-q.y));
      let there = step(0.3,h2(vec2<f32>(i*2.0+side,id*23.0)));
      let sitting = dye(h2(vec2<f32>(i*2.0+side,id*83.0)))*0.55;
      c = mix(c,mix(sitting,vec3<f32>(0.20,0.11,0.07)*select(1.0,1.9,s.y<1.21),step(1.08,s.y)),there*smoothstep(v,-v,who));
      c = mix(c,vec3<f32>(0.30,0.17,0.085),smoothstep(v,-v,max(abs(x)-0.42,abs(q.y-0.74)-0.022)));
      c = mix(c,vec3<f32>(0.10,0.055,0.03),smoothstep(v,-v,max(abs(x)-0.03,q.y-0.73)));
      let lamp = max(abs(x)-0.055-0.55*(1.98-q.y),abs(q.y-1.88)-0.10);
      c += vec3<f32>(0.32,0.25,0.16)*exp(-2.6*dot(vec2<f32>(x,(q.y-1.45)*0.9),vec2<f32>(x,(q.y-1.45)*0.9)));
      c = mix(c,vec3<f32>(4.6,3.4,2.0),smoothstep(v,-v,lamp));
      c = mix(c,vec3<f32>(0.02),smoothstep(v+0.004,0.0,abs(x))*step(1.98,q.y)*step(v,0.03));
    } else {
      let x = abs(q.x-(fract(id*3.7)-0.5)*half)-min(half*0.42,1.15);
      let i = floor(q.x/0.075); let h = h2(vec2<f32>(i,id*37.0));
      let coats = max(x,max(0.62+0.13*h-q.y,q.y-1.40));
      let rail = min(max(x-0.03,abs(q.y-1.45)-0.016),max(abs(x)-0.016,q.y-1.45));
      let stuff = mix(stock(floor(q.x/0.30)*0.37+h*0.12,id)*(0.6+0.6*h),vec3<f32>(0.15,0.13,0.13),smoothstep(0.03,0.12,v));
      c = mix(c,stuff,smoothstep(v,-v,coats));
      c = mix(c,vec3<f32>(0.25),smoothstep(v,-v,rail));
    }
  }
  // What stands in the window itself, lit by its own spots.
  let t0 = 0.62;
  if (t0 < d) {
    let q = p+ray*t0; let v = px*1.14; var item = vec4<f32>(0.0);
    if (what <= 1) {
      let slot = select(1.15,0.68,what==0); let i = floor(q.x/slot+id*40.0); let x = (fract(q.x/slot+id*40.0)-0.5)*slot; let h = h2(vec2<f32>(i,id*71.0)); let pick = h2(vec2<f32>(i,id*19.0));
      if (what == 1 || pick > 0.72) { if (pick > 0.2) { item = dummy(vec2<f32>(x-(h-0.5)*0.12,q.y-0.02),h,id,v); } }
      else if (pick > 0.42) { // a snowboard on its tail
        let tilt = x-(h-0.5)*0.05*(q.y-1.0); let dd = rod(vec2<f32>(tilt,q.y),vec2<f32>(0.0,0.36+0.13),vec2<f32>(0.0,1.70),0.128+0.016*pow(abs(q.y-1.08),2.0));
        let art = smoothstep(-0.01,0.01,sin(q.y*(3.0+4.0*h)+tilt*(6.0*h-3.0)*2.0+h*9.0)-0.2);
        item = vec4<f32>(mix(dye(h),dye(h*3.1+0.2),art)*(1.0-0.25*pow(abs(tilt)/0.14,4.0)),smoothstep(v,-v,dd));
      } else if (pick > 0.14) { // a pair of skis
        let s = abs(x)-0.058; let dd = rod(vec2<f32>(s,q.y),vec2<f32>(0.0,0.33),vec2<f32>(0.0,1.72+0.12*h),0.044);
        let art = step(0.45,fract(q.y*(0.6+0.5*h)+h));
        item = vec4<f32>(mix(dye(h*7.7),dye(h*2.9),art),smoothstep(v,-v,dd));
        item = mix(item,vec4<f32>(0.05,0.05,0.055,1.0),smoothstep(v,-v,max(abs(s)-0.034,abs(q.y-0.98)-0.15)));
      }
    } else if (what == 2) { // presents and food on a stepped table
      let step1 = floor(clamp((q.y-0.15)/0.3,0.0,2.9)); let yy = q.y-0.15-0.3*step1; let i = floor(q.x/0.19+step1*0.4); let x = (fract(q.x/0.19+step1*0.4)-0.5)*0.19; let h = h2(vec2<f32>(i+31.0*step1,id*47.0));
      let dd = max(abs(x)-0.05-0.035*h,yy-0.07-0.17*h);
      item = vec4<f32>(mix(dye(h*4.3),vec3<f32>(0.55,0.36,0.16),0.35),smoothstep(v,-v,dd)*step(q.y,1.05)*step(0.12,h));
      item = mix(item,vec4<f32>(0.32,0.19,0.10,1.0),smoothstep(v+0.003,0.0,yy-0.02)*step(q.y,1.05));
    }
    if (!eat) { item = mix(item,vec4<f32>(0.34,0.32,0.30,1.0),smoothstep(v,-v,q.y-0.27)*(1.0-item.w)); } // the raised floor of the window
    c = mix(c,item.xyz*(0.75+0.95*smoothstep(0.3,2.0,q.y)),item.w*(1.0-smoothstep(0.2,0.6,v)*0.5));
  }
  return c;
}`;
