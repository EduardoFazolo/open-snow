// The mountain as a map, for any page: light enough for a phone, there within a second, and lit as in the game.
//   import { open } from './map/map.js';
//   const map = await open(canvas, 'les-2-alpes', { hour: 15 });
//   map.fly({ x, z, d, a, p }); map.show(run | lift | null); map.only(['blue'] | null); map.hour = 9.5; map.on('pick', (run | null, place) => ...); map.close();
// coarse: of the first parcel only the tiles up to this level are taken, for a view that is not the one it was made for. least: so flat the land may be looked at, for a summit against the sky.
// room(): how many points of the screen lie under words, { left, top, right, bottom }: the mountain stands in the middle of what is left. veiled: nothing is written on it before map.start().
// off: a map that lies on no page but on a board in the headset (src/vr/map.js): { w, h } its size in points, ratio: dots to a point, reach: how far beside a run one may point, beat(f): gives it its next picture. Its words lie on `map.sheet`.
// Nothing is drawn while nothing moves. How it is made: tools/map/bake.py; how it looks: look.js; its light: light.js.
import { CURVE, bind, program, texture } from './gl.js';
import { Eye } from './eye.js';
import { Light } from './light.js';
import { HEAVEN, LAND } from './look.js';
import { Marks } from './marks.js';
import { Near } from './near.js';
import { Shade } from './shade.js';
import { Tiles } from './tiles.js';
const { ceil, exp, hypot, max, min, round } = Math,
  unpack = async b => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()),
  bytes = async (url, how) => { const r = await fetch(url, how); if (!r.ok) throw new Error(`${url} ${r.status}`); return r.arrayBuffer(); }, // prettier-ignore
  lightBook = () => (lightBook.now ??= bytes(new URL('./light.bin', import.meta.url)).then(unpack));
