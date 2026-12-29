// The map as one picture: the whole resort from above (tools/site/pictures.mjs) with its runs laid over it, behind the same door as the living map (site/map/map.js).
// It stands there before that one has come, and stays where that one cannot run. One moves it, comes closer and taps a run as on the other; only the hour stays as it was taken.
const { min, max, hypot, abs, round, exp } = Math,
  COLOUR = { green: '#3f9b57', blue: '#2f74c8', red: '#c8372f', black: '#1d1d1f', free: '#c98a1b' },
  FONT = '"Avenir Next",Avenir,Words,system-ui,sans-serif',
  CLOSE = 2; // closer than this the picture would show its dots
/** room(): how much of the screen lies under words, { left, top, right, bottom }: what is shown is shown beside them. */
export async function open(canvas, id, { about, room = () => ({ left: 0, top: 0, right: 0, bottom: 0 }) }) {
  const kind = innerWidth > innerHeight ? 'map' : 'maptall',
    base = `/maps/${id}/`,
    image = new Image();
  image.src = `${base}${kind}.webp`;
  const told = fetch(`${base}still.json`).then(r => (r.ok ? r.json() : {})).catch(() => ({})), c = canvas.getContext('2d'); // prettier-ignore
  await image.decode();
  const { m, seen } = (await told)[kind] ?? {},
    put = ([x, y, z]) => { const w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [((m[0] * x + m[4] * y + m[8] * z + m[12]) / w) * 0.5 + 0.5, 0.5 - ((m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * 0.5]; }, // prettier-ignore
    lay = (thing, bits) => ({ thing, color: COLOUR[thing.level], pts: thing.pts.map(put), bits }),
    runs = m ? about.runs.map((r, i) => lay(r, seen[i])) : [],
    lifts = m ? about.lifts.map(l => lay(l)) : [],
    names = [...runs].filter(r => r.thing.name).sort((a, b) => b.thing.len - a.thing.len),
    heard = {},
    now = { x: 0.5, y: 0.5, k: 1 }, goal = { ...now }; // the place of the picture in the middle of the screen, and how close; prettier-ignore
  let before = null, chosen = null, lit = null, only = null, asked = 0, open = true, W = 0, H = 0; // prettier-ignore
  const cover = () => max(innerWidth / image.width, innerHeight / image.height),
    ask = () => (asked ||= requestAnimationFrame(draw));
  function keep() {
    goal.k = min(max(goal.k, 1), CLOSE);
    const w = innerWidth / (image.width * cover() * goal.k) / 2, h = innerHeight / (image.height * cover() * goal.k) / 2; // prettier-ignore
    goal.x = min(max(goal.x, w), 1 - w);
    goal.y = min(max(goal.y, h), 1 - h);
  }
  function draw() {
    asked = 0;
    if (!open) return;
    const ratio = min(devicePixelRatio, 3);
    [W, H] = [innerWidth, innerHeight];
    if (canvas.width !== round(W * ratio) || canvas.height !== round(H * ratio)) (canvas.width = round(W * ratio)), (canvas.height = round(H * ratio));
    for (const k of ['x', 'y', 'k']) now[k] += (goal[k] - now[k]) * 0.16;
    const near = abs(goal.k - now.k) < 0.001 && hypot(goal.x - now.x, goal.y - now.y) < 0.0002;
    if (near) Object.assign(now, goal);
    const s = cover() * now.k, w = image.width * s, h = image.height * s, ox = W / 2 - now.x * w, oy = H / 2 - now.y * h; // prettier-ignore
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.drawImage(image, ox, oy, w, h);
    c.lineJoin = c.lineCap = 'round';
    const line = l => {
      const path = new Path2D();
      l.pts.forEach(([x, y], i) => (i && !(l.bits && (l.bits[i] === '0' || l.bits[i - 1] === '0')) ? path.lineTo(ox + x * w, oy + y * h) : path.moveTo(ox + x * w, oy + y * h)));
      return path;
    };
    const strong = chosen ?? lit,
      wide = min(1.7 + now.k * 0.5, 3),
      off = l => (only && !only.includes(l.thing.level) ? 0.14 : 1) * (chosen && chosen !== l.thing ? 0.5 : 1);
    c.strokeStyle = '#fff';
    c.lineWidth = 1;
    for (const l of lifts) (c.globalAlpha = (strong === l.thing ? 1 : 0.5) * (chosen && chosen !== l.thing ? 0.5 : 1)), (c.lineWidth = strong === l.thing ? 3 : 1), c.stroke(line(l));
    for (const l of [...runs].sort((a, b) => (a.thing === strong) - (b.thing === strong))) {
      const path = line(l), on = l.thing === strong; // prettier-ignore
      c.globalAlpha = on ? 1 : off(l);
      for (const [color, width] of [['#fff', wide + (on ? 5 : 1.8)], [l.color, wide + (on ? 2 : 0)]]) (c.strokeStyle = color), (c.lineWidth = l.thing.level === 'free' ? width * 0.6 : width), c.setLineDash(l.thing.level === 'free' ? [7, 5] : []), c.stroke(path); // prettier-ignore
    }
    c.setLineDash([]);
    // names, the longest runs first, only where there is room for them
    const taken = [], free = room(); // prettier-ignore
    c.textAlign = 'center';
    c.fillStyle = '#fff';
    c.shadowColor = 'rgba(8,20,38,.8)';
    c.shadowBlur = 8 * ratio;
    for (const l of strong ? [...names].sort((a, b) => (b.thing === strong) - (a.thing === strong)) : names) {
      const on = l.thing === strong, [px, py] = l.pts[l.pts.length >> 1], x = ox + px * w, y = oy + py * h - (on ? 12 : 0); // prettier-ignore
      if (off(l) < 0.5 || (chosen && !on)) continue;
      c.font = `${on ? 700 : 600} ${on ? 15 : 11.5}px ${FONT}`;
      const half = c.measureText(l.thing.name).width / 2 + 10;
      if (!on && (l.bits?.[l.pts.length >> 1] === '0' || x - half < free.left || x + half > W || y < free.top + 14 || y > H - free.bottom - 6)) continue;
      if (taken.some(t => abs(t[0] - x) < t[2] + half && abs(t[1] - y) < 26)) continue;
      taken.push([x, y, half]);
      c.globalAlpha = 1;
      c.fillText(l.thing.name, x, y + 4);
    }
    c.shadowBlur = 0;
    c.globalAlpha = 1;
    canvas.style.opacity = 1;
    if (!near) ask();
  }
  /** What lies under a finger or the pointer. */
  function under(x, y, reach) {
    const s = cover() * now.k, w = image.width * s, h = image.height * s, ox = W / 2 - now.x * w, oy = H / 2 - now.y * h; // prettier-ignore
    let best = reach, thing = null; // prettier-ignore
    for (const l of runs) {
      if (only && !only.includes(l.thing.level)) continue;
      for (let i = 1; i < l.pts.length; i++) {
        const [ax, ay, bx, by] = [ox + l.pts[i - 1][0] * w, oy + l.pts[i - 1][1] * h, ox + l.pts[i][0] * w, oy + l.pts[i][1] * h],
          t = min(max(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / (hypot(bx - ax, by - ay) ** 2 || 1), 0), 1),
          d = hypot(ax + (bx - ax) * t - x, ay + (by - ay) * t - y);
        if (d < best) (best = d), (thing = l.thing);
      }
    }
    return thing;
  }
  const by = new AbortController(), on = (what, f, more) => canvas.addEventListener(what, f, { signal: by.signal, ...more }), fingers = new Map(); // prettier-ignore
  let moved = 0;
  const move = (dx, dy) => { const s = cover() * goal.k; (goal.x -= dx / (image.width * s)), (goal.y -= dy / (image.height * s)), keep(), ask(); }, // prettier-ignore
    closer = (f, x, y) => {
      const was = goal.k;
      goal.k = min(max(goal.k * f, 1), CLOSE);
      const s = cover() * image.width, t = cover() * image.height, g = 1 / was - 1 / goal.k; // prettier-ignore
      (goal.x += ((x - innerWidth / 2) / s) * g), (goal.y += ((y - innerHeight / 2) / t) * g), keep(), ask();
    };
  on('pointerdown', e => {
    if (!fingers.size) moved = 0;
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    canvas.setPointerCapture(e.pointerId);
  });
  on('pointermove', e => {
    const f = fingers.get(e.pointerId);
    if (!f) {
      if (e.pointerType !== 'mouse') return;
      const t = under(e.clientX, e.clientY, 12);
      canvas.style.cursor = t ? 'pointer' : 'grab';
      return void (t !== lit && ((lit = t), ask()));
    }
    const dx = e.clientX - f[0], dy = e.clientY - f[1]; // prettier-ignore
    if (fingers.size === 2) {
      const o = [...fingers].find(([k]) => k !== e.pointerId)[1];
      closer(hypot(e.clientX - o[0], e.clientY - o[1]) / max(hypot(f[0] - o[0], f[1] - o[1]), 1), (e.clientX + o[0]) / 2, (e.clientY + o[1]) / 2);
    }
    moved += hypot(dx, dy);
    move(dx / fingers.size, dy / fingers.size);
    f[0] = e.clientX;
    f[1] = e.clientY;
  });
  const up = e => {
    if (!fingers.delete(e.pointerId) || fingers.size || e.type === 'pointercancel' || moved > 8) return;
    heard.pick?.(under(e.clientX, e.clientY, e.pointerType === 'mouse' ? 12 : 24));
  };
  on('pointerup', up);
  on('pointercancel', up);
  on('wheel', e => (e.preventDefault(), closer(exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0022)), e.clientX, e.clientY)), { passive: false });
  addEventListener('resize', () => (keep(), ask()), { signal: by.signal });
  draw();
  document.fonts?.ready.then(ask);
  return {
    still: true,
    about,
    on: (what, f) => (heard[what] = f),
    /** Lights a run or a lift and brings it into the free part of the screen. */
    show(thing) {
      if (thing && !chosen) before = { ...goal };
      if (!thing && before) Object.assign(goal, before), (before = null), keep();
      chosen = thing;
      const l = thing && [...runs, ...lifts].find(l => l.thing === thing);
      if (l) {
        const [xs, ys] = [0, 1].map(k => l.pts.map(p => p[k])), f = room(), wide = innerWidth - f.left - f.right, high = innerHeight - f.top - f.bottom, // prettier-ignore
          s = cover(), iw = image.width * s, ih = image.height * s; // prettier-ignore
        goal.k = min(max(min((wide * 0.6) / ((max(...xs) - min(...xs)) * iw + 1), (high * 0.55) / ((max(...ys) - min(...ys)) * ih + 1)), 1.25), CLOSE);
        goal.x = (max(...xs) + min(...xs)) / 2 - (f.left + wide / 2 - innerWidth / 2) / (iw * goal.k);
        goal.y = (max(...ys) + min(...ys)) / 2 - (f.top + high / 2 - innerHeight / 2) / (ih * goal.k);
        keep();
      }
      ask();
    },
    light: thing => thing !== lit && ((lit = thing), ask()),
    only: levels => ((only = levels), ask()),
    fly() {},
    close: () => ((open = false), by.abort()),
  };
}
