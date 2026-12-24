import { GameAudio } from './sound/engine.js';
import { SCENES, DIALS, BANDS, REAL, fresh } from './sound/scenes.js';
import MIX from './sound/mix.json';
// The mixing desk. It runs the very same engine as the game, fed by test rides, so what you hear here is what you get there.
const $ = id => document.getElementById(id),
  el = (tag, text = '', on) => {
    const e = document.createElement(tag);
    e.textContent = text;
    if (on) e.onclick = on;
    return e;
  };
const audio = (window.audio = new GameAudio());
let scene = 'Powder turns',
  t = 0,
  held = {},
  saved = structuredClone(MIX),
  probe,
  wide,
  loud = [],
  state = fresh();
const flag = (b, on) => b.classList.toggle('on', on);
for (const name in SCENES) {
  const b = el('button', name, () => {
    scene = name;
    t = 0;
    held = {};
    dials();
    [...$('scenes').children].forEach(c => flag(c, c === b));
  });
  $('scenes').append(b);
  flag(b, name === scene);
}
const knobs = {};
for (const [k, [a, b]] of Object.entries(DIALS)) {
  const r = el('div'),
    i = el('input'),
    o = el('output');
  r.className = 'row';
  Object.assign(i, { type: 'range', min: a, max: b, step: (b - a) / 200, ariaLabel: k });
  i.oninput = () => {
    held[k] = +i.value;
    if (k === 'speed') held.wind = +i.value;
  };
  i.ondblclick = () => {
    delete held[k];
    if (k === 'speed') delete held.wind;
  };
  r.append(el('label', k), i, o);
  $('state').append(r);
  knobs[k] = { i, o };
}
$('state').append(
  Object.assign(el('div', 'Moving a slider holds it. Double-click to let the scene drive it again.'), { className: 'cap' }),
);
const dials = () => {};
const faders = [];
const fader = (home, obj, key, low, extra) => {
  const r = el('div'),
    i = el('input'),
    o = el('output'),
    bar = el('div'),
    fill = el('i');
  r.className = 'layer';
  bar.className = 'bar';
  bar.append(fill);
  Object.assign(i, { type: 'range', min: low, max: 12, step: 0.5, value: obj()[key], ariaLabel: key });
  const show = () => {
    i.value = obj()[key];
    o.textContent = `${(+obj()[key]).toFixed(1)}`;
  };
  i.oninput = () => {
    obj()[key] = +i.value;
    show();
    audio.remix();
    $('note').textContent = 'Changed. Not saved yet.';
  };
  r.append(el('label', key.replaceAll('_', ' ')), i, o, bar);
  show();
  if (extra) {
    const m = el('button', 'M', () => {
        audio.hush.has(key) ? audio.hush.delete(key) : audio.hush.add(key);
        flag(m, audio.hush.has(key));
      }),
      s = el('button', 'S', () => {
        audio.solo = audio.solo === key ? null : key;
        for (const f of faders) if (f.s) flag(f.s, audio.solo === f.key);
      });
    m.title = 'Mute';
    s.title = 'Solo';
    r.append(m, s);
    faders.push({ key, r, fill, show, s });
  } else {
    r.append(el('span'), el('span'));
    faders.push({ key, r, fill, show });
  }
  home.append(r);
};
$('groups').append(el('h3', 'Groups'));
for (const k in audio.mix.groups) fader($('groups'), () => audio.mix.groups, k, -40);
$('layers').append(el('h3', 'Sounds'));
for (const k in audio.mix.layers) fader($('layers'), () => audio.mix.layers, k, -48, true);
$('power').onclick = async () => {
  if (audio.ctx?.state === 'running') {
    await audio.ctx.suspend();
    $('power').textContent = 'Start sound';
    return;
  }
  if (audio.ctx) await audio.ctx.resume();
  else {
    await audio.start();
    probe = audio.ctx.createAnalyser();
    probe.fftSize = 8192;
    probe.smoothingTimeConstant = 0.88;
    audio.out.connect(probe);
    wide = audio.ctx.createAnalyser();
    wide.fftSize = 2048;
    const a = audio.ctx.createBiquadFilter(),
      b = audio.ctx.createBiquadFilter();
    a.type = 'highshelf';
    a.frequency.value = 1500;
    a.gain.value = 4;
    b.type = 'highpass';
    b.frequency.value = 38;
    audio.out.connect(a);
    a.connect(b);
    b.connect(wide);
    buttons();
  }
  $('power').textContent = 'Stop sound';
};
const buttons = () => {
  $('shots').replaceChildren(
    ...Object.keys(audio.bank.takes).map(n =>
      el('button', n.replaceAll('_', ' '), () => {
        const L = n.startsWith('step')
          ? 'step'
          : n.startsWith('land_piste')
            ? 'land_piste'
            : n.startsWith('binding')
              ? 'binding'
              : n;
        audio.shot(L, n, { level: 1, force: Math.random(), wet: 0.1 });
      }),
    ),
  );
};
$('save').onclick = async () => {
  const r = await fetch('/lab/mix', { method: 'POST', body: JSON.stringify(audio.mix, null, 2) }).catch(() => null);
  if (r?.ok) {
    saved = structuredClone(audio.mix);
    $('note').textContent = 'Saved. The game uses it after a reload.';
  } else $('note').textContent = 'Could not save. Is the game server running?';
};
$('undo').onclick = () => {
  audio.mix = structuredClone(saved);
  audio.remix();
  faders.forEach(f => f.show());
  $('note').textContent = 'Back to the saved mix.';
};
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n),
  tone = $('tone').getContext('2d'),
  time = $('time').getContext('2d');
