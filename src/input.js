/**
 * What the player's fingers want, whatever they lie on. The game asks for actions ('left', 'restart'), never for keys or buttons.
 * Every action has its keys and its places on a pad; both can be changed (`bind`) and are kept with the settings.
 * Pad: 'b0' a button (0 to 1), 'a0-' and 'a0+' the two halves of a stick's axis, numbered as in the browser's standard layout.
 * Once a picture `poll()`: what was pressed since the last one is then `hit`, and a tap shorter than a picture still counts.
 */
import { settings } from './settings.js';
const REST = 0.14; // a stick at rest never stands quite still
/** in: where an action counts. Two actions may share a key only if they never count at the same time. */
export const ACTIONS = {
  left: { in: 'ride', name: 'Carve left', keys: ['KeyA'], pad: ['a0-'] },
  right: { in: 'ride', name: 'Carve right', keys: ['KeyD'], pad: ['a0+'] },
  tuck: { in: 'ride', name: 'Let it run', keys: ['KeyW'], pad: ['b7'] },
  brake: { in: 'ride', name: 'Brake', keys: ['KeyS'], pad: ['b6'] },
  driftLeft: { in: 'ride', name: 'Slide left, shifty in the air', keys: ['ArrowLeft', 'KeyJ'], pad: ['a2-'] },
  driftRight: { in: 'ride', name: 'Slide right, shifty in the air', keys: ['ArrowRight', 'KeyL'], pad: ['a2+'] },
  slideBrake: { in: 'ride', name: 'Slide to a stop, push the tail out in the air', keys: ['ArrowDown', 'KeyK'], pad: ['a3+'] },
  tweak: { in: 'air', name: 'Push the nose out', keys: ['ArrowUp', 'KeyI'], pad: ['a3-'] },
  jump: { in: 'ride', name: 'Jump, grab in the air', keys: ['Space'], pad: ['b0'] },
  front: { in: 'air', name: 'Front flip', keys: ['KeyW'], pad: ['a1-'] },
  back: { in: 'air', name: 'Back flip', keys: ['KeyS'], pad: ['a1+'] },
  lookLeft: { in: 'all', name: 'Look left', keys: [], pad: ['a2-'] },
  lookRight: { in: 'all', name: 'Look right', keys: [], pad: ['a2+'] },
  lookUp: { in: 'all', name: 'Look up', keys: [], pad: ['a3-'] },
  lookDown: { in: 'all', name: 'Look down', keys: [], pad: ['a3+'] },
  rewind: { in: 'ride', name: 'Back a little way', keys: ['KeyR'], pad: ['b3'] },
  view: { in: 'all', name: 'First person', keys: ['KeyV'], pad: ['b4'] },
  strap: { in: 'all', name: 'Board on or off', keys: ['KeyX'], pad: [] },
  lift: { in: 'all', name: 'Take the lift, get off', keys: ['KeyF'], pad: [] },
  ahead: { in: 'walk', name: 'Walk ahead', keys: ['KeyW', 'ArrowUp'], pad: ['a1-'] },
  behind: { in: 'walk', name: 'Walk back', keys: ['KeyS', 'ArrowDown'], pad: ['a1+'] },
  sideLeft: { in: 'walk', name: 'Step left', keys: ['KeyA', 'ArrowLeft'], pad: ['a0-'] },
  sideRight: { in: 'walk', name: 'Step right', keys: ['KeyD', 'ArrowRight'], pad: ['a0+'] },
  run: { in: 'walk', name: 'Run', keys: ['ShiftLeft', 'ShiftRight'], pad: [] },
  hurry: { in: 'lift', name: 'Skip the ride up', keys: ['Space'], pad: ['b0'] },
  take: { in: 'hands', name: 'More snow, throw', keys: [], pad: ['b7'] },
  pull: { in: 'hands', name: 'Pull, set down', keys: [], pad: ['b6'] },
  pat: { in: 'hands', name: 'Pat smooth', keys: ['Space'], pad: ['b0'] },
  dig: { in: 'hands', name: 'Dig', keys: ['ShiftLeft', 'ShiftRight'], pad: ['b5'] },
  kneel: { in: 'walk', name: 'Kneel, stand up', keys: ['KeyG'], pad: ['b3'] },
  ball: { in: 'walk', name: 'A ball of snow', keys: ['KeyB'], pad: ['b1'] },
  trim: { in: 'walk', name: 'Stone, twig, carrot', keys: ['KeyT'], pad: ['b12'] },
  map: { in: 'all', name: 'The mountain from above', keys: ['KeyM'], pad: [] },
  weather: { in: 'all', name: 'Weather', keys: ['KeyC'], pad: [] },
  earlier: { in: 'all', name: 'Turn the sky back', keys: ['KeyQ'], pad: [] },
  later: { in: 'all', name: 'Turn the sky on', keys: ['KeyE'], pad: [] },
  hush: { in: 'all', name: 'Sound off and on', keys: ['KeyN'], pad: [] },
  bare: { in: 'all', name: 'Hide everything written', keys: ['KeyH'], pad: [] },
};
settings.define({ 'controls.keys': {}, 'controls.pad': {} });

