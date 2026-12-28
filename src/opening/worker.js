// The loading screen's picture, drawn beside the game's own work (docs/HOW.md, "The loading screen"): dawn over the real slope below the Tête de la Toura. The further the
// start is, the later the hour: the sun comes out behind the peak, and its light runs down the snow, over every point when it really reaches it (when.png, tools/opening/).
const HOURS = [[0, 8.4], [0.16, 9], [0.42, 9.42], [0.62, 9.62], [1, 10]], // how far the start is, and what hour it is then
  // where the sun stands in the picture, hour by hour: across and up, -1 to 1
  SUN = [[8.4, -0.46, -0.0589], [9, -0.3345, 0.0882], [9.2, -0.294, 0.1316], [9.4, -0.2538, 0.1725], [9.6, -0.2138, 0.2113], [9.8, -0.1739, 0.2481], [10, -0.134, 0.2831]],
  // the way up: what stands beside the line, from the village to the top
  STOPS = [[0, 1650, 'Les 2 Alpes'], [0.36, 2600, 'Toura'], [0.7, 3200, 'Glacier du Mont de Lans'], [1, 3568, 'Dôme de la Lauze']];
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)),
  along = (list, x, k = 1) => {
    let i = 1;
    while (i < list.length - 1 && x > list[i][0]) i++;
    const [a, b] = [list[i - 1], list[i]];
    return a[k] + (b[k] - a[k]) * clamp((x - a[0]) / (b[0] - a[0]));
  };

const VERT = `#version 300 es
uniform sampler2D when; uniform vec2 sun, room, eye; uniform float tall; out vec2 uv; flat out float out1;
void main() {
  vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); uv = (p - 0.5) * room + vec2(0.5, 0.5); out1 = 0.0;
  for (int i = 0; i < 25; i++) { vec2 o = (vec2(i % 5, i / 5) - 2.0) * 0.0021; out1 += step(0.5, textureLod(when, sun + o * vec2(9.0 / 16.0, 1.0), 0.0).b) / 25.0; } // how much of it stands free of the ridge
}`;
const FRAG = `#version 300 es
precision highp float;
uniform sampler2D dawn, shade, lit, when; uniform vec2 sun, room, eye, px; uniform float hour, time, soft; in vec2 uv; flat in float out1; out vec4 color;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float layers(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; } return s; }
// Flakes in the air: a net of squares, one flake in some of them, that drifts past. big: width of a flake, in squares.
float flakes(vec2 p, float n, float big, float many, vec2 way) {
  p = p * n - way * time; vec2 i = floor(p), f = fract(p) - 0.5; float r = hash(i); if (r > many) return 0.0; vec2 at = (vec2(hash(i + 7.1), hash(i + 3.7)) - 0.5) * 0.6 + 0.12 * vec2(sin(time * (0.6 + r * 9.0) + r * 90.0), cos(time * 0.7 + r * 50.0));
  float d = length(f - at) / (big * (0.6 + 0.8 * hash(i + 1.3))); return smoothstep(1.0, 0.25, d) * (0.35 + 0.65 * hash(i + 5.5));
}
void main() {
  // Near snow moves more than far snow when the eye drifts.
  vec2 q = uv; for (int i = 0; i < 4; i++) { float d = texture(when, q).g; q = uv + (eye + (uv - vec2(0.42, 0.62)) * soft) * d; }
  vec3 told = texture(when, q).rgb; float sky = smoothstep(0.35, 0.65, told.b), near = told.g * told.g;
  // The ground: shade that turns from night to day everywhere at once, and sunlight, point by point, only where it ever gets to. The first light is the warmest.
  float day = smoothstep(8.9, 9.9, hour), first = smoothstep(9.05, 9.7, hour);
  vec3 a = texture(dawn, q).rgb * mix(vec3(0.70, 0.88, 1.08), vec3(0.86, 0.95, 1.14), sky), b = texture(shade, q).rgb, c = texture(lit, q).rgb, dim = b * vec3(0.553, 0.707, 0.834); // as dark as shade is in the last picture
  b *= mix(vec3(0.78, 0.95, 1.08), vec3(0.93, 0.985, 1.05), sky);
  float open1 = smoothstep(0.02, 0.16, dot(c - dim, vec3(0.6, 0.4, 0.0))) * (1.0 - sky), there = smoothstep(told.r - mix(0.06, 0.32, sky), told.r + mix(0.10, 0.36, sky), hour - 9.0);
  vec3 o = mix(a, b, smoothstep(8.4, 9.05, hour)), light = c * mix(vec3(0.98, 0.80, 0.62), vec3(1.0), first);
  o = mix(o, mix(dim, c, day), day * (1.0 - sky)); o = mix(o, mix(light, c, sky), there * max(open1, sky)); float sunny = there * open1;
  // The wind carries snow along the slope, in long low veils.
  if (sky < 0.5) {
    float far = 6.0 / max(near, 0.0012); vec2 g = vec2((q.x - 0.5) * 2.22, 1.0) * min(far, 260.0) * vec2(0.8, 1.0); float v = layers(vec2(g.x * 0.045 - time * 0.42, g.y * 0.16 + g.x * 0.03 + time * 0.03)); float w = layers(vec2(g.x * 0.012 - time * 0.07, g.y * 0.02 + 4.0));
    float veil = smoothstep(0.50, 0.78, v) * smoothstep(0.42, 0.62, w) * smoothstep(300.0, 120.0, far); o = mix(o, mix(vec3(0.70, 0.79, 0.93), vec3(1.0, 0.965, 0.90), sunny) * mix(0.75, 1.0, smoothstep(8.4, 9.2, hour)), veil * 0.30);
  }
  // Crystals that catch the sun.
  vec2 cell = floor(q / px / 1.5); float r = hash(cell), beat = pow(max(0.0, sin(time * (0.7 + 2.0 * hash(cell + 9.0)) + r * 60.0 + (eye.x + eye.y) * 900.0)), 18.0); o += sunny * step(0.986, r) * beat * vec3(1.0, 0.96, 0.88) * 0.9;
  // The sun: first a glow behind the ridge, then itself.
  vec2 to = (uv - sun) * vec2(16.0 / 9.0, 1.0); float d = length(to), rises = smoothstep(8.6, 9.6, hour), round1 = atan(to.y, to.x);
  float glow = exp(-d * 5.5) * 0.42 * rises * mix(0.25, 1.0, sky) + out1 * (exp(-d * 16.0) * 0.75 + exp(-d * 3.2) * 0.16);
  float rays = pow(max(0.0, sin(round1 * 5.0 + 0.7)), 60.0) + 0.6 * pow(max(0.0, sin(round1 * 7.0 + 2.1)), 90.0); glow += out1 * rays * exp(-d * 9.0) * 0.55;
  vec3 warm = mix(vec3(1.0, 0.72, 0.42), vec3(1.0, 0.93, 0.80), smoothstep(9.0, 9.9, hour)); o = 1.0 - (1.0 - o) * (1.0 - clamp(warm * glow, 0.0, 1.0)); o = mix(o, vec3(1.0, 0.995, 0.97), out1 * sky * smoothstep(0.0105, 0.0068, d));
  // The air before it.
  vec2 s = uv * vec2(16.0 / 9.0, 1.0); vec2 wind = vec2(-0.55, 0.32); float fl = flakes(s + 0.3, 26.0, 0.045, 0.35, wind * 1.5) * 0.75 + flakes(s - eye * 1.2, 13.0, 0.05, 0.34, wind * 1.7) * 0.8 + flakes(s - eye * 2.5 + 0.7, 5.5, 0.062, 0.30, wind * 1.8) * 0.42;
  o = mix(o, mix(vec3(0.80, 0.86, 0.95), vec3(1.0, 0.97, 0.91), rises), clamp(fl, 0.0, 1.0) * (0.45 + 0.4 * rises * exp(-d * 2.0)));
  float dark = 0.62 * smoothstep(0.52, 0.0, uv.y) * (1.0 - 0.25 * uv.x); o = mix(o, vec3(0.04, 0.10, 0.19), dark * dark + 0.12 * dark); // night at the lower edge, so that white words can be read on snow
  color = vec4(o + (hash(gl_FragCoord.xy + fract(time)) - 0.5) / 255.0, 1.0);
}`;