/** The first parcel: which tiles there are, and the ones the first view needs, coarse ones first. They are used as they come in. */
async function parcel(url, asked, head, tile, coarse) {
  // Every level is some twice the one before it: so much holds all of the coarse ones, and nothing runs on behind the last of them.
  const r = await (asked ?? fetch(url, { priority: 'high', ...(coarse < 9 && { headers: { range: `bytes=0-${130e3 * 2 ** coarse}` } }) }));
  if (!r.ok) throw new Error(`${url} ${r.status}`);
  const from = r.body.getReader(); // prettier-ignore
  let have = new Uint8Array(0), at = 0; // prettier-ignore
  const next = async n => {
    while (have.length - at < n) {
      const { done, value } = await from.read();
      if (done) throw new Error('cut off');
      const all = new Uint8Array(have.length - at + value.length);
      all.set(have.subarray(at));
      all.set(value, have.length - at);
      have = all;
      at = 0;
    }
    return have.slice(at, (at += n));
  };
  const long = new DataView((await next(4)).buffer).getUint32(0, true), told = JSON.parse(new TextDecoder().decode(await unpack(await next(long)))); // prettier-ignore
  head(told);
  for (let i = 0; i < told.tiles.length; i += 2) {
    if (parseInt(told.tiles[i]) > coarse) return void from.cancel();
    tile(told.tiles[i], (await next(told.tiles[i + 1])).buffer);
  }
}
const taken = () => Object.assign(new Error('the chip was taken away'), { reason: 'lost' });
/** The map on this sheet. A phone may take the graphics chip away while it is still being made: then this ends with the reason 'lost' (and later the map says 'lost'); whoever asked begins again on a new sheet. */
export async function open(canvas, id, how) {
  const lost = new Promise((_, no) => canvas.addEventListener('webglcontextlost', () => no(taken()), { once: true })),
    made = make(canvas, id, how);
  lost.catch(() => {});
  try {
    return await Promise.race([made, lost]);
  } catch (e) {
    made.then(m => m.close(), () => {}); // prettier-ignore
    throw canvas.getContext('webgl2')?.isContextLost() ? taken() : e;
  }
}
async function make(canvas, id, { hour = 15, base = '/maps/', view = null, words = true, room = () => ({ left: 0, top: 0, right: 0, bottom: 0 }), veiled = false, lens = 0, least = 0.2, coarse = 99, about: written0 = null, first: asked = null, off = null } = {}) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance', stencil: false, preserveDrawingBuffer: !!off });
  if (!gl || !gl.getExtension('EXT_color_buffer_float')) throw Object.assign(new Error('no graphics'), { reason: 'graphics' });
  const small = matchMedia('(pointer:coarse)').matches || min(screen.width, screen.height) < 600, // a phone
    grid = small ? 64 : 128,
    land = program(gl, ...LAND, { aG: 0 }),
    heaven = program(gl, ...HEAVEN),
    shade = new Shade(gl, small ? 1024 : 2048),
    heard = {},
    say = (name, ...e) => heard[name]?.forEach(f => f(...e)),
    beat = off?.beat ?? (f => requestAnimationFrame(f)),
    sheet = Object.assign(document.createElement('canvas'), { className: 'map-words' });
  base = `${base}${id}/`;
  sheet.setAttribute('aria-hidden', 'true');
  sheet.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
  canvas.after(sheet);
  const near = new Near(gl, small ? 1536 : 2048, () => { due = true; wake(); }); // prettier-ignore
  const mesh = tile(gl, grid),
    sharp = gl.getExtension('EXT_texture_filter_anisotropic');
  let tiles, about, lit, book, plain, set = false, closed = false, frame = 0, then = 0, started = 0, ready = false, due = true, sunny = true, shadeAt = 0, busy = false, long = 0, sign = null; // prettier-ignore
  const wake = () => { if (!frame && !closed && set) frame = beat(tick); }; // prettier-ignore
  const begun = new Promise((yes, no) => {
    parcel(`${base}${(off ? off.w > off.h : canvas.clientWidth > canvas.clientHeight) ? 'wide' : 'tall'}.bin`, asked, told => {
      tiles = new Tiles(gl, base, told.index, { most: small ? 150 : 320, many: small ? 8 : 14, stamp: told.stamp ? `?${told.stamp}` : '', lots: told.lots });
      if (sharp) tiles.sharp = [sharp.TEXTURE_MAX_ANISOTROPY_EXT, min(small ? 4 : 8, gl.getParameter(sharp.MAX_TEXTURE_MAX_ANISOTROPY_EXT))];
      tiles.wake = wake;
      tiles.again = () => { due = true; wake(); }; // prettier-ignore
      tiles.near = near;
      tiles.still = true;
      about = told.about;
      yes();
    }, (key, b) => tiles.give(key, b), coarse).catch(no).then(() => { if (tiles) (tiles.parcel = due = true), wake(); }); // prettier-ignore; cut off half way: the rest is asked for one by one
  });
  const written = Promise.resolve(written0 ?? fetch(`${base}map.json`).then(r => r.json())); // names and lines come a moment after the land
  book = new Light(gl, await lightBook(), await begun.then(() => about));
  const eye = new Eye(canvas, (x, z) => tiles.height(x, z), [about.box[0] + 600, about.box[1] + 600, about.box[2] - 600, about.box[3] - 600]),
    marks = new Marks(gl, sheet, eye);
  if (off) marks.ratio = off.ratio;
  let clear = room(), before = null; // prettier-ignore
  Object.assign(eye, { lens, least });
  eye.most = max(about.view.d, about.tall?.d ?? 0) * 1.15;
  const size = () => {
    const w = off?.w ?? canvas.clientWidth, h = off?.h ?? canvas.clientHeight, k = off?.ratio ?? min(devicePixelRatio || 1, 2); // prettier-ignore
    if (!w || !h) return;
    canvas.width = round(w * k);
    canvas.height = round(h * k);
    eye.size(w, h);
    if (eye.now) clear = beside();
    due = true;
    wake();
  };
  const whole = () => (eye.aspect < 0.8 && about.tall ? { ...about.tall, d: about.tall.d * max(1, 0.46 / eye.aspect) } : { ...about.view, d: about.view.d * eye.room }),
    home = () => ({ ...whole(), ...view });
  /** The middle of what is free of words. */
  function beside() {
    const r = room();
    eye.aside = [(r.left - r.right) / eye.w, (r.bottom - r.top) / eye.h];
    wake();
    return r;
  }
  const free = (x0, y0, x1, y1) => x0 > clear.left && x1 < eye.w - clear.right && y0 > clear.top && y1 < eye.h - clear.bottom && !(x1 > eye.w - 116 && y0 < 116 && clear.top); // the ring of the day stands in that corner
  const watch = new ResizeObserver(size);
  if (!off) watch.observe(canvas);
  size();
  const names = ['Paint', 'Lean', 'H', 'PPaint', 'PLean', 'PH'];
  function camera(u) {
    gl.uniform3fv(u.uCamera, lit.camera);
    gl.uniform4fv(u.uCurve, lit.curve);
    gl.uniform1f(u.uCorner, lit.corner);
    gl.uniform2f(u.uSize, canvas.width, canvas.height);
    gl.uniform3fv(u.uTo, lit.sunTo);
    gl.uniform3fv(u.uSun, lit.sun);
  }
  /** All a program must know to light something: the sun, the sky, the air and who stands in whose shade. */
  function light(u) {
    camera(u);
    gl.uniformMatrix4fv(u.uView, false, eye.view);
    gl.uniform1f(u.uEyeY, eye.y);
    gl.uniform3fv(u.uLight, lit.light);
    gl.uniform3fv(u.uAmbient, lit.ambient);
    gl.uniform3fv(u.uDims, lit.dims);
    gl.uniform3fv(u.uAround, lit.around);
    gl.uniform3fv(u.uRockTint, lit.rockTint);
    for (const n of ['Shines', 'Pale', 'Wet', 'Air', 'Mist', 'Gold', 'Back', 'Sunk', 'GlowBack', 'RockShade', 'Dusk']) gl.uniform1f(u[`u${n}`], lit[n[0].toLowerCase() + n.slice(1)]);
    gl.uniform3f(u.uLow, about.low - 374, about.low, 0);
    gl.uniform1f(u.uTwigs, about.twigs ? 1 : 0);
    gl.uniform4fv(u.uS, shade.maps.flatMap(m => (m.t && m.size ? [m.x - m.size / 2 - eye.x, m.z - m.size / 2 - eye.z, m.n / m.size, m.n] : [0, 0, 1, 0])));
    shade.maps.forEach((m, i) => bind(gl, 6 + i, m.t?.[0] ?? null));
    bind(gl, 9, book.dome);
    bind(gl, 10, book.fall);
    for (const [n, i] of [['S0', 6], ['S1', 7], ['S2', 8], ['Dome', 9], ['Fall', 10]]) gl.uniform1i(u[`u${n}`], i);
    gl.uniform1f(u.uLamps, lit.lamps);
    near.told(u, eye, 11);
  }
  function draw(now) {
    const dot = (2 * eye.t) / canvas.height, fine = small ? 1.35 : canvas.width > eye.w * 1.5 ? 1.45 : 1, list = tiles.choose({ x: eye.x, y: eye.y, z: eye.z, planes: eye.planes, dot, fine }, now); // prettier-ignore
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    let u = land.use(), moving = false; // prettier-ignore
    names.forEach((n, i) => gl.uniform1i(u[`u${n}`], i));
    gl.uniform1i(u.uBare, 12);
    light(u);
    gl.bindVertexArray(mesh.array);
    for (const t of list) {
      const up = t.up ?? t, own = t.lent ? up : t, k = t.lent ? 0 : min((now - t.born) / 420, 1); // prettier-ignore
      if (k < 1 && !t.lent) moving = true;
      bind(gl, 0, own.paint);
      bind(gl, 1, own.lean);
      bind(gl, 2, own.high);
      bind(gl, 3, up.paint);
      bind(gl, 4, up.lean);
      bind(gl, 5, up.high);
      gl.uniform1f(u.uK, t.up ? k * k * (3 - 2 * k) : 1); // 0: all of it comes from the coarser one
      gl.uniform1f(u.uFar, t.up ? up.span / (512 * fine * dot) : 1e9); // as in choose() of tiles.js
      gl.uniform1f(u.uNear, t.bare ? t.span / (512 * fine * dot) : 0); // from here on a finer tile would lie here, if there were one
      if (t.bare) bind(gl, 12, t.bare);
      gl.uniform4f(u.uAt, t.x0 - eye.x, t.z0 - eye.z, t.span, t.span * 0.012 + 4);
      gl.uniform3f(u.uHS, own.lo, own.by, eye.y);
      gl.uniform4f(u.uPHS, up.lo, up.by, t.x & 1, t.y & 1);
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
    }
    if (near.draw(list, eye, dot, now, light, small ? 7 : 5)) moving = true;
    u = heaven.use();
    light(u);
    gl.uniform1f(u.uPlain, (plain ??= tiles.height(tiles.root.x0 + 1, tiles.root.z0 + 1)));
    gl.uniform1i(u.uSign, 13);
    bind(gl, 13, sign?.t ?? null);
    gl.uniform4f(u.uSigned, ...(sign ? [sign.x, sign.y, sign.w, sign.h].map(v => (v * canvas.width) / eye.w) : [0, 0, 0, 0]));
    gl.uniform1f(u.uNight, lit.night);
    gl.uniformMatrix4fv(u.uBack3, false, eye.back);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const wave = started ? 16000 * eye.room * min((now - started) / 2300, 1) ** 1.5 : 0;
    if (words && started) {
      marks.lines(canvas.width / eye.w, canvas.width, canvas.height, [eye.goal.x, eye.goal.z], wave);
      if (now - started < 2300) moving = true;
    }
    return moving;
  }
  function tick(now) {
    frame = 0;
    if (closed) return;
    const dt = min((now - then) / 1000, 0.05) || 0.016; // prettier-ignore
    then = now;
    if (tiles.root.state !== 2 || !eye.now) {
      if (tiles.take(1)) wake();
      if (tiles.root.state !== 2) return;
      beside();
      eye.middle = [...eye.aside];
      eye.set(home());
    }
    const more = tiles.take(ready ? (small ? 2 : 4) : 12);
    if (long > 0) (map.hour = map.hour + 0), (long = 0); // prettier-ignore
    const moved = eye.update(dt), fading = busy; // prettier-ignore
    let again = moved || more > 0;
    if (sunny || !lit) (lit = book.set(hour)), (due = true); // prettier-ignore
    shade.look(eye.now.x, eye.now.z, eye.now.d);
    // New land changes the shade: not for every tile, but soon.
    if (sunny || shade.maps[2].done === null || (shade.maps[1].done !== tiles.news && now - shadeAt > (ready ? 260 : 60))) {
      if (shade.update(tiles, lit.sunTo, sunny)) due = true;
      shadeAt = now;
      sunny = false;
    } else if (shade.maps[1].done !== tiles.news) again = true;
    if (near.cast(tiles, eye, lit.sunTo, tiles.stood)) due = true;
    if (tiles.news !== seen) (seen = tiles.news), (due = true); // prettier-ignore
    if (moved || due || busy) {
      due = false;
      busy = draw(now);
      if (!ready && tiles.parcel && !tiles.missing && !tiles.came.length) {
        ready = true;
        say('ready');
      }
      if (!first) (first = true), say('seen'), written.then(w => { marks.lay(w); map.about = Object.assign(about, w); laid = true; say('about', about); if (!veiled) map.start(); }); // prettier-ignore
    }
    if (words && marks.names.length && (moved || busy || wording || fading)) wording = marks.words(dt, started && now - started > 700, free, clear);
    if (moved) say('move', eye.now);
    eye.moved = false;
    tiles.still = false;
    if (again || busy || wording || eye.flight || tiles.busy) wake();
  }
  let seen = -1, first = false, wording = true, laid = false; // prettier-ignore
  const touch = () => { eye.moved = true; wake(); }; // prettier-ignore
  for (const name of ['pointerdown', 'pointermove', 'pointerup', 'wheel']) canvas.addEventListener(name, wake, { passive: true });
  // A run lights up where the arrow comes to rest, not all those it sweeps over on its way.
  let rests = 0, waits; // prettier-ignore
  eye.hover = (x, y) => {
    const got = x === null ? null : marks.data && marks.find(x, y, off?.reach), run = got?.run ?? null; // prettier-ignore
    canvas.style.cursor = got ? 'pointer' : 'grab';
    if (off && rests && run === waits) return; // a hand in the air never rests: there it is enough that it stays on one run
    clearTimeout(rests);
    rests = 0;
    waits = run;
    if (run === marks.over) return;
    rests = setTimeout(() => {
      rests = 0;
      marks.over = run;
      wording = due = true;
      say('over', got);
      wake();
    }, 90);
  };
  eye.tapped = (x, y) => {
    const got = marks.data && marks.find(x, y, small ? 22 : 14), at = eye.pick(x, y); // prettier-ignore
    say('pick', got?.run ?? null, got ?? at);
  };
  const map = {
    about,
    eye,
    sheet,
    get ready() { return ready; }, // prettier-ignore
    get tiles() { return tiles; }, // prettier-ignore
    get hour() { return hour; }, // prettier-ignore
    set hour(v) { hour = ((v % 24) + 24) % 24; sunny = true; wake(); }, // prettier-ignore
    get light() { return lit; }, // prettier-ignore
    fly(to, seconds) { const p = eye.fly(to, seconds); touch(); return p; }, // prettier-ignore
    set(to) { eye.set(to); touch(); }, // prettier-ignore
    home() { return map.fly(home()); }, // prettier-ignore
    whole, // the view of the whole resort, whatever it was opened with
    turn(a, p = 0) { eye.turn(a, p); touch(); }, // prettier-ignore
    zoom(k) { eye.zoom(k); touch(); }, // prettier-ignore
    /** What is written on the mountain comes up now. */
    start() {
      veiled = false;
      if (!laid || started) return;
      started = performance.now();
      due = true;
      wake();
    },
    /** And goes away again. */
    hush() {
      veiled = true;
      started = 0;
      marks.lit = marks.over = null;
      for (const n of marks.names) n.a = 0;
      sheet.getContext('2d').clearRect(0, 0, sheet.width, sheet.height);
      due = true;
      wake();
    },
    /** Something written on the sky, behind every mountain: { picture, x, y, w, h } in points of the page, later only what changes; null: nothing. */
    sign(s) {
      if (s?.picture && s.picture !== sign?.picture) {
        const t = sign?.t ?? texture(gl, { smooth: true });
        bind(gl, 13, t);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, s.picture);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        sign = { ...s, t };
      } else if (s) sign && Object.assign(sign, s);
      else if (sign) gl.deleteTexture(sign.t), (sign = null);
      due = true;
      wake();
    },
    /** Another opening of the camera, in degrees; 0: the one that fits the screen. */
    set lens(v) { eye.lens = v; eye.size(eye.w, eye.h); due = true; wake(); }, // prettier-ignore
    /** Only these colours; null: all of them. */
    only(levels) { marks.only = levels; wording = due = true; wake(); }, // prettier-ignore
    /** The run at a place of the picture, or null: for a page whose map lies behind other things and gets no hands. */
    find(x, y) { return (marks.data && marks.find(x, y, small ? 22 : 14)?.run) || null; }, // prettier-ignore
    /** Lights up a run without going there. */
    light(o) { marks.over = o; wording = due = true; wake(); }, // prettier-ignore
    /** Where the visitor stands: { x, z, r }, r metres sure; null: not known. */
    here(at) { marks.here = at; wording = due = true; wake(); }, // prettier-ignore
    /** The words of the page stand somewhere else now. */
    beside() { clear = beside(); wording = true; }, // prettier-ignore
    /** Lights up a run or a lift and goes where all of it can be seen; with null back to where one was. */
    show(o, { go = true } = {}) {
      if (o && !marks.lit) before = { ...eye.goal };
      marks.lit = o;
      marks.over = null;
      wording = due = true;
      const r = (clear = beside()); // prettier-ignore
      if (!o && before && go) map.fly(before), (before = null);
      if (o && go) {
        const p = (o.parts ?? [o.pts]).flat(), x = p.map(v => v[0]), z = p.map(v => v[2]), y = p.map(v => v[1]), w = max(...x) - min(...x), l = max(...z) - min(...z), a = Math.atan2(p[0][0] - p.at(-1)[0], p.at(-1)[2] - p[0][2]); // prettier-ignore
        map.fly({ x: (max(...x) + min(...x)) / 2, z: (max(...z) + min(...z)) / 2, d: max((hypot(w, l, max(...y) - min(...y)) * 0.62) / (eye.t * min(((eye.w - r.left - r.right) / eye.h) * 1.1, ((eye.h - r.top - r.bottom) / eye.h) * 1.25)), 700), a: Number.isFinite(a) ? a : undefined });
      }
      wake();
    },
    on(name, f) { (heard[name] ??= []).push(f); if ((name === 'ready' && ready) || (name === 'seen' && first)) f(); return map; }, // prettier-ignore
    close() {
      closed = true;
      if (!off) cancelAnimationFrame(frame);
      watch.disconnect();
      tiles.close();
      sheet.remove();
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
    wake,
  };
  set = true;
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); if (!closed) say('lost', taken()); }); // prettier-ignore
  wake();
  return map;
}
/** One tile: squares and a skirt hanging from its rim, that closes the gap to a coarser neighbour. */
function tile(gl, n) {
  const v = [], idx = [], m = n + 1; // prettier-ignore
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) v.push(i / n, j / n, 0);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * m + i, b = a + 1, c = a + m, d = c + 1; idx.push(...((i + j) % 2 ? [a, c, b, b, c, d] : [a, c, d, a, d, b])); } // prettier-ignore
  for (const at of [i => [i, 0], i => [i, n], i => [0, i], i => [n, i]])
    for (let i = 0, was = -1; i < m; i++) {
      const [x, z] = at(i), k = v.length / 3, a = z * m + x; // prettier-ignore
      v.push(x / n, z / n, 1);
      if (i) idx.push(was, k - 1, a, a, k - 1, k);
      was = a;
    }
  const array = gl.createVertexArray();
  gl.bindVertexArray(array);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { array, count: idx.length };
}
