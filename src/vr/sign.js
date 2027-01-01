// Letters on two small surfaces in the scene. Repaint only when the words or the choice change.
import { CanvasTexture, Mesh, MeshBasicNodeMaterial, PlaneGeometry, SRGBColorSpace, Vector2, Vector3 } from 'three/webgpu';
import { min, mix, mrt, smoothstep, texture, uv, vec3, vec4 } from 'three/tsl';
import { uniform } from '../shared.js';
import { LEVEL } from '../ui/level.js';

const ink = '#0b2037', paper = '#fffdf6', amber = '#ffd584', quiet = '#b8d2e0', slate = '#243d54', Y = new Vector3(0, 1, 0);
export const squares = [
  ['go', 28, 28, 744, 134],
  ['next', 28, 178, 744, 148],
  ['board', 28, 344, 364, 119], ['skis', 408, 344, 364, 119],
  ['earlier', 28, 495, 166, 124], ['later', 606, 495, 166, 124],
  ['leave', 28, 652, 744, 120],
];
function panel(game, height, dots) {
  const sheet = Object.assign(document.createElement('canvas'), { width: 800, height }), map = new CanvasTexture(sheet),
    m = new MeshBasicNodeMaterial({ map, transparent: true, fog: false, depthWrite: false, depthTest: false, forceSinglePass: true }),
    mesh = new Mesh(new PlaneGeometry(1, height / 800), m);
  map.colorSpace = SRGBColorSpace;
  // Keep the same contrast all the way into the night. Both pointers are drawn in the same
  // pass as the letters, without painting and sending a fresh sheet whenever a hand moves.
  const { exposure, balance } = game.play.tracks.wobble, sheetColor = texture(map);
  let rgb = sheetColor.rgb;
  if (dots) {
    const r = min(uv().sub(dots[0]).length(), uv().sub(dots[1]).length());
    const ring = mix(vec3(0.98, 0.10, 0.008), vec3(0.007), smoothstep(0.011, 0.013, r));
    rgb = mix(ring, rgb, smoothstep(0.016, 0.018, r));
  }
  m.colorNode = vec4(rgb.mul(1.85).div(balance.mul(exposure).max(0.00001)), sheetColor.a);
  m.mrtNode = mrt({ velocity: vec4(0) });
  mesh.renderOrder = 10000;
  mesh.visible = false;
  game.play.figure.root.parent.add(mesh);
  return mesh;
}
function text(c, line, size, x, y, color, max = 700, align = 'center') {
  c.font = '700 ' + size + 'px "Avenir Next", Avenir, system-ui, sans-serif';
  c.fillStyle = color;
  c.textAlign = align;
  c.textBaseline = 'middle';
  c.fillText(line, x, y + 2, max);
}
function box(c, color, x, y, w, h, r = 18) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fillStyle = color;
  c.fill();
}
const digits = n => String(n).padStart(2, '0');
export class Sign {
  constructor(game) {
    this.points = [0, 1].map(() => uniform(new Vector2(-1, -1)));
    this.menuMesh = panel(game, 800, this.points);
    this.tip = panel(game, 112);
    this.tip.scale.setScalar(1.5);
  }
  menu({ game, turn, at, hover, run }) {
    const { play, day, vr } = game, { seat } = vr, mesh = this.menuMesh, { map } = mesh.material,
      c = map.image.getContext('2d'), minutes = Math.round(day.hour * 60) % 1440, choice = play.gear,
      change = play.changes && (play.walking || play.rider.grounded);
    this.tip.visible = false;
    mesh.visible = true;
    mesh.scale.setScalar(1.06);
    mesh.quaternion.setFromAxisAngle(Y, seat.yaw);
    mesh.position.copy(at).applyQuaternion(mesh.quaternion).add(seat.at);
    mesh.quaternion.multiply(turn);
    c.clearRect(0, 0, 800, 800);
    box(c, ink, 0, 0, 800, 800, 32);
    for (const [id, x, y, w, h] of squares) {
      const gear = id === 'board' || id === 'skis', off = (gear && !change) || (id === 'next' && !run),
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
      if (gear) text(c, id === 'skis' ? 'Skis' : 'Board', 52, u, v, fg);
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
