// Which places lie in the shade of a mountain, for any hour, worked out anew whenever the sun moves. For every place: how high the shade reaches there. A place takes the shade of the next one towards the
// sun, a little lower; then of the one two further, then four, eight ... so eleven quick passes look eleven hundred steps far. Three squares: all the land, the mountain, and what one looks at.
import { CELLS, EXTRA, WIDE, bind, program, texture } from './gl.js';
const FULL = 'const vec2 C[3]=vec2[3](vec2(-1,-1),vec2(3,-1),vec2(-1,3));void main(){gl_Position=vec4(C[gl_VertexID],0,1);}';
export class Shade {
  /** fine: points across the two finer squares. */
  constructor(gl, fine) {
    this.gl = gl;
    this.maps = [{ n: 1024, size: 131072 }, { n: fine, size: 32768 }, { n: fine, size: 0 }].map(m => ({ ...m, x: 0, z: 0, done: null }));
    this.raise = program(gl, `
      uniform vec4 uAt; out vec2 vT; // where the tile lies in the square, -1..1
      void main(){ vec2 g=vec2(gl_VertexID&1,gl_VertexID>>1); vT=g; gl_Position=vec4(uAt.xy+g*uAt.zw,0,1); }`, `
      uniform usampler2D uH; uniform vec2 uHS; in vec2 vT; out float o;
      float at(ivec2 p){ return float(texelFetch(uH,p,0).r); }
      void main(){ vec2 q=vT*${CELLS}.+${EXTRA}.; ivec2 a=ivec2(floor(q)); vec2 f=q-vec2(a);
        o=uHS.x+uHS.y*mix(mix(at(a),at(a+ivec2(1,0)),f.x),mix(at(a+ivec2(0,1)),at(a+ivec2(1,1)),f.x),f.y); }`);
    // uStep: the way to go in cells, one of the two numbers whole; how much lower the shade is there. uUp: the wider square, for what stands outside of this one
    this.sweep = program(gl, FULL, `
      uniform sampler2D uS,uUp; uniform vec3 uStep; uniform float uFirst; uniform vec4 uOut; uniform vec4 uWay; uniform float uN; out float o;
      float at(ivec2 p){ return any(lessThan(p,ivec2(0)))||any(greaterThanEqual(p,ivec2(int(uN))))?-1e5:texelFetch(uS,p,0).r; }
      float next(ivec2 p,vec2 s){ vec2 q=vec2(p)+s; ivec2 a=ivec2(floor(q+1e-3)); vec2 f=max(q-vec2(a),0.); float x=at(a); float w=max(f.x,f.y); return w<2e-3?x:mix(x,at(a+(f.x>f.y?ivec2(1,0):ivec2(0,1))),w); }
      float wide(vec2 q){ q-=.5; ivec2 a=ivec2(floor(q)); vec2 f=q-vec2(a); ivec2 m=textureSize(uUp,0)-1;
        return mix(mix(texelFetch(uUp,clamp(a,ivec2(0),m),0).r,texelFetch(uUp,clamp(a+ivec2(1,0),ivec2(0),m),0).r,f.x),mix(texelFetch(uUp,clamp(a+ivec2(0,1),ivec2(0),m),0).r,texelFetch(uUp,clamp(a+1,ivec2(0),m),0).r,f.x),f.y); }
      void main(){ ivec2 p=ivec2(gl_FragCoord.xy); float s=next(p,uStep.xy)-uStep.z; o=uFirst>.5?s:max(texelFetch(uS,p,0).r,s);
        if(uOut.z>0.){ vec2 c=vec2(p)+.5; vec2 t=mix((uN-c)/max(uWay.xy,vec2(1e-6)),-c/min(uWay.xy,vec2(-1e-6)),lessThan(uWay.xy,vec2(0))); float k=max(min(t.x,t.y),0.); // cells to the edge, along the way
          vec2 q=(c+uWay.xy*k)*uOut.z+uOut.xy; if(all(greaterThan(q,vec2(0)))&&all(lessThan(q,vec2(uOut.w)))) o=max(o,wide(q)-k*uWay.z); } }`);
    this.none = gl.createVertexArray();
    this.into = gl.createFramebuffer();
  }
  #room(m) {
    const { gl } = this;
    m.t ??= [0, 1].map(() => {
      const t = texture(gl);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R32F, m.n, m.n);
      return t;
    });
  }
  /** The square one looks at lies round (x, z) and is so wide that what is looked at from d metres fits in. */
  look(x, z, d) {
    const m = this.maps[2], size = 2 ** Math.min(Math.max(Math.ceil(Math.log2(d * 5)), 11), 15), grid = size / 16; // prettier-ignore
    if (size === m.size && Math.hypot(x - m.x, z - m.z) < size * 0.14) return;
    Object.assign(m, { size, x: Math.round(x / grid) * grid, z: Math.round(z / grid) * grid, done: null });
  }
  /** all: every square is out of date (the sun, or new land). Works on what is old; gives true when something has changed. */
  update(tiles, to, fresh) {
    const { gl } = this;
    let any = false;
    for (const [i, m] of this.maps.entries()) {
      if (!fresh && m.done === tiles.news && !any) continue;
      if (!m.size) continue;
      any = true;
      m.done = tiles.news;
      // What stands outside of a square is asked of the next wider one that holds all of it: the finest may reach out over the middle one, and found no ridge there to stand in its shade.
      const holds = u => Math.max(Math.abs(m.x - u.x), Math.abs(m.z - u.z)) + m.size / 2 <= u.size / 2;
      this.#make(m, this.maps.slice(0, i).findLast(holds) ?? this.maps[i - 1], tiles, to);
    }
    return any;
  }
  #make(m, up, tiles, to) {
    const { gl } = this, n = m.n, cell = m.size / n; // prettier-ignore
    this.#room(m);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.into);
    gl.viewport(0, 0, n, n);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.none);
    const target = t => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    // The land as it is known by now, coarse tiles first.
    target(m.t[0]);
    gl.clearColor(-1e4, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    let u = this.raise.use();
    gl.uniform1i(u.uH, 0);
    const x0 = m.x - m.size / 2, z0 = m.z - m.size / 2; // prettier-ignore
    for (const t of tiles.over(x0, z0, m.size, cell)) {
      bind(gl, 0, t.high);
      gl.uniform2f(u.uHS, t.lo, t.by);
      gl.uniform4f(u.uAt, ((t.x0 - x0) / m.size) * 2 - 1, ((t.z0 - z0) / m.size) * 2 - 1, (t.span / m.size) * 2, (t.span / m.size) * 2);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    const flat = Math.hypot(to[0], to[2]) || 1e-6, most = Math.max(Math.abs(to[0]), Math.abs(to[2])) || 1e-6, sx = to[0] / most, sz = to[2] / most, tan = Math.max(to[1], 1e-3) / flat, down = tan * cell * Math.hypot(sx, sz); // prettier-ignore
    u = this.sweep.use();
    gl.uniform1i(u.uS, 0);
    gl.uniform1i(u.uUp, 1);
    gl.uniform1f(u.uN, n);
    gl.uniform4f(u.uWay, sx, sz, down, 0);
    bind(gl, 1, up?.t[0] ?? null);
    const turns = Math.min(Math.ceil(Math.log2(Math.max(4200 / down, 2))), Math.log2(n)) + 1;
    for (let k = 0; k < turns; k++) {
      const far = k ? 2 ** (k - 1) : 1, last = k === turns - 1; // prettier-ignore
      target(m.t[1]);
      bind(gl, 0, m.t[0]);
      gl.uniform1f(u.uFirst, k ? 0 : 1);
      gl.uniform3f(u.uStep, sx * far, sz * far, down * far);
      if (last && up) gl.uniform4f(u.uOut, ((x0 - up.x + up.size / 2) / up.size) * up.n, ((z0 - up.z + up.size / 2) / up.size) * up.n, cell / (up.size / up.n), up.n);
      else gl.uniform4f(u.uOut, 0, 0, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      m.t.reverse();
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
}
