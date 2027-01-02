// Letters on two small surfaces, laid over the finished picture of each eye (`words` in eyes.js): as sharp as the glass, however coarse the mountain is drawn.
// Repaint only when the words or the choice change.
import { CanvasTexture, Mesh, MeshBasicNodeMaterial, PlaneGeometry, Quaternion, Vector2, Vector3 } from 'three/webgpu';
import { min, mix, smoothstep, texture, uv, vec2, vec3, vec4 } from 'three/tsl';
import { uniform } from '../shared.js';
import { LEVEL } from '../ui/level.js';

export const ink = '#0b2037', paper = '#fffdf6', amber = '#ffd584', quiet = '#b8d2e0';
const GEAR = { board: 'Board', skis: 'Skis', suit: 'Wingsuit' }, slate = '#243d54', Y = new Vector3(0, 1, 0);
export const squares = [
  ['go', 28, 28, 744, 134],
  ['next', 28, 178, 744, 148],
  ['board', 28, 344, 216, 119], ['skis', 260, 344, 216, 119], ['suit', 492, 344, 280, 119],
  ['earlier', 28, 495, 166, 124], ['later', 606, 495, 166, 124],
  ['leave', 28, 652, 744, 120],
];
/** dots: the places the two hands point at, and a third, white one for where he would stand. wide: metres, so that a dot is the same size on every sheet. */
export function panel(game, height, dots, width = 800, wide = 1.06) {
  const sheet = Object.assign(document.createElement('canvas'), { width, height }), map = new CanvasTexture(sheet),
    m = new MeshBasicNodeMaterial({ map, transparent: true, fog: false, depthWrite: false, depthTest: false, forceSinglePass: true }),
    mesh = new Mesh(new PlaneGeometry(1, height / width), m);
  // Its colours go to the glass as they are, the same by day and by night. Both pointers are drawn in the same
  // pass as the letters, without painting and sending a fresh sheet whenever a hand moves.
  const sheetColor = texture(map);
  let rgb = sheetColor.rgb;
  if (dots) {
    const off = d => uv().sub(d).mul(vec2(wide / 1.06, (wide / 1.06) * (height / width))).length();
    if (dots[2]) {
      const r = off(dots[2]);
      rgb = mix(mix(vec3(0.18, 0.49, 1), vec3(1), smoothstep(0.0095, 0.0115, r)), rgb, smoothstep(0.0165, 0.0185, r));
    }
    const r = min(off(dots[0]), off(dots[1]));
    const ring = mix(vec3(0.99, 0.35, 0.07), vec3(0.06), smoothstep(0.011, 0.013, r));
    rgb = mix(ring, rgb, smoothstep(0.016, 0.018, r));
  }
  m.colorNode = vec4(rgb, sheetColor.a);
  mesh.renderOrder = 10000;
  mesh.visible = false;
  game.vr.over.add(mesh);
  return mesh;
}
export function text(c, line, size, x, y, color, max = 700, align = 'center') {
  c.font = '700 ' + size + 'px "Avenir Next", Avenir, system-ui, sans-serif';
  c.fillStyle = color;
  c.textAlign = align;
  c.textBaseline = 'middle';
  c.fillText(line, x, y + 2, max);
}
export function box(c, color, x, y, w, h, r = 18) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fillStyle = color;
  c.fill();
}
/** Puts a sheet where the board says, in the room that travels with him. */
export function hang(mesh, { seat }, at, turn, wide) {
  mesh.visible = true;
  mesh.scale.setScalar(wide);
  mesh.quaternion.setFromAxisAngle(Y, seat.yaw);
  mesh.position.copy(at).applyQuaternion(mesh.quaternion).add(seat.at);
  mesh.quaternion.multiply(turn);
}
const origin = new Vector3(), ray = new Vector3(), back = new Quaternion();
/** Where a hand points at a sheet, in its widths from the middle; z: how many metres away. Beside it z is under 0, and the answer is no. */
export function meet(hand, at, turn, wide, tall, point) {
  point.z = -1;
  if (!hand?.seen || !hand.aim) return false;
  back.copy(turn).conjugate();
  origin.subVectors(hand.aim.at, at).applyQuaternion(back);
  ray.set(0, 0, -1).applyQuaternion(hand.aim.turn).applyQuaternion(back);
  if (ray.z > -0.001 || origin.z <= 0) return false;
  const far = -origin.z / ray.z;
  point.copy(origin).addScaledVector(ray, far).divideScalar(wide);
  const on = Math.abs(point.x) <= 0.5 && Math.abs(point.y) <= tall / wide / 2;
  point.z = on ? far : -1;
  return on;
}
const digits = n => String(n).padStart(2, '0');
export class Sign {
  constructor(game) {
    this.points = [0, 1].map(() => uniform(new Vector2(-1, -1)));
    this.menuMesh = panel(game, 800, this.points);
    this.tip = panel(game, 112);
    this.tip.scale.setScalar(1.5);
  }
  menu({ game, turn, at, wide, hover, run, looks }) {
    const { play, day, vr } = game, mesh = this.menuMesh, { map } = mesh.material,
      c = map.image.getContext('2d'), minutes = Math.round(day.hour * 60) % 1440, choice = play.gear,
      change = play.changes && (play.walking || play.rider.grounded);
    this.tip.visible = false;
    hang(mesh, vr, at, turn, wide);
    c.clearRect(0, 0, 800, 800);
    box(c, ink, 0, 0, 800, 800, 32);
    for (const [id, x, y, w, h] of squares) {
      const gear = GEAR[id], off = (gear && id !== 'suit' && !change) || (id === 'next' && !run), // the wingsuit takes him to an edge, whatever he does just now
        focus = hover === id && !off, bright = id === 'go' || id === choice,
        bg = focus ? amber : bright ? paper : id === 'leave' ? ink : slate,
        fg = bright || focus ? ink : off ? quiet : paper, u = x + w / 2, v = y + h / 2;
      box(c, bg, x, y, w, h);
      if (id === 'go') text(c, 'Go on', 66, u, v, fg);
      if (id === 'next') {
        text(c, 'Next run', 36, 116, v - 32, focus ? ink : quiet, 530, 'left');
        text(c, run?.name || run?.ref || 'From the top', 51, 116, v + 22, fg, 562, 'left');
        box(c, paper, 54, v - 19, 40, 40, 20);
        box(c, LEVEL[run?.level] ?? slate, 59, v - 14, 30, 30, 15);
        text(c, '›', 82, 722, v - 7, fg);
      }
      if (gear) text(c, id === 'suit' && looks ? 'One moment' : gear, 48, u, v, fg, w - 24);
      if (id === 'earlier' || id === 'later') text(c, id === 'earlier' ? '−' : '+', 82, u, v - 5, fg);
      if (id === 'leave') text(c, 'Leave VR', 49, u, v, fg);
    }
    text(c, digits(Math.floor(minutes / 60)) + ':' + digits(minutes % 60), 65, 400, 557, paper);
    if (!change) text(c, 'Stop to change', 30, 400, 481, quiet);
    box(c, slate, 65, 638, 670, 3);
    map.needsUpdate = true;
  }
  dots(a, b) {
    for (let i = 0; i < 2; i++) {
      const d = this.points[i].value, p = i ? b : a;
      if (p.z > 0) d.set(p.x + 0.5, p.y + 0.5);
      else d.set(-1, -1);
    }
  }
  hint(line, seat, opacity) {
    const mesh = this.tip, { map } = mesh.material;
    if (line !== this.line) {
      const c = map.image.getContext('2d');
      c.clearRect(0, 0, 800, 112);
      box(c, ink, 0, 0, 800, 112, 22);
      text(c, line, 58, 400, 56, paper, 734);
      this.line = line;
      map.needsUpdate = true;
    }
    mesh.visible = opacity > 0;
    mesh.material.opacity = opacity;
    mesh.quaternion.setFromAxisAngle(Y, -seat.way);
    mesh.position.set(0, -0.87, -2.65).applyQuaternion(mesh.quaternion).add(seat.feet);
  }
  hide() {
    this.tip.visible = this.menuMesh.visible = false;
    for (const p of this.points) p.value.set(-1, -1);
  }
  end() {
    for (const m of [this.menuMesh, this.tip]) {
      m.removeFromParent();
      m.geometry.dispose();
      m.material.map?.dispose();
      m.material.dispose();
    }
  }
}