let gl, line, size = { w: 1, h: 1, scale: 1 }, at = {}, ready = false, stop = false,
  from = 0, to = 0.03, long = 400, since = 0, shown = 0, speed = 0, began = 0, over = 0, mouse = [0, 0], eye = [0, 0], last = 0, waits = null;

async function begin({ canvas, words, base }) {
  line = words.getContext('2d');
  gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
  if (!gl) return;
  const pictures = await Promise.all(['dawn.webp', 'shade.webp', 'sun.webp', 'when.png'].map(async f => createImageBitmap(await (await fetch(base + f)).blob(), { colorSpaceConversion: 'none', imageOrientation: 'flipY' }))),
    program = gl.createProgram();
  for (const [kind, code] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
    const s = gl.createShader(kind);
    gl.shaderSource(s, code);
    gl.compileShader(s);
    gl.attachShader(program, s);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program) || gl.getAttachedShaders(program).map(s => gl.getShaderInfoLog(s)).join('\n'));
  gl.useProgram(program);
  for (const n of ['dawn', 'shade', 'lit', 'when', 'sun', 'room', 'eye', 'px', 'hour', 'time', 'soft']) at[n] = gl.getUniformLocation(program, n);
  pictures.forEach((p, i) => {
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, p);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    p.close();
    gl.uniform1i(at[['dawn', 'shade', 'lit', 'when'][i]], i);
  });
  gl.uniform2f(at.px, 1 / 2560, 1 / 1440);
  ready = true;
}

