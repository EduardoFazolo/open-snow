// What stands on the land near the eye: the trees and houses of the game, and their shadows. They come behind the pictures of the tiles of level 7 (tools/map/near.py).
// A tree is a picture that faces the eye, taken from the game (tools/map/firs.mjs) and lit here; it stands on whatever land is drawn under it. The shadows are one picture of all that stands
// round the place one looks at, as the sun sees it: made anew when the sun, the place or what is known of the land has changed, not for every picture.
import { CELLS, CURVE, EXTRA, bind, program, texture } from './gl.js';
import { CAMERA, LIGHT } from './look.js';
// How wide, how high and how far up the middle is, for a tree one metre tall; the colour of its needles. As firs.mjs prints them.
const SHAPE = [
  [0.137, 0.54, 0.51, 0], [0.128, 0.542, 0.511, 0], [0.304, 0.549, 0.518, 0], [0.266, 0.571, 0.538, 0], [0.168, 0.541, 0.51, 1], [0.189, 0.548, 0.517, 1], [0.281, 0.556, 0.524, 0], [0.478, 0.582, 0.549, 2], // prettier-ignore
];
const WOODS = `
in uvec4 aT; uniform usampler2D uH,uPH; uniform vec4 uAt,uQ,uPHS; uniform vec3 uHS; uniform float uK,uMany,uShare,uGrow; uniform vec4 uShape[8];
float rnd(uint s){ s^=s>>16; s*=0x7feb352du; s^=s>>15; s*=0x846ca68bu; s^=s>>16; return float(s&0xffffffu)/16777216.; }
float own(ivec2 p){ return float(texelFetch(uH,p,0).r); }
float old(ivec2 p){ return float(texelFetch(uPH,p,0).r); }
float land(vec2 t){ vec2 q=t*${CELLS}.; ivec2 a=ivec2(floor(q)); vec2 f=q-vec2(a); a+=${EXTRA}; float h=uHS.x+uHS.y*mix(mix(own(a),own(a+ivec2(1,0)),f.x),mix(own(a+ivec2(0,1)),own(a+1),f.x),f.y);
  if(uK<1.){ q=(uPHS.zw+t)*${CELLS / 2}.; a=ivec2(floor(q)); f=q-vec2(a); a+=${EXTRA}; h=mix(uPHS.x+uPHS.y*mix(mix(old(a),old(a+ivec2(1,0)),f.x),mix(old(a+ivec2(0,1)),old(a+1),f.x),f.y),h,uK); } return h; }
const vec2 C[4]=vec2[4](vec2(-1,-1),vec2(1,-1),vec2(-1,1),vec2(1,1));
struct Tree { vec3 P,mid,R,U,W; vec2 c,uv; float tall,u,v; vec4 shape; };
// way: where it is looked at from, seen from its foot; nothing to do with how high the land stands there.
Tree tree(vec3 way,vec3 P,uint s,float most){ Tree t; t.P=P; vec4 k=uShape[aT.w&7u]; t.shape=k; t.u=rnd(s*31u+7u); t.v=rnd(s*17u+3u);
  float left=clamp((uShare-float(gl_InstanceID)/uMany)*9.,0.,1.); t.tall=float(aT.z)*.2*uGrow*left; // when only some are drawn, the last of them are small
  float l=length(way.xz),e=atan(way.y,l),el=min(e,most); vec2 w=way.xz/l; t.R=vec3(w.y,0,-w.x); t.U=vec3(-w.x*sin(el),cos(el),-w.y*sin(el)); t.W=cross(t.R,t.U);
  t.c=C[gl_VertexID]; float turned=t.v<.5?-1.:1.,wide=k.x*(.9+.25*t.u); t.mid=vec3(0,k.z*t.tall,0)+t.R*t.c.x*wide*t.tall+t.U*t.c.y*k.y*t.tall;
  float col=float(aT.w&7u)*2.+floor(t.u*2.),row=smoothstep(.12,.5,e)>rnd(s*13u+1u)?1.:0.; t.R*=turned; t.uv=vec2((col+.5+t.c.x*turned*.492)/16.,(row+.5-t.c.y*.496)*.5); return t; }
uint seed(){ return aT.x*7919u+aT.y*104729u+aT.z*1299721u+aT.w*31u; }
vec3 place(uint s){ vec2 t=uQ.xy+(vec2(aT.xy)+vec2(rnd(s),rnd(s+99u)))/256.*uQ.z; return vec3(uAt.x+t.x*uAt.z,land(t),uAt.y+t.y*uAt.z); }`;
const HOMES = `in uvec4 aV; uniform vec4 uAt; vec3 place(){ return vec3(vec2(aV.xz)/16.-1024.+uAt.xy,float(aV.y)/16.).xzy; }`;
export class Near {
  /** fine: points across the picture of the shadows. */
  constructor(gl, fine, wake) {
    this.gl = gl;
    this.n = fine;
    this.sheets = [texture(gl, { smooth: true, mips: true }), texture(gl, { smooth: true, mips: true })];
    for (const [i, name] of ['firs_a', 'firs_b'].entries())
      fetch(new URL(`./${name}.webp`, import.meta.url)).then(r => r.blob()).then(b => createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })).then(p => {
        gl.bindTexture(gl.TEXTURE_2D, this.sheets[i]);
        gl.texImage2D(gl.TEXTURE_2D, 0, i ? gl.RGB8 : gl.RGBA8, i ? gl.RGB : gl.RGBA, gl.UNSIGNED_BYTE, p);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 4);
        gl.generateMipmap(gl.TEXTURE_2D);
        this.ready = (this.ready ?? 0) + 1;
        this.fresh = true;
        wake();
      }); // prettier-ignore
    const at = { aT: 0, aV: 0 };
    this.woods = program(gl, `${WOODS} ${LIGHT} uniform mat4 uView; out vec2 vT; out vec3 vPass,vAdd,vWay; flat out vec3 vR,vU,vW,vTint; out float vLit,vY; flat out float vWood;
      void main(){ uint s=seed(); vec3 P=place(s),foot=vec3(P.x,P.y-uEyeY-dot(P.xz,P.xz)/${CURVE}.,P.z); Tree t=tree(-foot-vec3(0,float(aT.z)*.1,0),P,s,.62); vec3 p=foot+t.mid; vT=t.uv; vR=t.R; vU=t.U; vW=t.W; vY=t.c.y*.5+.5;
        vec3 M=P+vec3(0,(vY*.75+.25)*t.tall,0); vLit=sunlit(M); if(vLit>0.) vLit*=shaded(M,t.tall*.5+1.5); float d=length(p); vWay=p/d; air(p,d,vLit,vPass,vAdd); vWood=t.shape.w;
        float g=t.v*.5+.8; vTint=t.shape.w<.5?mix(vec3(.022,.027,.017),vec3(.030,.030,.015),t.u)*g:t.shape.w<1.5?mix(vec3(.085,.062,.040),vec3(.125,.078,.040),t.u)*g:vec3(.082,.072,.062)*g;
        gl_Position=t.tall<.4?vec4(2,2,2,1):uView*vec4(p,1); }`, `
      in vec2 vT; in vec3 vPass,vAdd,vWay; flat in vec3 vR,vU,vW,vTint; in float vLit,vY; flat in float vWood; uniform sampler2D uA,uB; out vec4 o; ${CAMERA}${LIGHT}
      void main(){ vec4 a=texture(uA,vT); vec2 q=vT*vec2(1024,256); float px=max(length(dFdx(q)),length(dFdy(q))),cover=a.a*(1.+.16*clamp(log2(px),0.,3.)); cover=mix(clamp((cover-.45)/max(fwidth(cover),.02)+.5,0.,1.),cover,smoothstep(.8,2.2,px)); if(cover<.08) discard;
        vec3 b=texture(uB,vT).rgb; vec2 m=b.rg*2.-1.; vec3 n=normalize(vR*m.x+vU*m.y+vW*sqrt(max(1.-dot(m,m),.03))); float open=clamp((b.b-.2)/.8,0.,1.),loose=clamp((a.g-.1)/.9,0.,1.),firm=a.b,snowy=clamp(firm*.9+loose*mix(.5,.3,step(.5,vWood)),0.,.94)*(.7+.3*open);
        vec3 up=normalize(n+vec3(0,.75,0)); float own=smoothstep(-.25,.75,dot(n,uTo)),lit=vLit*own*(.2+.8*open);
        vec3 bare=mix(vTint/dot(vTint,vec3(.3,.55,.15)),vec3(1.1,.98,.88),.45)*(a.r*a.r*.75+.004),l=bare*rock(n,lit,1e3)*(.45+.55*open);
        l=mix(l,snow(vWay,clamp(-up.xz/max(up.y,.25),-1.6,1.6),lit)*mix(vec3(.3,.34,.42),vec3(.88),open)*mix(.74,1.,vY),snowy);
        o=vec4(seen(l*vPass+vAdd),cover); }`, at); // prettier-ignore
    this.homes = program(gl, `${HOMES} uniform mat4 uView; uniform float uEyeY; uniform float uGrow; out vec3 vP; out float vH; flat out uint vWhat;
      void main(){ vec3 P=place(); vH=P.y; vWhat=aV.w; vP=vec3(P.x,P.y-uEyeY-dot(P.xz,P.xz)/${CURVE}.-(1.-uGrow)*25.,P.z); gl_Position=uView*vec4(vP,1); }`, `
      in vec3 vP; in float vH; flat in uint vWhat; out vec4 o; uniform float uLamps; ${CAMERA}${LIGHT}
      float h2(vec2 p){ vec3 q=fract(p.xyx*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      // Share of a stretch of width w round x that lies in the window: 0..a of every whole number. Exact at every distance, so nothing shimmers.
      float slats(float x,float w,float a){ float s=max(w,.02),p=x-s*.5,q=x+s*.5; return clamp((floor(q)*a+min(fract(q),a)-floor(p)*a-min(fract(p),a))/s,0.,1.); }
      void main(){ vec3 n=normalize(cross(dFdx(vP),dFdy(vP))); float d=length(vP); vec3 way=vP/d; if(dot(n,way)>0.) n=-n; vec3 P=vec3(vP.x,vH,vP.z); float lit=sunlit(P); if(lit>0.) lit*=shaded(P+n*.8,.9); vec3 l;
        if((vWhat&255u)==1u){ if(n.y<0.) n=-n; float side=smoothstep(.12,.3,n.y); l=mix(vec3(.09,.075,.06)*rock(n,lit,1e3),snow(way,clamp(-n.xz/max(n.y,.2),-2.,2.),lit),side); }
        else { float seed=float(vWhat>>8)/255.; vec3 s=fract(seed*vec3(17.3,53.7,91.1)); vec3 plaster=mix(vec3(.46,.36,.26),vec3(.70,.62,.52),sqrt(s.x)),wood=mix(vec3(.21,.135,.085),vec3(.42,.29,.19),s.y);
          float along=dot(P.xz,normalize(vec2(n.z,-n.x)+1e-5)),bay=mix(2.9,4.3,s.z),u=along/bay,f=vH/2.75+s.x; float wu=length(vec2(dFdx(along),dFdy(along)))/bay,wf=fwidth(f);
          vec3 wall=mix(plaster,wood,s.y<.22?1.:slats(f*.25+s.z,wf*.25,s.y<.6?.4:.12)); float glass=slats(u,wu,mix(.38,.62,s.x))*slats(f,wf,.55),ledge=slats(f+.12,wf,.12)*step(.35,s.z); wall=mix(wall*mix(1.,.7,ledge),vec3(.035,.045,.055),glass*.88);
          l=wall*rock(n,lit,1e3)+glass*dome(normalize(reflect(way,n)*vec3(1,.4,1)+vec3(0,.12,0)))*.16; vec2 cell=floor(vec2(u,f)); l+=mix(vec3(1.,.55,.2),vec3(1.,.8,.55),h2(cell+seed))*step(h2(cell+seed*41.),.3)*glass*uLamps*2.4; }
        vec3 pass,add; air(vP,d,lit,pass,add); o=vec4(seen(l*pass+add),1); }`, at); // prettier-ignore
    const LAMP = 'uniform vec4 uCasts[4]; vec4 lamp(vec3 P){ vec4 p=vec4(P,1); return vec4(vec3(dot(uCasts[0],p),dot(uCasts[1],p),dot(uCasts[2],p))*2.-1.,1); }';
    this.woodsCast = program(gl, `${WOODS} ${LAMP} uniform vec3 uTo; out vec2 vT; void main(){ uint s=seed(); vec3 P=place(s); Tree t=tree(uTo,P,s,1.5); vT=t.uv; gl_Position=t.tall<.4?vec4(2,2,2,1):lamp(P+t.mid); }`, 'in vec2 vT; uniform sampler2D uA; void main(){ if(texture(uA,vT).a<.4) discard; }', at); // prettier-ignore
    // Houses cast as if they stood 8 m deeper: in the low sun of winter whole streets would lie in the shade of the next row, which the map of the game does not show either.
    this.homesCast = program(gl, `${HOMES} ${LAMP} void main(){ gl_Position=lamp(place()-vec3(0,8,0)); }`, 'void main(){}', at);
    this.map = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.map);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, fine, fine);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v); // prettier-ignore
    this.into = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.into);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.map, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.shapes = new Float32Array(SHAPE.flat());
  }
  /** Lays what stands on a tile on the graphics chip. */
  put(t, o) {
    const { gl } = this, list = (attribute, data, kind = gl.UNSIGNED_BYTE) => { // prettier-ignore
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      return b;
    };
    const s = (t.stand = { quarters: [], bytes: o.trees.length + o.corners.byteLength + o.sides.byteLength, buffers: [], arrays: [] });
    if (o.trees.length) {
      const b = list(0, o.trees);
      s.buffers.push(b);
      for (let q = 0, from = 0; q < 4; from += o.quarters[q++] * 4) {
        const a = gl.createVertexArray();
        gl.bindVertexArray(a);
        gl.bindBuffer(gl.ARRAY_BUFFER, b);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribIPointer(0, 4, gl.UNSIGNED_BYTE, 0, from);
        gl.vertexAttribDivisor(0, 1);
        s.arrays.push(a);
        s.quarters.push([a, o.quarters[q]]);
      }
    }
    if (o.sides.length) {
      const a = gl.createVertexArray();
      gl.bindVertexArray(a);
      const b = list(0, o.corners), i = gl.createBuffer(); // prettier-ignore
      gl.enableVertexAttribArray(0);
      gl.vertexAttribIPointer(0, 4, gl.UNSIGNED_SHORT, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, i);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, o.sides, gl.STATIC_DRAW);
      s.buffers.push(b, i);
      s.arrays.push(a);
      s.homes = [a, o.sides.length];
    }
    gl.bindVertexArray(null);
    this.fresh = true;
  }
  drop(t) {
    t.stand?.buffers.forEach(b => this.gl.deleteBuffer(b));
    t.stand?.arrays.forEach(a => this.gl.deleteVertexArray(a));
    t.stand = null;
  }
  /** The square whose shadows are drawn: round what one looks at, as wide as one sees. Works only when something has changed. */
  cast(tiles, eye, to, news) {
    const { gl, n } = this, d = eye.now.d, on = this.ready === 2 && d < 5200 && to[1] > 0.02; // prettier-ignore
    if (!on) return void ((this.square = null), (this.numbers = [0, 0, 0, 0]));
    const size = 2 ** (Math.ceil(Math.log2(Math.min(Math.max(d * 2.6, 900), 6400)) * 2) / 2), ahead = size * 0.12, x = eye.now.x + Math.sin(eye.now.a) * ahead, z = eye.now.z - Math.cos(eye.now.a) * ahead, y = eye.now.y; // prettier-ignore
    // From afar their shade comes little by little: all at once it was a flash over the woods.
    const dark = Math.min(Math.max((to[1] - 0.02) * 30, 0), 1) * Math.min((5200 - d) / 700, 1), other = Math.abs((this.numbers?.[3] ?? 0) - dark) > 4e-3;
    const was = this.square, moved = !was || Math.hypot(was.x - x, was.z - z, (was.y - y) * 0.7) > size * 0.14 || was.size < size * 0.99 || was.size > size * 1.5; // prettier-ignore
    if (!moved && was.sun === to.join() && was.news === news && !this.fresh) return other && ((this.numbers[3] = dark), true);
    const q = moved ? { x, y, z, size } : was;
    this.square = { ...q, sun: to.join(), news };
    this.fresh = false;
    const flat = Math.hypot(to[0], to[2]), R = [to[2] / flat, 0, -to[0] / flat], U = [to[1] * R[2] - to[2] * R[1], to[2] * R[0] - to[0] * R[2], to[0] * R[1] - to[1] * R[0]], deep = q.size * 1.2 + 1200, dot = 1 / n; // prettier-ignore
    if (U[1] < 0) U.forEach((v, i) => (U[i] = -v));
    const side = v => { const c = Math.round(((v[0] * q.x + v[1] * q.y + v[2] * q.z) / q.size) * n) / n; return [v[0] / q.size, v[1] / q.size, v[2] / q.size, 0.5 - c]; }; // whole points: what stands still keeps its shadow when the square moves
    this.sides = [side(R), side(U), [-to[0] / deep, -to[1] / deep, -to[2] / deep, 0.5 + (to[0] * q.x + to[1] * q.y + to[2] * q.z) / deep]];
    this.numbers = [1, 1 / deep, dot * 0.75, dark];
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.into);
    gl.viewport(0, 0, n, n);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    const half = q.size * 0.62 + 60, here = tiles.standing().filter(t => t.x0 < q.x + half && t.x0 + t.span > q.x - half && t.z0 < q.z + half && t.z0 + t.span > q.z - half); // prettier-ignore
    let u = this.woodsCast.use();
    this.#sides(u, [0, 0, 0]);
    gl.uniform3fv(u.uTo, to);
    gl.uniform4fv(u.uShape, this.shapes);
    gl.uniform1i(u.uA, 0);
    gl.uniform1i(u.uH, 1);
    gl.uniform1i(u.uPH, 2);
    bind(gl, 0, this.sheets[0]);
    for (const t of here)
      t.stand.quarters.forEach(([a, many], k) => {
        if (!many) return;
        const child = t.kids?.[k], g = child?.state === 2 ? child : t; // prettier-ignore
        bind(gl, 1, g.high);
        bind(gl, 2, g.high);
        this.#quarter(u, t, g, k, [0, 0, 0], 1, 1, many, 1);
        gl.bindVertexArray(a);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, many);
      });
    u = this.homesCast.use();
    this.#sides(u, [0, 0, 0]);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.5, 2);
    for (const t of here) {
      if (!t.stand.homes) continue;
      gl.uniform4f(u.uAt, t.x0, t.z0, 0, 0);
      gl.bindVertexArray(t.stand.homes[0]);
      gl.drawElements(gl.TRIANGLES, t.stand.homes[1], gl.UNSIGNED_SHORT, 0);
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return true;
  }
  /** from: where the numbers of the drawing program are counted from. */
  #sides(u, from) {
    const { gl, sides, numbers } = this;
    if (sides) gl.uniform4fv(u.uCasts, [...sides.flatMap(s => [s[0], s[1], s[2], s[3] + s[0] * from[0] + s[1] * from[1] + s[2] * from[2]]), ...(numbers ?? [0, 0, 0, 0])]);
    else gl.uniform4fv(u.uCasts, new Float32Array(16));
  }
  /** Tells a program where the shadows lie, and binds them. */
  told(u, eye, place) {
    this.#sides(u, [eye.x, 0, eye.z]);
    this.gl.uniform1i(u.uCast, place);
    bind(this.gl, place, this.map);
  }
  #quarter(u, t, g, k, eye, fade, share, many, grow) {
    const { gl } = this, own = g === t, up = g.up ?? g, high = g.lent ? up : g; // prettier-ignore
    gl.uniform4f(u.uAt, g.x0 - eye[0], g.z0 - eye[2], g.span, 0);
    gl.uniform4f(u.uQ, own ? (k & 1) / 2 : 0, own ? (k >> 1) / 2 : 0, own ? 0.5 : 1, 0);
    gl.uniform3f(u.uHS, high.lo, high.by, 0);
    gl.uniform4f(u.uPHS, up.lo, up.by, g.x & 1, g.y & 1);
    gl.uniform1f(u.uK, fade);
    gl.uniform1f(u.uMany, many);
    gl.uniform1f(u.uShare, share);
    gl.uniform1f(u.uGrow, grow);
  }
  /** list: the tiles drawn in this picture. light(u): gives a program the numbers of the light. Gives true while something still grows. */
  draw(list, eye, dot, now, light, few) {
    const { gl } = this;
    let growing = false;
    if (this.ready !== 2) return true;
    const seen = list.filter(t => (t.l === 7 ? t : t.up)?.stand && t.l >= 7);
    if (!seen.length) return false;
    const grow = t => { const k = Math.min((now - (t.stand.born ??= now)) / 600, 1); if (k < 1) growing = true; return k * k * (3 - 2 * k); }; // prettier-ignore
    let u = this.homes.use(), done = new Set(); // prettier-ignore
    light(u);
    for (const s of seen) {
      const t = s.l === 7 ? s : s.up;
      if (!t.stand.homes || done.has(t)) continue;
      done.add(t);
      gl.uniform4f(u.uAt, t.x0 - eye.x, t.z0 - eye.z, 0, 0);
      gl.uniform1f(u.uGrow, grow(t));
      gl.bindVertexArray(t.stand.homes[0]);
      gl.drawElements(gl.TRIANGLES, t.stand.homes[1], gl.UNSIGNED_SHORT, 0);
    }
    u = this.woods.use();
    light(u);
    gl.uniform4fv(u.uShape, this.shapes);
    for (const [i, name] of ['uH', 'uPH', 'uA', 'uB'].entries()) gl.uniform1i(u[name], i);
    bind(gl, 2, this.sheets[0]);
    bind(gl, 3, this.sheets[1]);
    gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    for (const g of seen) {
      const t = g.l === 7 ? g : g.up, k = g.lent ? 0 : Math.min((now - g.born) / 420, 1), dots = 10 / (g.far * dot), share = Math.min(Math.max((dots - 1.4) / few, 0), 1); // prettier-ignore
      if (!share || !t.stand.quarters.length) continue;
      bind(gl, 0, (g.lent ? g.up : g).high);
      bind(gl, 1, (g.up ?? g).high);
      for (const q of g === t ? [0, 1, 2, 3] : [(g.x & 1) + (g.y & 1) * 2]) {
        const [a, many] = t.stand.quarters[q], n = Math.ceil(many * share); // prettier-ignore
        if (!n) continue;
        this.#quarter(u, t, g, q, [eye.x, 0, eye.z], k * k * (3 - 2 * k), share >= 1 ? 2 : share, many, grow(t));
        gl.bindVertexArray(a);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
        this.count += n;
      }
    }
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    gl.bindVertexArray(null);
    return growing;
  }
}
