import { air, MAPS, DRAWN, STEPS } from './airborne.js';
// Falling snow: the port of snow/flakes.mjs of wobble-fx (MIT, see LICENSE). The flakes fill three boxes round the eye, each wider and sparser than the last; one that leaves a side of its box comes back in on the other.
export const BOXES = [2.6, 7, 20], ROWS = 11;
const AIR = air(ROWS, 'more'); // more[0..2]: corner of each box, wrapped; [3..5]: how far wind and fall have carried a flake of speed 1; [6]: how many; [7..10]: two rooms where none falls
export const falling = `${AIR}${MAPS}
@group(0) @binding(7) var<storage, read_write> out1: array<Piece>;
fn indoors(p: vec3<f32>, at: vec4<f32>, size: vec4<f32>) -> bool { let q = p - at.xyz; let o = abs(vec3<f32>(q.x * at.w + q.z * size.w, q.y, q.z * at.w - q.x * size.w)); return all(o < size.xyz); }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let n = id.x; if (f32(n) >= A.more[6].x) { return; } out1[n].color = vec4<f32>(0.0); let clock = A.eye.w; let gust = A.sun.w; let shutter = A.back.w;
  var seed = wbScramble(n + 77u); let pick = wbRandom(&seed); let kind = select(select(2, 1, pick < 0.30), 0, pick < 0.055); let wide = array<f32, 3>(2.6, 7.0, 20.0)[kind]; // few near the lens, many far away: together they give the air its depth
  let box = vec3<f32>(wide, wide * 0.8, wide); var home = vec3<f32>(0.0); home.x = wbRandom(&seed); home.y = wbRandom(&seed); home.z = wbRandom(&seed); home *= box;
  let luck = wbRandom(&seed); let r = wbRandom(&seed); let size = 0.0014 + 0.0048 * r * r * r; if (wbRandom(&seed) > A.sunC.w) { return; }
  let fall = round((0.55 + 0.8 * luck * luck + size * 60.0) * ${STEPS}.0) / ${STEPS}.0; let sail = round((1.25 - 0.5 * luck) * ${STEPS}.0) / ${STEPS}.0; // bigger ones fall faster, lighter ones go further with the wind
  var speed = vec3<f32>(0.0, -fall, 0.0) + WINDWAY * gust * sail; var stray = vec3<f32>(0.0); stray.x = wbRandom(&seed); stray.y = wbRandom(&seed); stray.z = wbRandom(&seed); speed += (stray - 0.5) * (0.7 + 0.22 * gust);
  let gone = A.more[3 + kind].xyz; var moved = vec3<f32>(gone.x * sail, -gone.y * fall, gone.z * sail);
  let beat = 1.3 + 2.4 * wbRandom(&seed); let start = 6.283 * wbRandom(&seed); let reach = 0.018 + 0.05 * wbRandom(&seed); moved += reach * vec3<f32>(sin(clock * beat + start), 0.3 * sin(clock * beat * 2.0 + start), cos(clock * beat * 0.83 + start * 2.0));
  let q = (home + moved - A.more[kind].xyz) / box; var p = (q - floor(q)) * box - box * vec3<f32>(0.5, 0.42, 0.5); p += swirl(p) * 0.16;
  let far = length(p); if (far < 0.55 || (kind > 0 && far < wide * 0.12)) { return; } // right in front of the lens a flake would only be a big white blob
  var above = 1.0; if (known(p.xz) > 0.0) { above = p.y - snowHeight(p.xz, 0.05); } if (above < 0.0 || indoors(p, A.more[7], A.more[8]) || indoors(p, A.more[9], A.more[10])) { return; }
  let b = project(p); let a = project(p - (speed - A.went.xyz) * shutter * 0.53); if (a.z < 0.1 || hidden(b, 0.02)) { return; }
  let screen = A.view.xy; let real = 2.0 * size * A.lens.z / far; let least = 1.75 * screen.y / 1350.0; let disc = max(real, least) + min(discOf(far) * 1.1, 0.016 * screen.y);
  let pa = a.xy / a.z * screen * 0.5; let pb = b.xy / b.z * screen * 0.5; let longer = length(pb - pa) / disc;
  let turned = abs(sin(clock * (1.5 + 4.0 * luck) + start)); let flash = pow(turned, 30.0) * step(0.6, wbRandom(&seed)) * 5.0; // a flake is flat: as it turns it flashes, then almost vanishes
  let cover = min(1.0, real * real / (disc * disc)); let fade = smoothstep(0.55, 1.1, far) * (1.0 - smoothstep(wide * 0.40, wide * 0.52, far)) * smoothstep(0.0, 0.1, above);
  let light = lightInAir(p, 0.72, 0.35) * (0.8 + flash); let spread = 1.0 / (1.0 + 0.42 * longer); // a long smear is fainter, its light is spread out. Out of focus a flake glows far more than it covers
  out1[n] = Piece(vec4<f32>(pa, pb), vec4<f32>(disc * 0.5, longer, disc, luck * 40.0), vec4<f32>(light * 1.55 * min(0.92, cover * 2.2), cover) * spread * (0.45 + 0.55 * turned) * fade); }`;
export const drawn = `${AIR}${DRAWN}
@fragment fn frag(v: V) -> @location(0) vec4<f32> {
  let longer = v.how.y; let disc = v.how.z; let offset = v.how.w; let at = vec2<f32>(v.at.x * (1.0 + longer), v.at.y); let near = vec2<f32>(sign(at.x) * max(0.0, abs(at.x) - longer), at.y); let r = length(near); let angle = atan2(near.y, near.x + 1e-6);
  let ragged = 1.0 - 0.16 * sin(angle * 6.0 + offset) - 0.11 * sin(angle * 11.0 + offset * 3.0); let edge = mix(ragged, 1.0, smoothstep(5.0, 14.0, disc)); let soft = clamp(3.0 / disc, 0.34, 0.8); // near and sharp a ragged clump of crystals, out of focus an even disc
  var body = (1.0 - smoothstep(edge - soft, edge, r)) * select(1.0, 0.8 + 0.25 * smoothstep(0.5, 1.0, r), disc > 10.0);
  let chord = sqrt(max(0.0, 1.0 - at.y * at.y)); let passed = min(at.x + chord, longer) - max(at.x - chord, -longer); body *= mix(1.0, clamp(passed / (2.0 * max(longer, 0.01)), 0.0, 1.0), smoothstep(0.05, 0.3, longer)); // how much of the time it spent over this spot
  let along = at.x / (1.0 + longer); body *= mix(1.0, 1.0 - along * along, smoothstep(0.2, 1.2, longer)); if (body <= 0.0) { discard; } return v.color * body; }`;