function draw(now) {
  if (stop) return;
  requestAnimationFrame(draw);
  if (now - last < 15) return; // sixty a second are enough, the chip has other work
  const dt = Math.min((now - (last || now)) / 1000, 0.1);
  last = now;
  // Each part of the start is expected to take as long as last time. It slows down before its end and never jumps.
  const part = clamp((now - since) / long), goal = from + (to - from) * (part < 1 ? part * (1.55 - 0.55 * part) * 0.94 : 0.94 + 0.06 * (1 - Math.exp(-(now - since - long) / long))),
    pull = over ? 60 : 14;
  speed += ((Math.max(goal, shown) - shown) * pull - speed * 2 * Math.sqrt(pull)) * dt;
  shown = clamp(shown + Math.max(speed, 0) * dt);
  if (ready && size.w > 1) {
    began ||= now;
    const t = (now - began) / 1000, hour = along(HOURS, shown), wide = size.w / size.h / (16 / 9), room = wide > 1 ? [1, 1 / wide] : [wide, 1],
      drift = [0.045 * Math.sin(t * 0.11) + mouse[0] * 0.02, 0.012 * Math.sin(t * 0.17) + mouse[1] * 0.012], k = 1 - Math.exp(-dt * 2.2);
    eye = eye.map((v, i) => v + (drift[i] - v) * k);
    if (gl.canvas.width !== size.w || gl.canvas.height !== size.h) (gl.canvas.width = size.w), (gl.canvas.height = size.h);
    gl.viewport(0, 0, size.w, size.h);
    gl.uniform2f(at.room, room[0] * 0.97, room[1] * 0.97);
    gl.uniform2f(at.sun, along(SUN, hour, 1) / 2 + 0.5, along(SUN, hour, 2) / 2 + 0.5);
    gl.uniform2f(at.eye, ...eye);
    gl.uniform1f(at.hour, hour);
    gl.uniform1f(at.time, t + 40);
    gl.uniform1f(at.soft, -0.10 * (1 - Math.exp(-t * 0.09))); // he glides forward, slowly
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (waits !== 'seen') (waits = 'seen'), postMessage('seen');
  }
  write();
}

/** The way up: a line, how far he is, and what lies there. */
function write() {
  const { canvas } = line, { wide, high, scale } = size;
  if (!wide) return;
  if (canvas.width !== Math.round(wide * scale)) (canvas.width = Math.round(wide * scale)), (canvas.height = Math.round(high * scale));
  line.setTransform(scale, 0, 0, scale, 0, 0);
  line.clearRect(0, 0, wide, high);
  const y = high - 36, x = shown * (wide - 14) + 7, big = clamp(wide / 90, 13, 18), font = '"Avenir Next",Avenir,system-ui,sans-serif';
  line.lineCap = 'round';
  line.lineWidth = 2;
  line.strokeStyle = 'rgba(255,255,255,.26)';
  line.beginPath(), line.moveTo(7, y), line.lineTo(wide - 7, y), line.stroke();
  line.strokeStyle = '#fff';
  line.beginPath(), line.moveTo(7, y), line.lineTo(x, y), line.stroke();
  const g = line.createRadialGradient(x, y, 0, x, y, 9);
  g.addColorStop(0, 'rgba(255,214,150,.95)'), g.addColorStop(0.3, 'rgba(255,190,110,.55)'), g.addColorStop(1, 'rgba(255,179,92,0)');
  line.fillStyle = g;
  line.fillRect(x - 9, y - 9, 18, 18);
  line.fillStyle = '#fff';
  line.beginPath(), line.arc(x, y, 3.2, 0, 7), line.fill();
  STOPS.forEach(([p, , name], i) => {
    const on = clamp((shown - p + 0.02) * 30), sx = 7 + p * (wide - 14);
    if (i && i < STOPS.length - 1) (line.fillStyle = `rgba(255,255,255,${0.45 + 0.55 * on})`), line.beginPath(), line.arc(sx, y, 2.4, 0, 7), line.fill();
    line.fillStyle = `rgba(255,255,255,${0.42 + 0.5 * on})`;
    line.font = `500 ${big * 0.86}px ${font}`;
    line.textAlign = i === STOPS.length - 1 ? 'right' : i ? 'center' : 'left';
    if (wide > 620 || i === 0 || i === STOPS.length - 1) line.fillText(name, i === STOPS.length - 1 ? wide - 5 : i ? sx : 5, y + 14 + big);
  });
  // His height, above the point that climbs.
  const metres = `${Math.round(along(STOPS, shown)).toLocaleString('en')} m`;
  line.font = `600 ${big}px ${font}`;
  line.textAlign = 'center';
  line.fillStyle = '#fff';
  const half = line.measureText('0,000 m').width / 2;
  line.fillText(metres, clamp(x, half + 5, wide - half - 5), y - 15);
}

onmessage = ({ data: m }) => {
  if (m.canvas) begin(m).catch(e => console.warn('No opening picture:', e)), requestAnimationFrame(draw);
  if (m.size) size = m.size;
  if (m.mouse) mouse = m.mouse;
  if (m.part) (from = Math.max(from, m.part[0])), (to = m.part[1]), (long = Math.max(m.part[2], 60)), (since = performance.now());
  if (m.share !== undefined) from = Math.max(from, m.share); // bytes that really came
  if (m.over) (over = 1), (from = to = 1);
  if (m.stop) {
    stop = true;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    close();
  }
};