let spec, wave;
function draw(now) {
  const W = 600,
    H = 260,
    X = f => (Math.log(f / 30) / Math.log(16000 / 30)) * W;
  tone.clearRect(0, 0, W, H);
  if (!probe) return;
  spec ??= new Float32Array(probe.frequencyBinCount);
  probe.getFloatFrequencyData(spec);
  const df = audio.ctx.sampleRate / probe.fftSize,
    level = ([a, b]) => {
      let s = 0;
      for (let i = Math.max(1, Math.floor(a / df)); i < b / df; i++) s += 10 ** (spec[i] / 10);
      return 10 * Math.log10(s + 1e-12);
    },
    L = BANDS.map(level),
    top = Math.max(...L.slice(0, 3)),
    Y = v => 20 - v * 4.6;
  tone.fillStyle = css('--ok') + '33';
  BANDS.forEach(([a, b], i) => {
    const [lo, hi] = REAL[i];
    tone.fillRect(X(a) + 1, Y(hi + 3), X(b) - X(a) - 2, Y(lo - 3) - Y(hi + 3));
  });
  tone.strokeStyle = css('--hot');
  tone.lineWidth = 3;
  tone.beginPath();
  BANDS.forEach(([a, b], i) => {
    const x = (X(a) + X(b)) / 2,
      y = Math.min(H - 4, Y(L[i] - top));
    i ? tone.lineTo(x, y) : tone.moveTo(x, y);
  });
  tone.stroke();
  tone.fillStyle = css('--soft');
  tone.font = '18px system-ui';
  for (const f of [100, 1000, 10000]) tone.fillText(f < 1000 ? f : f / 1000 + 'k', X(f) - 10, H - 6);
  const pick = q => {
      const s = loud
        .slice(-q)
        .map(v => v[0])
        .sort((a, b) => a - b);
      return s;
    },
    mean = loud.slice(-180).reduce((a, v) => a + v[1], 0) / Math.max(1, Math.min(180, loud.length));
  $('lufs').textContent = mean > 1e-9 ? (-0.7 + 10 * Math.log10(mean)).toFixed(1) : '–';
  const s = pick(1200);
  $('swing').textContent = s.length > 200 ? (s[Math.floor(s.length * 0.9)] - s[Math.floor(s.length * 0.1)]).toFixed(1) : '–';
  time.clearRect(0, 0, 600, 110);
  time.fillStyle = css('--ok');
  const n = loud.length;
  for (let i = 0; i < 600; i++) {
    const v = loud[Math.floor(n - 1800 + i * 3)];
    if (v) {
      const h = Math.max(1, (v[0] + 65) * 2);
      time.fillRect(i, 110 - h, 1, h);
    }
  }
  for (const f of faders) {
    const l = audio.layers?.[f.key],
      p = audio.peaks[f.key],
      v = l ? l.level : p ? p.level * Math.exp(-(audio.ctx.currentTime - p.at) * 2.2) : 0;
    f.fill.style.width = `${Math.max(0, Math.min(100, 100 + 20 * Math.log10(v + 1e-5) * 1.7))}%`;
  }
  $('missing').textContent = [...audio.bank.missing].join(', ').replaceAll('_', ' ') || 'Everything is here.';
}
let last = performance.now(),
  n = 0;
function loop(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  if (audio.ctx?.state === 'running' && audio.score) {
    t += dt;
    const e = fresh();
    SCENES[scene](e, t, dt);
    Object.assign(state, e, held);
    audio.update(dt, state);
    if (wide) {
      wave ??= new Float32Array(wide.fftSize);
      wide.getFloatTimeDomainData(wave);
      let s = 0;
      for (const v of wave) s += v * v;
      s /= wave.length;
      loud.push([10 * Math.log10(2 * s + 1e-9), 2 * s]);
      if (loud.length > 1800) loud.shift();
    }
    for (const k in knobs) {
      if (!(k in held)) knobs[k].i.value = state[k];
      knobs[k].o.textContent = (+state[k]).toFixed(k === 'altitude' ? 0 : 1);
      knobs[k].o.style.color = k in held ? 'var(--hot)' : '';
    }
    if (++n % 4 === 0) draw(now);
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
