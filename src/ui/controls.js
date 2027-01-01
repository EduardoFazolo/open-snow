/**
 * The page "Controls" (rows for src/ui/pages.js): how fast he looks round, how the pad feels, and every action with its key and its place on the pad.
 * Choose a key or a sign, then press the new one. Whoever had it gets the old one, and the page says so.
 */
import { ACTIONS } from '../input.js';
import { settings } from '../settings.js';
import { cap, sign, spoken } from './glyphs.js';
import { page } from './pages.js';
import { GEAR } from './wheel.js';
const GROUPS = [
    ['Riding', ['ride', 'lift']],
    ['In the air', ['air']],
    ['On foot', ['walk']],
    ['Hands in the snow', ['hands']],
    ...(GEAR.some(g => g.gear === 'suit') ? [['In the wingsuit', ['suit', 'fly']]] : []),
    ['Everywhere', ['all']],
  ],
  TAKEN = { Escape: 'Esc is always the pause.', KeyP: 'P always opens the replays.', Enter: 'Enter always chooses.' },
  hundred = v => `${Math.round(v * 100)}`,
  LONG = 7000, // ms he has to press something
  css = `
#ui .controls{display:block;font-size:14px}
#ui .controls h3{margin:1.5em 0 .35em;font-weight:700;font-size:13px;letter-spacing:.075em;text-transform:uppercase;opacity:.75}
#ui .controls .act{display:grid;grid-template-columns:1fr minmax(92px,auto) minmax(92px,auto);align-items:center;gap:.2em 1em;min-height:2.3em}
#ui .controls .act button{justify-self:end;display:flex;align-items:center;justify-content:flex-end;min-width:3.4em;min-height:2em;padding:0 .35em;border-radius:4px}
#ui .controls .act button:hover{background:rgba(255,255,255,.14)}
#ui .controls .act button:disabled{cursor:default;opacity:.55;background:none}
#ui .controls .act button.waits{background:#fff;color:var(--ink);text-shadow:none;font-weight:600;font-size:12.5px;padding:0 .8em}
#ui .controls .none{opacity:.5}
#ui .controls .said{margin:.1em 0 .7em;font-weight:600;color:#ffd9ab}
#ui .controls .said:empty{display:none}
#ui .controls .back{font-weight:600;padding:.6em 0;margin-top:1.2em}`;
/** Draws the list into an element. Returns how to take it down again. */
export function draw(root, input) {
  if (!document.getElementById('controls-css')) document.head.append(Object.assign(document.createElement('style'), { id: 'controls-css', textContent: css }));
  const box = Object.assign(document.createElement('div'), { className: 'controls' }),
    said = Object.assign(document.createElement('p'), { className: 'said' }),
    cells = [];
  said.setAttribute('role', 'status');
  let stop = null; // while one of them waits for a press
  const kind = () => shown(input),
    show = () => {
      for (const { button, action, device } of cells) {
        const at = input.bound(action, device).filter((p, i) => !(p === 'b17' && i && kind() !== 'ps')), what = device === 'keys' ? 'key' : 'pad button';
        button.innerHTML = at.length ? at.map(p => (device === 'keys' ? `<kbd>${cap(p)}</kbd>` : sign(p, kind()))).join('') : `<span class="none">${(device === 'keys' && ACTIONS[action].mouse) || 'none'}</span>`;
        button.setAttribute('aria-label', `${ACTIONS[action].name}, ${what}: ${at.map(p => (device === 'keys' ? cap(p) : spoken(p, kind()))).join(' or ') || 'none'}`);
      }
    },
    ask = (button, action, device) => {
      stop?.();
      button.closest('.act').after(said); // the answer stands where he looks
      button.classList.add('waits');
      button.textContent = device === 'keys' ? 'Press a key' : 'Press a button';
      said.textContent = device === 'pad' && !input.pad ? 'No pad is here yet. Plug one in and press something on it.' : '';
      const done = to => {
          stop();
          if (!to) return;
          if (TAKEN[to]) return void (said.textContent = TAKEN[to]);
          const others = input.swap(action, device, to), name = device === 'keys' ? cap(to) : spoken(to, kind());
          said.textContent = !others
            ? `${name} is always the pause.`
            : others.length
              ? `${name} was "${others.map(o => ACTIONS[o].name).join('", "')}". The two have changed places.`
              : `${ACTIONS[action].name}: ${name}.`;
        },
        key = e => {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (e.repeat) return;
          if (e.code === 'Escape' || device === 'pad') done(null);
          else done(e.code);
        },
        away = e => e.target !== button && stop?.(),
        late = setTimeout(() => stop?.(), LONG);
      addEventListener('keydown', key, true);
      addEventListener('pointerdown', away, true);
      if (device === 'pad') input.catch(done);
      stop = () => {
        stop = null;
        clearTimeout(late);
        removeEventListener('keydown', key, true);
        removeEventListener('pointerdown', away, true);
        input.catch(null);
        button.classList.remove('waits');
        input.clear();
        show();
      };
    };
  for (const [title, where] of GROUPS) {
    const list = Object.entries(ACTIONS).filter(([, a]) => where.includes(a.in));
    if (!list.length) continue;
    box.append(Object.assign(document.createElement('h3'), { textContent: title }));
    for (const [action, a] of list) {
      const row = document.createElement('div');
      row.className = 'act';
      row.append(Object.assign(document.createElement('span'), { textContent: a.name }));
      for (const device of ['keys', 'pad']) {
        const button = Object.assign(document.createElement('button'), { type: 'button', disabled: !!a.fixed });
        button.onclick = () => ask(button, action, device);
        cells.push({ button, action, device });
        row.append(button);
      }
      box.append(row);
    }
  }
  const back = Object.assign(document.createElement('button'), { type: 'button', className: 'back', textContent: 'All keys and buttons back to standard' });
  back.onclick = () => {
    settings.reset('controls.keys');
    settings.reset('controls.pad');
    back.after(said);
    said.textContent = 'Everything lies where it was at first.';
  };
  box.append(back);
  root.append(box);
  show();
  const off = [settings.on('controls.keys', show, false), settings.on('controls.pad', show, false), settings.on('controls.signs', show, false)];
  // another pad, other signs; and once the page is gone nothing of this may stay
  let was = kind();
  const watch = setInterval(() => {
    if (!box.isConnected) return void down();
    if (!stop && kind() !== was) (was = kind()), show();
  }, 300);
  const down = () => {
    stop?.();
    clearInterval(watch);
    for (const f of off) f();
    box.remove();
  };
  return down;
}
/** Whose signs are to be shown: those of the pad, unless he said otherwise. */
export const shown = input => (settings.get('controls.signs') === 'pad' ? input.signs : settings.get('controls.signs'));
/** Called once by the screens. */
export function controls(input) {
  page('Controls', 4, [
    { name: 'controls.mouse', label: 'Mouse speed', kind: 'slider', from: 0.3, to: 2.5, step: 0.05, shown: hundred },
    { name: 'controls.stick', label: 'Stick speed', kind: 'slider', from: 0.3, to: 2.5, step: 0.05, shown: hundred },
    { name: 'controls.flip', label: 'Invert up and down', kind: 'switch' },
    { name: 'controls.rumble', label: 'Rumble', kind: 'slider', from: 0, to: 1, step: 0.05, hint: 'What the ground does under you, in your hands. 0 is off.' },
    { name: 'controls.dead', label: 'Dead zone of the sticks', kind: 'slider', from: 0, to: 0.35, step: 0.01, shown: hundred, hint: 'Larger, if he turns or looks round by himself.' },
    { name: 'controls.signs', label: 'Button signs', kind: 'choice', choices: [['pad', 'As on the pad'], ['xbox', 'Xbox'], ['ps', 'PlayStation']], hint: 'A Steam Controller only works as a pad when it is started through Steam.' },
    { name: 'controls.keys', names: ['controls.pad'], kind: 'own', draw: element => draw(element, input) },
  ]);
}
