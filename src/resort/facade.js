import { widths, sills, heads } from './architecture.js';
import { wgslFn } from 'three/tsl';
import { BAYS, shopWgsl } from './shops.js';
import { BOARD, LAYER, STUFF, stuffWgsl } from './stuff.js';

/** One surface at a place on a wall, by its name. */
const skin = (name, uv = 'uv + phase', dx = 'dx', dy = 'dy') => `stuffAt(full, hue, ss, (${uv}) / ${STUFF[name].size.toFixed(2)}, ${dx} / ${STUFF[name].size.toFixed(2)}, ${dy} / ${STUFF[name].size.toFixed(2)}, ${LAYER[name]}, near)`;

// Local metres, with the viewing ray expressed in the wall basis.
// The first column is the colour; its alpha carries reflected sky weight or a negative packed room temperature and radiance.
// The second says how the surface leans right and up, how rough it is and how much of it is bare metal; the third how much sky its dimples see.
export const facade =
  wgslFn(`fn facade(uv: vec2<f32>, kind: f32, seed: f32, px: f32, ray: vec2<f32>, bay: f32, shop: f32, height: f32, layoutCode: f32, facing: vec2<f32>,
  full: texture_2d_array<f32>, hue: texture_2d_array<f32>,
  ss: sampler, dx: vec2<f32>, dy: vec2<f32>) -> mat4x4<f32> {
  var result: mat4x4<f32>;
  result[1] = vec4<f32>(0.0, 0.0, 1.0, 0.0);
  result[2] = vec4<f32>(1.0, 0.0, 0.0, 0.0);
  let phase = fract(seed * vec2<f32>(17.3, 53.7)) * 3.0;
  let near = 1.0 - smoothstep(0.010, 0.030, px); // wider than this nobody sees its dimples, and nothing more is read
  let wing = floor(round(layoutCode)/16.0);
  let family = round(layoutCode)-wing*16.0;
  if ((kind > 0.5 && kind < 1.5)) { result[0] = vec4<f32>(0.90,0.925,0.95,0.0); return result; }
  if (kind > 4.5 && kind < 5.5) {
    let strip = slats(uv.x*0.55,px*0.55,0.95)*step(0.32,uv.y%4.8)*step(uv.y%4.8,2.84);
    let lamp = step(0.53,h2(vec2<f32>(floor(uv.x/5.45),floor(uv.y/4.8))+seed+height*0.37));
    let ribs = slats(uv.x*2.8,px*2.8,0.92);
    let metal = mix(vec3<f32>(0.13,0.15,0.165),vec3<f32>(0.4,0.43,0.44),ribs);
    result[0] = vec4<f32>(mix(metal,vec3<f32>(0.027,0.044,0.05),strip),select(strip,-26.14,lamp*strip>0.5)); result[1].z = mix(0.5,0.12,strip); result[1].w = 0.55*(1.0-strip); return result;
  }
  if (kind > 6.5) {
    let block = ${skin('concrete', 'uv')};
    let panel = abs(fract(uv.x/bay)-0.5)*bay;
    let landing = fract((uv.y+1.23)/2.75);
    let opening = kind<7.5 && panel<bay*0.235 && panel>0.04 && landing>0.12 && landing<0.93 && uv.y>0.1;
    let light = h2(vec2<f32>(floor((uv.y+1.23)/2.75),seed*57.0+wing));
    result[0]=vec4<f32>(vec3<f32>(0.235,0.22,0.194)*block[1].xyz,0.0);
    result[1]=vec4<f32>(block[0].xyz,0.0);
    result[2].x=block[1].w;
    if (opening) { result[1]=vec4<f32>(0.0,0.0,0.14,0.0); result[0]=vec4<f32>(0.025,0.032,0.036,select(0.68,-28.13,light<0.36)); }
    return result;
  }
  if (kind > 2.5) {
    let bayU=uv.x/max(bay,1.0);
    let cell=vec2<f32>(floor(bayU)+wing,round(uv.y/2.75));
    let lamp=onLight(seed,cell);
    let glow=lamp*(1.0-smoothstep(0.1,0.55,abs(fract(bayU)-0.5)))*(0.23-0.1*min(shop,1.0));
    let ledge=select(vec3<f32>(0.36,0.345,0.32)*(0.58+0.34*min(shop,1.0)),vec3<f32>(0.085,0.061,0.045),kind<3.5);
    result[1].z = select(0.78,1.0,kind>5.5);
    result[0] = vec4<f32>(select(ledge,vec3<f32>(0.87,0.89,0.92),kind>5.5),select(0.0,-(1.0+floor(h2(cell+seed*83.0)*15.0)+glow*0.55),glow>0.001 && kind<5.5)); return result;
  }
  let s = fract(seed * vec3<f32>(17.3,53.7,91.1));
  let plaster = mix(vec3<f32>(0.46,0.33,0.24),vec3<f32>(0.79,0.78,0.74),sqrt(s.x));
  let tone = mix(vec3<f32>(0.12,0.060,0.033),vec3<f32>(0.43,0.268,0.145),s.y);
  // weathered darker up on the mountain
  let wood = tone*select(1.0,0.21,round(layoutCode)%16.0==6.0 && kind<0.5);
  if (kind > 1.5) {
    let t = ${skin('boards')};
    result[0] = vec4<f32>(wood*0.45*t[1].xyz*planks(uv+phase,px,seed),0.0);
    result[1] = vec4<f32>(t[0].xyz,0.0);
    result[2].x = t[1].w;
    return result;
  }
  let f = uv.y/2.75;
  let level = floor(f);
  let u = uv.x / max(bay,1.0);
  let cell = vec2<f32>(floor(u)+wing,level);
  let r = h2(cell+seed*31.0);
  let ground = level == 0.0;
  let retail = ground && shop > 0.5;
  let style = clamp(i32(round(family)),0,9);
  let width = array<f32,10>(${widths.join(',')})[style];
  let sill = array<f32,10>(${sills.join(',')})[style];
  let head = array<f32,10>(${heads.join(',')})[style];
  let halfW = bay * select(select(width*0.5,0.205,ground && style!=7),0.446,retail);
  let low = select(select(sill,0.83,ground && style!=7),0.16,retail);
  let high = select(head,2.38,retail);
  let q = vec2<f32>((fract(u)-0.5)*bay,fract(f)*2.75);
  let edge = min(halfW-abs(q.x),min(q.y-low,high-q.y));
  let aa = clamp(px*0.55,0.003,0.19);
  let timber = select(f >= 1.0+floor(s.z*2.0),f >= 5.0,s.y<0.37);
  var clad = timber;
  if (style==0) { clad=f>1.0; }
  if (style==1) { clad=abs(q.x)<=bay*0.415; }
  if (style==2) { clad=q.y<0.37 || q.y>2.34; }
  if (style==3) { clad=abs(q.x)>bay*0.405; }
  if (style==4) { clad=level>=floor(height/2.75)-1.0; }
  if (style==5) { clad=abs(q.x)>bay*0.425; }
  if (style==6) { clad=true; }
  if (style>6) { clad=false; }
  var wall = select(plaster,wood,clad);
  var scan: mat4x4<f32>;
  var metal = 0.0;
  let foot = uv.y < select(select(select(0.76,2.75,s.x<0.38),0.5,style>5),1e4,style==9);
  if (foot) {
    wall=mix(vec3<f32>(0.145,0.132,0.12),vec3<f32>(0.37,0.345,0.30),s.z);
    scan=${skin('stone')};
  } else if (clad) {
    if (style==1) {
      scan=${skin('boards', 'uv.yx + phase', 'dx.yx', 'dy.yx')};
      scan[0]=scan[0].yxzw;
    } else { scan=${skin('boards')}; }
  } else if (style==7) {
    wall=vec3<f32>(0.23,0.255,0.265)*(0.8+0.3*slats(uv.x*2.8,px*2.8,0.92));
    metal=0.55;
    scan=mat4x4<f32>(vec4<f32>(0.0,0.0,0.46,0.5),vec4<f32>(1.0),vec4<f32>(0.0),vec4<f32>(0.0));
  } else if (style==2 || style==5) {
    wall=select(vec3<f32>(0.42,0.4,0.365),vec3<f32>(0.126,0.15,0.16),style==5)*(0.67+s.z*0.59);
    scan=${skin('concrete')};
  } else {
    scan=${skin('plaster')};
  }
  let streak=0.5+0.5*sin(uv.x*8.4+sin(uv.x*23.0)+seed*28.0);
  // Walls there are clean: a breath of dark under the corners of a sill and at the foot, nothing under the eaves. Wood pales where the sun reaches it, in stretches many metres long.
  let runoff=exp(-10.0*abs(abs(q.x)-halfW))*smoothstep(0.0,0.55,q.y-low+0.75)*step(q.y,low);
  let smooth_=!clad && (style<2 || style==3 || style==4 || style==8);
  wall *= scan[1].xyz;
  // Weather, by rule for every house. Render and concrete: broad patches of a few metres, none like another; thin streaks where a sill sheds its water, most at its corners and on the side the wind comes from;
  // wet and a little darker where snow lies against the wall, with a torn upper edge. Less of it the further off, so nothing shimmers.
  var broad=0.0;
  if (px<0.5) { broad=(soft2(uv*0.43+phase*7.0)-0.5)*(1.0-smoothstep(0.3,0.5,px)); }
  let windward=clamp(0.45-0.55*facing.x,0.0,1.0);
  var shed=0.0;
  if (px<0.2 && !clad && !foot && q.y<low && q.y>low-1.1) { shed=smoothstep(0.35,0.85,soft2(vec2<f32>(uv.x*7.0,uv.y*0.45)+phase*5.0))*smoothstep(-1.1,-0.05,q.y-low)*(1.0-smoothstep(halfW-0.02,halfW+0.10,abs(q.x))); }
  if (!clad && !foot) { wall *= 1.0+broad*select(0.16,0.10,smooth_); }
  wall *= 1.0-(0.03+0.07*streak)*runoff;
  var wet=0.0;
  if (uv.y<0.8) { wet=1.0-smoothstep(0.05,0.55,uv.y+0.5*(soft2(vec2<f32>(uv.x*2.3,uv.y*0.7)+phase*3.0)-0.5)); }
  wall *= mix(vec3<f32>(1.0),vec3<f32>(0.70,0.69,0.68),wet);
  scan[0].z = mix(scan[0].z,0.48,wet*0.7);
  if (clad && style != 6) { let sun=0.5+0.25*sin(uv.x*0.31+seed*70.0)+0.25*sin(uv.x*0.13+uv.y*0.41+seed*31.0); let grey=dot(wall,vec3<f32>(0.35,0.5,0.15)); wall=mix(wall,vec3<f32>(grey*1.22,grey*1.10,grey*0.95),(0.10+0.28*max(facing.y,0.0)+0.12*windward)*sun); wall *= 1.0+0.24*broad; }
  if (clad && !foot) { wall *= planks(select(uv,uv.yx,style==1)+phase,px,seed); }
  // Far away a wall is matt: the faint gleam of wood and stone is not worth its sums there. Bare metal keeps its own.
  result[1]=vec4<f32>(scan[0].xy,mix(scan[0].z,1.0,smoothstep(0.015,0.035,px)*step(metal,0.0)),metal);
  result[2].x=scan[1].w;
  if (level<0.0 || bay<1.4 || level*2.75+high>height+0.06) {result[0] = vec4<f32>(wall,0.0); return result;}
  if (shed>0.0) { wall *= mix(vec3<f32>(1.0),vec3<f32>(0.80,0.79,0.77),shed*(0.35+0.65*windward)*(1.0-smoothstep(0.05,0.2,px))); } // only where there is a sill
  let deal = trade(seed,cell.x,shop,wing);
  let lamp = select(onLight(seed,cell),deal.x,retail);
  let frame = select(select(tone*0.42,vec3<f32>(0.57,0.54,0.46),s.z<0.32),vec3<f32>(0.05,0.06,0.065),style==7);
  let surround = smoothstep(-0.114-aa,-0.114+aa,edge);
  result[1] = mix(result[1],vec4<f32>(0.0,0.0,0.52,0.0),surround);
  result[2].x = mix(result[2].x,0.55+0.45*smoothstep(0.02,-0.1,edge),surround);
  wall = mix(wall,frame*(0.48+0.52*smoothstep(-0.02,0.0,-edge)),surround);
  let reveal = q + ray*0.125;
  let inset = min(halfW-abs(reveal.x),min(reveal.y-low,high-reveal.y));
  let bar = select(min(abs(q.x)-0.037,abs(q.y-mix(low,high,0.81))-0.028),abs(q.x)-0.026,retail);
  let glass = smoothstep(-aa,aa,min(min(inset,edge),bar));
  let roller=h2(cell+seed*101.0);
  let temp=pow(h2(cell+seed*83.0),1.7);
  let spill=0.087*exp(-3.45*abs(edge))*smoothstep(0.0,0.52,q.y);
  if (glass<=0.0) { // plain wall: what stands in the room behind it need not be worked out, only the glow round a lit window
    let round_=spill*(0.15+0.74*roller*roller);
    result[0]=vec4<f32>(wall,select(0.0,-(1.0+floor(temp*15.0)+round_),lamp*spill>0.001));
    return result;
  }
  result[1].z = mix(result[1].z,0.14,glass);
  if (glass>0.5) { result[2].x = -1.0; } // it mirrors by itself (src/resort.js)
  if (retail && glass > 0.5) { // a shop: 32 says that its colours shine themselves (src/resort.js)
    let middle = (floor(cell.x/${BAYS}.0)+0.5)*${BAYS}.0-wing;
    let inside = shopRoom(vec2<f32>((u-middle)*bay,q.y),ray,bay*${BAYS / 2},deal.z,i32(deal.y),px);
    result[0] = vec4<f32>(select(min(inside,vec3<f32>(0.6)),inside,deal.x>0.5)*0.1,select(0.62,-(49.0+select(13.0,4.0,deal.y>2.5)+0.9),deal.x>0.5));
    return result;
  }
  // Intersect the ray with the first of the back, side, floor and ceiling planes.
  let toEdge = vec2<f32>(select(-1.72,1.72,ray.x>0.0),select(0.0,2.63,ray.y>0.0));
  let travel = abs(toEdge-q)/max(abs(ray),vec2<f32>(0.001));
  let depth = min(2.9+r*1.7,min(travel.x,travel.y));
  let hit = q+ray*depth;
  let side = step(travel.x,depth);
  let ceiling = step(2.62,hit.y);
  let floorMask = step(hit.y,0.01);
  let fabric = h2(cell+seed*49.1);
  let drape = reveal.x+ray.x*0.14;
  let curtainX = abs(drape+(fabric-0.5)*0.46)/max(halfW,0.1);
  let opening = select(select(r*1.18,1.65,r>0.81),-0.08,r<0.2);
  let curtain = smoothstep(0.0,0.055,curtainX-opening)*select(1.0,0.0,retail || style==7);
  let blind=select(0.0,smoothstep(-aa,aa,reveal.y-mix(low,high,fract(roller*6.0))),roller<0.31 && !retail && style!=7);
  let pleat = drape*(14.0+13.0*fabric)+sin(drape*8.0+q.y*0.4)*1.65;
  let folds = 0.69+(0.105*sin(pleat)+0.064*sin(pleat*1.81))*(1.0-smoothstep(0.02,0.1,px));
  let fabricColor=mix(vec3<f32>(0.105,0.045,0.022),vec3<f32>(0.52,0.47,0.37),fabric);
  let interior = (0.39+0.43*r+0.41*ceiling-0.17*side-0.22*floorMask) * (0.45+0.55*smoothstep(0.15,1.28,hit.y));
  // A sideboard sits forward of the back wall. Books, recessed joints
  // and a projecting worktop break up the silhouette against the lamp.
  let cabinet=q+ray*(1.6+0.8*r)-vec2<f32>((fabric-0.5)*1.62,0.27*(roller-0.5));
  let along=abs(cabinet.x);
  let visible=step(1.6+0.8*r,depth);
  let door=fract(cabinet.x*1.8);
  let panel=step(along,1.11)*step(0.08,cabinet.y)*step(cabinet.y,0.81);
  let handle=step(abs(door-0.83),0.028)*step(abs(cabinet.y-0.68),0.065);
  let worktop=step(along,1.16)*step(abs(cabinet.y-0.83),0.029);
  let book=h2(vec2<f32>(floor(cabinet.x*16.0),r));
  let books=step(abs(cabinet.x+0.57),0.28)*step(0.86,cabinet.y)*step(cabinet.y,0.98+0.26*book);
  let furniture=select(1.0,0.0,style==7)*step(0.28,roller)*visible*max(max(panel,worktop),books);
  let oak=vec3<f32>(0.074,0.04,0.021)*(0.8+0.2*sin(cabinet.x*63.0)+worktop*1.3+handle*1.8)
    *smoothstep(0.0,0.04,door);
  let finish=mix(oak,mix(vec3<f32>(0.14,0.048,0.021),vec3<f32>(0.03,0.083,0.08),book),books);
  let roomColor = mix(mix(vec3<f32>(0.026,0.032,0.041)*interior,finish,furniture),fabricColor*folds*0.46,curtain);
  let pane=mix(roomColor,vec3<f32>(0.19,0.17,0.14)*(0.87+0.13*sin(reveal.y*136.0)*(1.0-smoothstep(0.007,0.025,px))),blind);
  let fixture=vec2<f32>((fabric-0.5)*1.8,select(1.18,2.03,r>0.49));
  let offset=q+ray*(0.7+r*1.3)-fixture;
  let shade=(1.0-smoothstep(0.12,0.14,abs(offset.y)))*(1.0-smoothstep(0.19,0.21,abs(offset.x)+offset.y*0.32));
  let light=exp(-0.53*dot(hit-fixture,hit-fixture));
  let bulb=shade*step(0.7+r*1.3,depth)*step(0.3,fabric);
  let glow=mix(interior*(0.37+0.72*light)*(1.0-furniture*0.74)+0.97*bulb,folds*(0.21+0.55*fabric),curtain)*glass*(1.0-blind*0.81)+spill;
  let open=select(1.0,0.09,roller>0.967 && q.x>0.0 && !retail);
  let alpha=select(glass*open*(0.56+0.55*fabric),-(1.0+16.0*step(0.5,glass*open)+floor(temp*15.0)+min(0.98,glow*(0.15+0.74*roller*roller))),lamp*glow>0.001);
  result[0] = vec4<f32>(mix(wall,pane,glass),alpha);
  return result;
}
// Light and dark of a boarded wall that one still sees from the other end of the street: no board like the next, a dark gap between them as long as a dot is narrower than a board, then whole stretches that the weather took differently. p: along and across the boards.
fn planks(p: vec2<f32>, px: f32, seed: f32) -> f32 {
  if (px>0.34) { return 1.0; }
  let row=p.y/${BOARD}; let id=floor(row); let w=max(px/${BOARD},0.05);
  let end=floor(p.x/3.6+h2(vec2<f32>(id,seed*91.0))*7.0);
  let each=h2(vec2<f32>(id+seed*57.0,end))-0.5;
  let gap=(1.0-smoothstep(0.0,w,abs(abs(fract(row)-0.5)-0.5)))*0.05/w*smoothstep(0.008,0.02,px);
  let fine=1.0-smoothstep(0.05,0.11,px);
  let wide=(soft2(vec2<f32>(p.x*0.42,p.y*2.1)+seed*40.0)-0.5)*(1.0-smoothstep(0.16,0.34,px));
  return (1.0+each*0.56*fine+wide*0.42)*(1.0-0.7*gap*fine);
}
// Soft patches between 0 and 1, one a unit.
fn soft2(p: vec2<f32>) -> f32 {
  let i=floor(p); let f=fract(p); let w=f*f*(3.0-2.0*f);
  return mix(mix(h2(i),h2(i+vec2<f32>(1.0,0.0)),w.x),mix(h2(i+vec2<f32>(0.0,1.0)),h2(i+1.0),w.x),w.y);
}
fn onLight(seed:f32,cell:vec2<f32>) -> f32 {
  let n = (u32(round(seed * 65535.0)) + u32(cell.x)*193u + u32(cell.y)*569u + u32(cell.x)*u32(cell.y)*71u)%1009u;
  return select(0.0,1.0,(n*n)%1009u<132u+u32(round(seed*65535.0))%207u);
}
// Share of a row of slats (one per unit, each as wide as "part") that a stretch of width w covers: exact at every distance, so nothing can shimmer.
fn slats(x: f32, w: f32, part: f32) -> f32 {
  let s=max(w,0.02); let a=x-s*0.5+1.0-part; let b=x+s*0.5+1.0-part;
  return clamp((floor(b)*part+max(fract(b)-1.0+part,0.0)-floor(a)*part-max(fract(a)-1.0+part,0.0))/s,0.0,1.0);
}
fn h2(p: vec2<f32>) -> f32 { var q = fract(vec3<f32>(p.xyx)*0.1031); q += dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
${shopWgsl}
${stuffWgsl}`);