export class Input {
  keys = new Set(); // held down now, as KeyboardEvent.code
  tapped = new Set(); // pressed since the last picture
  pad = null; // the Gamepad that was moved last
  by = 'keys'; // what he plays with just now: 'keys' or 'pad'
  #next = new Set();
  #held = new Set(); // places on the pad that are down
  #fresh = new Set(); // ... and were not one picture ago
  constructor(target = globalThis) {
    target.addEventListener?.('keydown', e => {
      this.keys.add(e.code);
      if (!e.repeat) this.#next.add(e.code);
      this.by = 'keys';
    });
    target.addEventListener?.('keyup', e => this.keys.delete(e.code));
    target.addEventListener?.('blur', () => this.clear());
  }
  clear() {
    this.keys.clear();
    this.tapped.clear();
    this.#next.clear();
  }
  /** Where an action lies: device 'keys' or 'pad'. */
  bound(action, device = 'keys') {
    return settings.get('controls.' + device)[action] ?? ACTIONS[action][device];
  }
  bind(action, device, places) {
    const own = { ...settings.get('controls.' + device) };
    if (JSON.stringify(places) === JSON.stringify(ACTIONS[action][device])) delete own[action];
    else own[action] = places;
    settings.set('controls.' + device, own);
  }
  /** Does this key (KeyboardEvent.code) belong to the action? For whoever listens to the page itself. */
  is(action, code) {
    return this.bound(action).includes(code);
  }
  poll() {
    [this.tapped, this.#next] = [this.#next, this.tapped];
    this.#next.clear();
    const pads = [...(globalThis.navigator?.getGamepads?.() ?? [])].filter(p => p?.connected !== false && p?.buttons),
      used = pads.find(p => p.buttons.some(b => b.value > 0.3) || p.axes.some(a => Math.abs(a) > 0.4));
    if (used) this.by = 'pad';
    this.pad = used ?? (pads.includes(this.pad) ? this.pad : (pads.find(p => p.index === this.pad?.index) ?? pads[0] ?? null));
    this.#fresh.clear();
    const down = new Set();
    if (this.pad) {
      this.pad.buttons.forEach((b, i) => b.value > 0.3 && down.add('b' + i));
      this.pad.axes.forEach((a, i) => Math.abs(a) > 0.5 && down.add('a' + i + (a < 0 ? '-' : '+')));
    }
    for (const p of down) if (!this.#held.has(p)) this.#fresh.add(p);
    this.#held = down;
  }
  /** A place on the pad, 0 to 1. */
  at(place) {
    if (!this.pad) return 0;
    const i = parseInt(place.slice(1), 10);
    if (place[0] === 'b') return this.pad.buttons[i]?.value ?? 0;
    const v = (this.pad.axes[i] ?? 0) * (place.endsWith('-') ? -1 : 1);
    return v > REST ? Math.min(v, 1) : 0;
  }
  /** How far an action is pressed, 0 to 1. */
  value(action, device) {
    let v = 0;
    if (device !== 'pad') for (const k of this.bound(action)) if (this.keys.has(k) || this.tapped.has(k)) v = 1;
    if (device !== 'keys') for (const p of this.bound(action, 'pad')) v = Math.max(v, this.at(p));
    return v;
  }
  axis(less, more, device) {
    return Math.min(Math.max(this.value(more, device) - this.value(less, device), -1), 1);
  }
  /** Pressed just now, true for one picture. */
  hit(action, device) {
    return (device !== 'pad' && this.bound(action).some(k => this.tapped.has(k))) || (device !== 'keys' && this.bound(action, 'pad').some(p => this.#fresh.has(p)));
  }
}
