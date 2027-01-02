// What is written on the mountain: the runs in their colours, the lifts, the names. Lines are drawn by the graphics chip, on the snow, and go behind a ridge as real ones would; words stand on a sheet over it.
import { CURVE, program } from './gl.js';
import { alone } from '../summits.js';
const { abs, hypot, max, min } = Math,
  clamp = (v, a, b) => min(max(v, a), b),
  soft = (a, b, x) => ((x = clamp((x - a) / (b - a), 0, 1)), x * x * (3 - 2 * x)),
  FONT = '"Avenir Next",Avenir,Words,"Segoe UI",Roboto,system-ui,sans-serif',
  LEVELS = ['green', 'blue', 'red', 'black', 'free', 'lift'],
  COLOUR = ['#3f9b57', '#2f74c8', '#c8372f', '#1d1d1f', '#c98a1b', '#ffffff'],
  rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255),
  high = m => `${String(m).replace(/\B(?=(\d{3})+$)/g, '\u00a0')} m`;
export class Marks {
  lit = null; // the run or lift that is shown
  over = null; // and the one under the pointer
  only = null; // the colours that are asked for; the others stand back
  names = [];
  here = null; // where the visitor stands: x, z, and how sure that is, metres
  ratio = 0; // dots to a point of the page; 0: as the screen has them
  constructor(gl, sheet, eye) {
    Object.assign(this, { gl, sheet, eye, c: sheet.getContext('2d') });
    this.draws = program(gl, `
      in vec4 A,B,C,D; in vec2 IB,IC; uniform mat4 uView; uniform vec3 uEye; uniform vec2 uSize; uniform float uHalf,uPx,uLit,uOver,uSeen[6]; uniform vec4 uFrom; out float vD,vS,vA; flat out float vHalf; flat out vec2 vId;
      vec4 put(vec3 p,out vec2 s){ p-=uEye; p.y+=2.5-dot(p.xz,p.xz)/${CURVE}.; float d=length(p); p*=1.-min((14.+.006*d)/d,.5); vec4 c=uView*vec4(p,1); s=c.xy/max(c.w,1e-3)*uSize*.5; return c; }
      void main(){ vec2 a,b,c,d; vec4 p=put(A.xyz,a),q=put(B.xyz,b),r=put(C.xyz,c),t=put(D.xyz,d); vId=IB; float end=float(gl_VertexID&1),side=float(gl_VertexID>>1)*2.-1.;
        if(IB.x!=IC.x||C.w<=B.w||q.w<2.||r.w<2.){ gl_Position=vec4(2,2,2,1); return; }
        vec2 way=normalize(c-b+1e-5),was=p.w>2.&&distance(a,b)>.5?normalize(b-a):way,next=t.w>2.&&distance(c,d)>.5?normalize(d-c):way,e=normalize((end<.5?was+way:way+next)+way*1e-3),n=vec2(-e.y,e.x); float k=dot(n,vec2(-way.y,way.x)); if(k<.5){ n=vec2(-way.y,way.x); k=1.; }
        bool on=uLit==IB.x||uOver==IB.x; vHalf=uHalf+(on?(uHalf>1.6*uPx?1.35:.7)*uPx:0.); float w=vHalf+1.; vD=side*w; vS=mix(B.w,C.w,end); vec4 o=end<.5?q:r; vec3 g=end<.5?B.xyz:C.xyz;
        vA=smoothstep(uFrom.z,uFrom.z*.92-60.,distance(g.xz,uFrom.xy))*(uLit>=0.&&!on?.45:1.)*(on?1.:uSeen[int(IB.y+.5)]); o.xy+=n*side*w/k*2./uSize*o.w; gl_Position=o; }`, `
      in float vD,vS,vA; flat in float vHalf; flat in vec2 vId; uniform vec3 uColour[6]; uniform float uWhite,uDash; out vec4 o;
      void main(){ float a=clamp(vHalf+.5-abs(vD),0.,1.)*vA; if(vId.y>3.5&&vId.y<4.5){ float s=fract(vS/uDash),w=fwidth(vS/uDash); a*=smoothstep(.62+w,.62-w,s); }
        vec3 c=uWhite>0.?vec3(1):uColour[int(vId.y+.5)]; a*=uWhite>0.?uWhite:1.; if(a<.004) discard; o=vec4(c,a); }`, { A: 0, B: 1, C: 2, D: 3, IB: 4, IC: 5 });
  }
  /** about: map.json */
  lay(about) {
    const { gl } = this, data = [], at = { runs: 0, lifts: 0 }; // prettier-ignore
    this.points = []; // x, y, z of every run, to find what lies under the pointer
    const line = (pts, id, level) => {
      let s = 0;
      pts.forEach((p, i) => {
        if (i) s += hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1], p[2] - pts[i - 1][2]) || 0.01;
        const one = [...p, s, id, level];
        data.push(...one);
        if (!i || i === pts.length - 1) data.push(...one);
      });
    };
    about.runs.forEach((r, i) => (r.parts ?? [r.pts]).forEach(p => line(p, i, LEVELS.indexOf(r.level))));
    at.runs = data.length / 6 - 3;
    const from = data.length / 6;
    about.lifts.forEach((l, i) => line(l.pts.map(([x, y, z]) => [x, y + 6, z]), 10000 + i, 5));
    at.lifts = data.length / 6 - from - 3;
    this.about = about;
    this.at = at;
    const buffer = gl.createBuffer(), all = new Float32Array(data); // prettier-ignore
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, all, gl.STATIC_DRAW);
    this.arrays = [0, from].map(first => {
      const v = gl.createVertexArray();
      gl.bindVertexArray(v);
      for (const [i, n, o] of [[0, 4, 0], [1, 4, 24], [2, 4, 48], [3, 4, 72], [4, 2, 40], [5, 2, 64]]) (gl.enableVertexAttribArray(i), gl.vertexAttribPointer(i, n, gl.FLOAT, false, 24, first * 24 + o), gl.vertexAttribDivisor(i, 1)); // prettier-ignore
      return v;
    });
    gl.bindVertexArray(null);
    this.data = all;
    this.runs = from;
    const far = alone(about.peaks),
      ends = about.lifts.flatMap(l => [l.pts[0], l.pts.at(-1)]),
      up = p => ends.some(e => hypot(e[0] - p.x, e[2] - p.z) < 300), // a lift goes up to it
      words = [...about.places.map((p, i) => ({ ...p, y: p.y + 20, kind: 'village', held: true, rank: 1e5 - i })), ...about.peaks.map((p, i) => ({ ...p, y: p.y + 4, sub: p.ele ? high(p.ele) : '', kind: 'peak', held: up(p), rank: far[i] + (p.great ? 2e5 : 0) }))]; // a summit everybody knows goes before the villages
    for (const r of about.runs) {
      if (!r.name) continue;
      const part = (r.parts ?? [r.pts]).reduce((a, b) => (b.length > a.length ? b : a)), [x, y, z] = part[part.length >> 1]; // prettier-ignore
      words.push({ name: r.name, x, y: y + 2, z, kind: 'run', rank: r.len / 1e5, run: r });
    }
    this.names = words.sort((a, b) => b.rank - a.rank).map(w => ({ ...w, a: 0, open: 0, aside: 0 }));
  }
  /** The run whose line lies nearest to this place of the picture. */
  find(px, py, reach = 14) {
    const { data: d, eye } = this, o = [0, 0], p = [0, 0]; // prettier-ignore
    let best = reach, got = null; // prettier-ignore
    for (let i = 6; i < this.runs * 6; i += 6) {
      if (d[i + 4] !== d[i - 2] || d[i + 3] <= d[i - 3] || !this.#asked(LEVELS[d[i + 5]]) || !eye.put(d[i], d[i + 1], d[i + 2], o) || !eye.put(d[i - 6], d[i - 5], d[i - 4], p)) continue;
      const x = p[0] - o[0], y = p[1] - o[1], t = clamp(((px - o[0]) * x + (py - o[1]) * y) / max(x * x + y * y, 1e-6), 0, 1), far = hypot(o[0] + x * t - px, o[1] + y * t - py); // prettier-ignore
      if (far < best && eye.sees(d[i], d[i + 1] + 4, d[i + 2])) (best = far), (got = { run: this.about.runs[d[i + 4]], x: d[i], y: d[i + 1], z: d[i + 2] });
    }
    return got;
  }
  #asked(level) {
    return !this.only || this.only.includes(level);
  }
  /** px: points of the picture for one of the page. wave: how far the lines have run out. */
  lines(px, w, h, from, wave) {
    if (!this.arrays) return;
    const { gl, eye, at } = this, u = this.draws.use(), far = eye.now.d, wide = clamp(3.2 - far / 3200, 1.5, 3), id = r => (r ? (r.seats === undefined ? r.n : 10000 + r.n) : -1); // prettier-ignore
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.uniformMatrix4fv(u.uView, false, eye.view);
    gl.uniform3f(u.uEye, eye.x, eye.y, eye.z);
    gl.uniform2f(u.uSize, w, h);
    gl.uniform1f(u.uPx, px);
    gl.uniform1f(u.uLit, id(this.lit));
    gl.uniform1f(u.uOver, id(this.over));
    gl.uniform4f(u.uFrom, from[0], from[1], wave, 0);
    gl.uniform1f(u.uDash, 2 ** Math.round(Math.log2((far * eye.t * 2 * 13) / eye.h)));
    gl.uniform3fv(u.uColour, COLOUR.flatMap(rgb));
    gl.uniform1fv(u.uSeen, LEVELS.map(l => (l === 'lift' || this.#asked(l) ? 1 : 0.16)));
    const draw = (k, half, white, n) => {
      gl.bindVertexArray(this.arrays[k]);
      gl.uniform1f(u.uHalf, half * px);
      gl.uniform1f(u.uWhite, white);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    };
    if (at.runs > 0) draw(0, (wide + 1.8) / 2, 0.62, at.runs), draw(0, wide / 2, 0, at.runs); // prettier-ignore
    if (at.lifts > 0) draw(1, 0.5, 0.55, at.lifts);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
  /** A word with its soft shadow, painted once. */
  #word(n, ratio) {
    if (n.picture?.ratio === ratio) return n.picture;
    const run = n.kind === 'run', size = n.kind === 'village' ? 17 : run ? 11.5 : 13, text = run ? n.name : n.name.toUpperCase(), s = document.createElement('canvas'), c = s.getContext('2d'), font = () => ((c.font = `${run ? 600 : 700} ${size}px ${FONT}`), 'letterSpacing' in c && (c.letterSpacing = run ? '.02em' : '.09em')); // prettier-ignore
    font();
    const w = Math.ceil(c.measureText(text).width) + 26, h = size + 22 + (n.sub ? 15 : 0); // prettier-ignore
    s.width = w * ratio;
    s.height = h * ratio;
    c.scale(ratio, ratio);
    font();
    Object.assign(c, { textAlign: 'center', fillStyle: '#fff', shadowColor: 'rgba(8,20,38,.75)', shadowBlur: 9 * ratio });
    c.fillText(text, w / 2, size + 8);
    if (n.sub) (c.font = `500 11px ${FONT}`), 'letterSpacing' in c && (c.letterSpacing = '.04em'), c.fillText(n.sub, w / 2, size + 22); // prettier-ignore
    return (n.picture = Object.assign(s, { ratio, w, h, base: size + 8 + (n.sub ? 14 : 0) }));
  }
  /** The visitor's own place: a round spot, paler behind a ridge, and round it how far off it may be. */
  #me() {
    const { c, eye, here } = this, y = eye.height(here.x, here.z) + 2, o = [0, 0]; // prettier-ignore
    if (!eye.put(here.x, y, here.z, o)) return;
    c.globalAlpha = eye.sees(here.x, y + 10, here.z) ? 1 : 0.5;
    const spot = (r, colour) => (c.beginPath(), c.arc(o[0], o[1], r, 0, 7), (c.fillStyle = colour), c.fill()),
      wide = (here.r * eye.h) / (2 * eye.t * hypot(eye.x - here.x, eye.y - y, eye.z - here.z));
    if (wide > 16) spot(min(wide, 160), 'rgba(54,132,255,.16)');
    c.shadowColor = 'rgba(8,20,38,.6)';
    c.shadowBlur = 10;
    spot(11, '#fff');
    c.shadowBlur = 0;
    spot(7.5, '#2f7dff');
    c.globalAlpha = 1;
  }
  /** Gives true while a word is still coming or going. */
  words(dt, show, free, edge = { left: 0, right: 0 }) {
    const { c, sheet, eye } = this, ratio = this.ratio || min(devicePixelRatio || 1, 2), W = eye.w, H = eye.h, far = eye.now.d, o = [0, 0], taken = [], e = 1 - Math.exp(-7 * dt), runs = soft(4200, 2600, far); // prettier-ignore
    if (sheet.width !== Math.round(W * ratio) || sheet.height !== Math.round(H * ratio)) (sheet.width = Math.round(W * ratio)), (sheet.height = Math.round(H * ratio));
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.clearRect(0, 0, W, H);
    this.turn = ((this.turn ?? 0) + 1) % 4;
    let busy = false;
    this.names.forEach((n, i) => {
      const run = n.kind === 'run', lit = run && (n.run === this.lit || n.run === this.over); // prettier-ignore
      if ((run && ((runs <= 0 && !lit) || !this.#asked(n.run.level))) || !eye.put(n.x, n.y, n.z, o)) return void (n.a = 0);
      const [x, y] = o;
      let up = run ? 0 : n.kind === 'village' ? 34 : 26 + min(far / 400, 12);
      if (x < -100 || y < -20 || x > W + 100 || y > H + 60) return void (n.a = 0);
      if (i % 4 === this.turn || !n.a) n.open = eye.sees(n.x, n.y + 12, n.z);
      const s = this.#word(n, ratio), w = s.w / 2 - 6, slide = n.held ? w - 14 : 0; // prettier-ignore
      let wx = x + clamp(max(edge.left + w + 4 - x, 0) || min(W - edge.right - w - 4 - x, 0), -slide, slide); // beside the picture's edge the word slides along its pole's head, back into it, so a village or a summit with a lift keeps its name there
      const room = up => !free || free(wx - w, y - up + (run ? 4 : 0) - s.h + 8, wx + w, y + 4),
        hits = wx => taken.some(t => abs(t[0] - wx) < t[2] + w && abs(t[1] - y1) < (run && t[3] ? 17 : 40)); // prettier-ignore
      while (up > 12 && !room(up)) up -= 1; // under the edge of the picture the word comes down its pole
      const y1 = y - up + (run ? 4 : 0);
      if (n.kind === 'village' && hits(wx)) {
        // Another name stands there: a village slides along its pole's head to the nearer side of it, if that is far enough.
        const beside = taken.flatMap(t => [t[0] + t[2] + w + 1, t[0] - t[2] - w - 1]).filter(at => abs(at - x) <= slide && at - w > edge.left && at + w < W - edge.right && !hits(at));
        if (beside.length) wx = beside.reduce((a, b) => (abs(b - x) < abs(a - x) ? b : a));
      }
      const clash = !lit && (hits(wx) || !room(up));
      const want = show && n.open && !clash ? 1 : 0; // prettier-ignore
      if (want) taken.push([wx, y1, w, run]);
      if (abs(want - n.a) > 0.01) (n.a += (want - n.a) * e), (busy = true); // prettier-ignore
      else n.a = want;
      if (n.a < 0.02) return void (n.aside = wx - x);
      if (abs(wx - x - n.aside) > 0.3) (n.aside += (wx - x - n.aside) * e), (busy = true); // it glides there, it never jumps
      else n.aside = wx - x;
      const rise = (1 - n.a) * 8;
      c.globalAlpha = n.a * (run && !lit ? runs : 1);
      if (!run) {
        c.fillStyle = 'rgba(8,20,38,.22)';
        c.fillRect(x - 1.75, y1 + 5 + rise, 3.5, max(up - 5 - rise, 0));
        c.fillStyle = '#fff';
        c.fillRect(x - 0.75, y1 + 5 + rise, 1.5, max(up - 5 - rise, 0));
        c.beginPath();
        c.arc(x, y, 2.6, 0, 7);
        c.fill();
      }
      c.drawImage(s, x + n.aside - s.w / 2, y1 - s.base + rise, s.w, s.h);
    });
    c.globalAlpha = 1;
    if (this.here) this.#me();
    return busy;
  }
}
