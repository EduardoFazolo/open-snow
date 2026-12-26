// The page sky.html: real clouds over the real mountains, and a camera that flies among them. Only a test; the game does not load this.
import { mix, vec3 } from 'three/tsl';
import { Clouds, skies } from './clouds.js';
const css = `
#fly{position:fixed;inset:0;pointer-events:none;color:#fff;font:500 13px/1.5 "Avenir Next",Avenir,system-ui,sans-serif;text-shadow:0 1px 10px rgba(8,20,38,.6);user-select:none}
#fly .box{position:absolute;left:28px;bottom:26px;display:grid;gap:9px;pointer-events:auto}#fly button{font:inherit;color:inherit;text-shadow:inherit;background:none;border:0;padding:2px 0;margin-right:18px;opacity:.7;cursor:pointer}
#fly button.on{opacity:1;box-shadow:0 2px #fff}#fly label{display:flex;gap:10px;align-items:center}#fly label span{width:7.5em;opacity:.8}#fly input{width:170px;accent-color:#ffb35c}
#fly .keys{position:absolute;right:28px;bottom:26px;text-align:right;opacity:.85}#fly .cost{position:absolute;right:28px;top:24px;text-align:right;font-variant-numeric:tabular-nums}#fly .at{position:absolute;left:28px;top:24px;font-size:22px;font-weight:600;font-variant-numeric:tabular-nums}
#fly .hint{position:absolute;left:50%;top:46%;transform:translate(-50%,-50%);font-size:20px;transition:opacity .6s}`;
/** Before the first picture: the ground and all that stands on it must know the shade of these clouds. */
export function clouds(o) {
  const c = new Clouds(o),
    { terrain, weather, scene } = o,
    cast = terrain.cast;
  terrain.cast = wp => cast(wp).mul(c.sunAt(vec3(wp), terrain.sunDir));
  terrain.cloudShade = () => mix(1, 1, 1);
  const calm = () => { weather.high.value = terrain.cloudToday.value = weather.on.value = 0; terrain.sea.value = 0; terrain.mistToday = 0.25; terrain.airToday = 0.8; }; // the painted clouds and the painted sea of mist go
  const rest = weather.rest.bind(weather);
  weather.rest = () => (rest(), calm());
  calm();
  scene.add(c.sheet());
  return c;
}
export function fly(game, c) {
  const { play, ui, cam, ground, day } = game,
    held = new Set(),
    at = { yaw: 0.4, pitch: -0.08, v: [0, 0, 0], pace: 90 },
    flying = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'KeyC', 'ShiftLeft', 'ShiftRight', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'],
    el = Object.assign(document.createElement('div'), { id: 'fly' });
  document.head.append(Object.assign(document.createElement('style'), { textContent: css }));
  el.innerHTML = `<div class="at"></div><div class="cost"></div><div class="hint">Click to fly</div><div class="box"><div class="skies"></div><label><span>Cloud cover</span><input type="range" min="0" max="1" step=".01" data-k="cover"></label><label><span>Time of day</span><input type="range" min="5" max="22" step=".05" data-k="hour"></label></div>
    <div class="keys">Fly <b>W A S D</b><br>Up, down <b>Space C</b><br>Fast <b>Shift</b><br>Speed <b>Scroll</b><br>Turn the sky <b>Q E</b><br>Clouds on, off <b>T</b><br>Hide this <b>H</b></div>`;
  document.body.append(el);
  const $ = q => el.querySelector(q);
  for (const k in skies) {
    const b = Object.assign(document.createElement('button'), { textContent: skies[k].name, onclick: () => (c.choose(k), show()) });
    b.dataset.sky = k;
    $('.skies').append(b);
  }
  const show = () => {
    for (const b of el.querySelectorAll('[data-sky]')) b.classList.toggle('on', b.dataset.sky === c.name);
    $('[data-k=cover]').value = c.now.cover;
  };
  $('[data-k=cover]').oninput = e => c.choose(c.name, { cover: +e.target.value });
  $('[data-k=hour]').oninput = e => game.setHour(+e.target.value);
  show();
  document.getElementById('ui').style.display = 'none';
  // The game waits, the mountain goes on: the same state as its own view from above.
  ui.show('ride');
  ui.sight.mode = 'fly';
  play.paused = true;
  play.figure.root.visible = false;
  ui.update = ui.show = () => {}; // nobody may take the camera back
  const { canvas = game.renderer.domElement } = {};
  canvas.addEventListener('click', e => { e.stopImmediatePropagation(); canvas.requestPointerLock?.(); }, true);
  document.addEventListener('pointerlockchange', e => { e.stopImmediatePropagation(); $('.hint').style.opacity = document.pointerLockElement ? 0 : 1; }, true);
  addEventListener('mousemove', e => { if (!document.pointerLockElement) return; at.yaw += e.movementX * 0.0019; at.pitch = Math.min(1.5, Math.max(-1.5, at.pitch - e.movementY * 0.0019)); }, true);
  addEventListener('wheel', e => { at.pace = Math.min(1500, Math.max(4, at.pace * Math.exp(-e.deltaY * 0.0015))); }, { capture: true, passive: true });
  const key = e => {
    const down = e.type === 'keydown';
    if (e.metaKey || e.ctrlKey) return;
    if (e.code === 'KeyQ' || e.code === 'KeyE') play.keys[down ? 'add' : 'delete'](e.code);
    if (flying.includes(e.code)) held[down ? 'add' : 'delete'](e.code), e.preventDefault();
    if (down && !e.repeat && e.code === 'KeyT') c.mesh.visible = !c.mesh.visible;
    if (down && !e.repeat && e.code === 'KeyH') el.hidden = !el.hidden;
    e.stopImmediatePropagation();
  };
  addEventListener('keydown', key, true);
  addEventListener('keyup', key, true);
  addEventListener('blur', () => held.clear());
  let last = performance.now(), ms = 16, told = 0;
  const on = (...k) => +k.some(q => held.has(q));
  Object.assign(at, {
    /** Checks put the camera where they want it. */
    place(x, y, z, yaw, pitch) { cam.position.set(x, y, z); Object.assign(at, { yaw, pitch, v: [0, 0, 0] }); },
  });
  ui.aloft = dt => {
    const f = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown'), r = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft'), u = on('Space') - on('KeyC'), k = at.pace * (1 + 3 * on('ShiftLeft', 'ShiftRight')), cp = Math.cos(at.pitch),
      want = [(Math.sin(at.yaw) * cp * f + Math.cos(at.yaw) * r) * k, (Math.sin(at.pitch) * f + u) * k, (-Math.cos(at.yaw) * cp * f + Math.sin(at.yaw) * r) * k], ease = 1 - Math.exp(-2.6 * dt);
    at.v = at.v.map((v, i) => v + (want[i] - v) * ease);
    at.steady?.(); // a check flies by itself
    const p = cam.position;
    p.x += at.v[0] * dt; p.y += at.v[1] * dt; p.z += at.v[2] * dt;
    p.y = Math.min(Math.max(p.y, ground.height(p.x, p.z) + 1.7), 14000);
    const lean = 0; cam.rotation.set(at.pitch, -at.yaw, lean, 'YXZ');
    if (cam.fov !== 71) { cam.fov = 71; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld();
    c.step(dt);
    const t = performance.now(); ms += (t - last - ms) * 0.05; last = t;
    if (t - told > 300 && !el.hidden) {
      told = t;
      const sum = c.ms?.reduce((a, b) => a + b, 0);
      $('.at').textContent = `${Math.round(p.y)} m`;
      $('.cost').innerHTML = `${(1000 / ms).toFixed(0)} pictures a second<br>clouds ${sum == null ? '?' : sum.toFixed(2)} ms<br>speed ${Math.round(Math.hypot(...at.v) * 3.6)} of ${Math.round(at.pace * 3.6)} km/h`;
      $('[data-k=hour]').value = day.hour;
    }
  };
  c.choose('towers');
  show();
  at.place(-2500, 3900, 4200, 2.15, 0.02);
  game.clouds = c;
  game.fly = at;
}
