/**
 * What the player's fingers want, whatever they lie on. The game asks for actions ('left', 'restart'), never for keys or buttons.
 * Every action has its keys and its places on a pad; both can be changed (`bind`, `swap`) and are kept with the settings.
 * Pad: 'b0' a button (0 to 1), 'a0-' and 'a0+' the two halves of a stick's axis, numbered as in the browser's standard layout; src/pads.js brings every pad into it.
 * Once a picture `poll()`: what was pressed since the last one is then `hit`, and a tap shorter than a picture still counts.
 */
import { settings } from './settings.js';
import { BUTTONS, PLACES, called, layout, place, read, signs, slot, stick } from './pads.js';
/** in: where an action counts: ride, air, lift, walk, hands, suit (on foot, in the suit he flies in), fly, or all. Two actions may share a key only if they never count at the same time, or if they do so here.
    One line an action. mouse: what the mouse does for it anyway. fixed: it cannot be laid anywhere else, or nobody would find the way out. */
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
  look: { in: 'ride', name: 'Hold it and the right stick looks round', mouse: 'Mouse', keys: [], pad: ['b4'] },
  lookLeft: { in: 'all', name: 'Look left', mouse: 'Mouse', keys: [], pad: ['a2-'] },
  lookRight: { in: 'all', name: 'Look right', mouse: 'Mouse', keys: [], pad: ['a2+'] },
  lookUp: { in: 'all', name: 'Look up', mouse: 'Mouse', keys: [], pad: ['a3-'] },
  lookDown: { in: 'all', name: 'Look down', mouse: 'Mouse', keys: [], pad: ['a3+'] },
  rewind: { in: 'ride', name: 'Back a little way', keys: ['KeyR'], pad: ['b3'] },
  restart: { in: 'ride', name: 'Start again where this run began', keys: ['Tab'], pad: ['b12'] },
  view: { in: 'all', name: 'First person', keys: ['KeyV'], pad: ['b11'] },
  strap: { in: 'all', name: 'Step on or off; held: another sport', keys: ['KeyX'], pad: ['b2'] },
  lift: { in: 'all', name: 'Take the lift, get off', keys: ['KeyF'], pad: ['b1'] },
  ahead: { in: 'walk', name: 'Walk ahead', keys: ['KeyW', 'ArrowUp'], pad: ['a1-'] },
  behind: { in: 'walk', name: 'Walk back', keys: ['KeyS', 'ArrowDown'], pad: ['a1+'] },
  sideLeft: { in: 'walk', name: 'Step left', keys: ['KeyA', 'ArrowLeft'], pad: ['a0-'] },
  sideRight: { in: 'walk', name: 'Step right', keys: ['KeyD', 'ArrowRight'], pad: ['a0+'] },
  run: { in: 'walk', name: 'Run', keys: ['ShiftLeft', 'ShiftRight'], pad: ['b10', 'b5'] },
  hurry: { in: 'lift', name: 'Skip the ride up', keys: ['Space'], pad: ['b0'] },
  take: { in: 'hands', name: 'More snow, throw', mouse: 'Left button', keys: [], pad: ['b7'] },
  pull: { in: 'hands', name: 'Pull, set down', mouse: 'Right button', keys: [], pad: ['b6'] },
  pat: { in: 'hands', name: 'Pat smooth', keys: ['Space'], pad: ['b0'] },
  dig: { in: 'hands', name: 'Dig', keys: ['ShiftLeft', 'ShiftRight'], pad: ['b4'] },
  size: { in: 'hands', name: 'Finger or whole hand, tilt', mouse: 'Wheel', keys: [], pad: ['b5'] },
  kneel: { in: 'walk', name: 'Kneel, stand up', keys: ['KeyG'], pad: ['b3'] },
  ball: { in: 'walk', name: 'A ball of snow', keys: ['KeyB'], pad: ['b1'] },
  trim: { in: 'walk', name: 'Stone, twig, carrot', keys: ['KeyT'], pad: ['b12'] },
  leap: { in: 'suit', name: 'Leap into the air', keys: ['Space'], pad: ['b0'] },
  dive: { in: 'fly', name: 'Dive', keys: ['KeyW'], pad: ['a1-'] },
  flatten: { in: 'fly', name: 'Pull up, land the canopy', keys: ['KeyS'], pad: ['a1+'] },
  bankLeft: { in: 'fly', name: 'Turn left', keys: ['KeyA'], pad: ['a0-'] },
  bankRight: { in: 'fly', name: 'Turn right', keys: ['KeyD'], pad: ['a0+'] },
  dodgeLeft: { in: 'fly', name: 'Roll to the left', keys: ['ArrowLeft'], pad: ['b4'] },
  dodgeRight: { in: 'fly', name: 'Roll to the right', keys: ['ArrowRight'], pad: ['b5'] },
  airBrake: { in: 'fly', name: 'Slow down', keys: ['ShiftLeft', 'ShiftRight'], pad: ['b6'] },
  chute: { in: 'fly', name: 'Parachute', keys: ['Space'], pad: ['b0'] },
  again: { in: 'fly', name: 'Back to where he leapt', keys: ['Tab'], pad: ['b12'] },
  pause: { in: 'all', name: 'Pause', keys: ['Escape'], pad: ['b9'], fixed: true },
  map: { in: 'all', name: 'The mountain from above', keys: ['KeyM'], pad: ['b8', 'b17'] },
  weather: { in: 'all', name: 'Weather', keys: ['KeyC'], pad: [] },
  earlier: { in: 'all', name: 'Turn the sky back', keys: ['KeyQ'], pad: ['b14'] },
  later: { in: 'all', name: 'Turn the sky on', keys: ['KeyE'], pad: ['b15'] },
  hush: { in: 'all', name: 'Sound off and on', keys: ['KeyN'], pad: [] },
  bare: { in: 'all', name: 'Hide everything written', keys: ['KeyH'], pad: [] },
  keys: { in: 'all', name: 'What the keys do', keys: ['Slash'], pad: ['b13'] },
};
settings.define({ 'controls.keys': {}, 'controls.pad': {}, 'controls.dead': 0.1, 'controls.mouse': 1, 'controls.stick': 1, 'controls.flip': false, 'controls.rumble': 0.8, 'controls.signs': 'pad' });
const DOWN = 0.3, // a button counts as pressed from here on
  PUSHED = 0.45, // and a stick
  LET = 0.6, // of that: below it, it is let go. In between nothing changes, so a shaking thumb presses once
  BETWEEN = 8, // ms: how often a pad is looked at between two pictures
  MEET = { ride: ['ride', 'air', 'all'], air: ['air', 'ride', 'all'], lift: ['lift', 'all'], walk: ['walk', 'hands', 'all'], hands: ['hands', 'walk', 'all'], suit: ['suit', 'walk', 'all'], fly: ['fly', 'all'] };
/** Would these two answer the same press at the same time? Those that share a place from the start are meant to. */
export function clash(a, b, device) {
  const A = ACTIONS[a], B = ACTIONS[b];
  if (a === b || !(A.in === 'all' || B.in === 'all' || MEET[A.in].includes(B.in))) return false;
  return !A[device].some(p => B[device].includes(p));
}

export class Input {
  keys = new Set(); // held down now, as KeyboardEvent.code
  tapped = new Set(); // pressed since the last picture
  glass = {}; // what his fingers want on a touch screen, action by action, 0 to 1 (src/ui/touch.js)
  pad = null; // the Gamepad that was moved last
  by = 'keys'; // what he plays with just now: 'keys', 'pad' or 'touch'
  fine = false; // he leans with his own body (src/vr/body.js): more or less, as with a stick, and no key's all or nothing
  signs = 'xbox'; // whose signs that pad carries: 'xbox' or 'ps'
  onLost = null; // called when the pad he plays with is gone
  #next = new Set();
  #raw = new Float32Array(BUTTONS + 4);
  #at = new Float32Array(PLACES); // how far each place is pushed, 0 to 1
  #down = new Uint8Array(PLACES);
  #soon = new Uint8Array(PLACES); // went down since the last picture
  #fresh = new Uint8Array(PLACES); // ... and what of it this picture sees
  #mute = new Uint8Array(PLACES); // pressed for a menu: nothing to the game until it is let go
  #known = []; // by index: how each pad lies
  #touched = 0; // when the pad was last moved
  #tipped = -1e9; // when the glass was last touched
  #timer = null;
  #menu = false;
  #catch = null;
  constructor(target = globalThis) {
    target.addEventListener?.('keydown', e => {
      if (e.fromPad) return; // a menu's own Escape (src/ui/focus.js)
      this.keys.add(e.code);
      if (!e.repeat) this.#next.add(e.code), (this.by = 'keys');
    });
    target.addEventListener?.('keyup', e => this.keys.delete(e.code));
    target.addEventListener?.('pointerdown', e => e.pointerType === 'touch' && ((this.by = 'touch'), (this.#tipped = performance.now())), true);
    target.addEventListener?.('pointerup', e => e.pointerType === 'touch' && (this.#tipped = performance.now()), true);
    target.addEventListener?.('mousedown', () => performance.now() - this.#tipped > 1200 && (this.by = 'keys')); // a browser plays the mouse after every tap
    target.addEventListener?.('mousemove', e => {
      if (this.by === 'pad' && Math.abs(e.movementX) + Math.abs(e.movementY) > 4 && performance.now() - this.#touched > 600) this.by = 'keys'; // not when the table shakes
    });
    target.addEventListener?.('blur', () => this.clear());
    settings.on('controls.dead', v => (this.dead = v));
  }
  clear() {
    this.keys.clear();
    this.tapped.clear();
    this.#next.clear();
    this.glass = {};
  }
  /** A finger on the glass wants this action so far, 0 to 1. A tap counts even when it is over before the next picture. */
  press(action, v) {
    if (v > DOWN && !(this.glass[action] > DOWN)) this.#next.add('@' + action);
    this.glass[action] = v;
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
  /** Lays an action on another key or button, in place of its first one. Who had it there gets the old one. Returns the names of those that changed places. */
  swap(action, device, to) {
    const was = this.bound(action, device),
      others = Object.keys(ACTIONS).filter(b => clash(action, b, device) && this.bound(b, device).includes(to));
    if (ACTIONS[action].fixed || others.some(b => ACTIONS[b].fixed)) return null;
    if (was[0] === to) return [];
    this.bind(action, device, [to, ...was.slice(1).filter(p => p !== to)]);
    for (const b of others) this.bind(b, device, [...new Set(this.bound(b, device).map(p => (p === to ? was[0] : p)).filter(Boolean))]);
    return others;
  }
  /** Does this key (KeyboardEvent.code) belong to the action? For whoever listens to the page itself. */
  is(action, code) {
    return this.bound(action).includes(code);
  }
  /** While a menu is open the pad belongs to it: the game sees nothing, and what is held as it closes only counts once it was let go. */
  set menu(on) {
    if (on) this.#mute.fill(1);
    else if (this.#menu) for (let i = 0; i < PLACES; i++) this.#mute[i] = i < BUTTONS && this.#down[i] && !this.#fresh[i]; // what he presses this very moment is meant for the ride
    this.#menu = on;
  }
  get menu() {
    return this.#menu;
  }
  /** The next place he presses goes to fn, and nowhere else. fn null: no longer. */
  catch(fn) {
    this.#catch = fn;
  }
  /** Looks at the pads: what lies where now, and what went down since. */
  #look() {
    const pads = globalThis.navigator?.getGamepads?.() ?? [];
    let first = null, mine = null, other = null;
    for (const p of pads) {
      if (!p?.buttons || p.connected === false) continue;
      first ??= p;
      if (p === this.pad || (this.pad && p.index === this.pad.index)) mine = p;
      else if (this.#moved(p)) other ??= p;
    }
    const now = mine && !(other && !this.#moved(mine)) ? mine : (other ?? first);
    if (!now) {
      if (this.pad) this.#gone();
      return;
    }
    if (this.pad && !mine) this.#gone(); // another one lies there, but he should not find himself steering with it
    const kind = this.#how(now);
    if (kind !== this.kind) {
      this.kind = kind;
      this.#at.fill(0);
      this.#down.fill(0);
    }
    this.pad = now;
    this.signs = kind.signs;
    const { how, woken } = kind, raw = read(now, how, this.#raw, woken), at = this.#at;
    if (this.signs !== 'ps') raw[17] = 0; // there it is a button for pictures or a paddle
    for (let i = 0; i < BUTTONS; i++) at[i] = raw[i];
    stick(raw[BUTTONS], raw[BUTTONS + 1], this.dead, at, BUTTONS);
    stick(raw[BUTTONS + 2], raw[BUTTONS + 3], this.dead, at, BUTTONS + 4);
    for (let i = 0; i < PLACES; i++) {
      const from = i < BUTTONS ? DOWN : PUSHED;
      if (this.#down[i]) {
        this.#touched = performance.now();
        if (at[i] < from * LET) this.#down[i] = this.#menu ? 0 : (this.#mute[i] = 0);
      } else if (at[i] > from) {
        this.#down[i] = this.#soon[i] = 1;
        this.by = 'pad';
      } else if (!this.#menu) this.#mute[i] = 0;
    }
  }
  #how(pad) {
    const k = this.#known[pad.index ?? 0];
    if (k && k.id === pad.id && k.mapping === pad.mapping && k.axes === pad.axes.length) return k;
    return (this.#known[pad.index ?? 0] = { id: pad.id, mapping: pad.mapping, axes: pad.axes.length, how: pad.mapping === undefined ? null : layout(pad), signs: signs(pad.id), name: called(pad.id), woken: [0, 0] });
  }
  #spare = new Float32Array(BUTTONS + 4);
  #moved(pad) {
    const k = this.#how(pad), v = read(pad, k.how, this.#spare, k.woken);
    for (let i = 0; i < BUTTONS; i++) if (v[i] > DOWN) return true;
    return Math.hypot(v[BUTTONS], v[BUTTONS + 1]) > PUSHED || Math.hypot(v[BUTTONS + 2], v[BUTTONS + 3]) > PUSHED;
  }
  #gone() {
    const played = this.by === 'pad';
    this.pad = this.kind = null;
    this.by = 'keys';
    for (const a of [this.#at, this.#down, this.#soon, this.#fresh]) a.fill(0);
    if (!this.#menu) this.#mute.fill(0);
    if (played) this.onLost?.();
  }
  /** What the pad in his hands is called, or nothing. */
  get name() {
    return this.pad ? this.kind.name : '';
  }
  poll() {
    [this.tapped, this.#next] = [this.#next, this.tapped];
    this.#next.clear();
    this.#look();
    [this.#fresh, this.#soon] = [this.#soon, this.#fresh];
    this.#soon.fill(0);
    if (this.#catch) {
      const i = this.#fresh.indexOf(1);
      this.#fresh.fill(0);
      if (i >= 0) {
        const fn = this.#catch;
        this.#catch = null;
        fn(place(i));
      }
    }
    // Between two pictures as well, or a quick tap in a slow moment is lost. Only while there is a pad.
    if (!!this.pad !== !!this.#timer) {
      if (this.pad) {
        this.#timer = setInterval(() => globalThis.document?.hidden || this.#look(), BETWEEN);
        this.#timer.unref?.();
      } else this.#timer = void clearInterval(this.#timer);
    }
  }
  /** A place on the pad, 0 to 1, for menus and everything else that takes the pad as it is. */
  at(place) {
    const i = slot(place);
    return this.#fresh[i] ? Math.max(this.#at[i], DOWN + 0.01) : this.#at[i];
  }
  /** Pressed just now, for the same. No place: anything at all. */
  pressed(place) {
    return place ? !!this.#fresh[slot(place)] : this.#fresh.includes(1);
  }
  /** How far an action is pressed, 0 to 1. */
  value(action, device) {
    let v = 0;
    if (device !== 'pad') for (const k of this.bound(action)) if (this.keys.has(k) || this.tapped.has(k)) v = 1;
    if (device !== 'keys') v = Math.max(v, this.glass[action] || (this.tapped.has('@' + action) ? 1 : 0)); // over already, but pressed since the last picture
    if (device !== 'keys' && this.pad) for (const p of this.bound(action, 'pad')) if (!this.#mute[slot(p)]) v = Math.max(v, this.at(p));
    return v;
  }
  axis(less, more, device) {
    return Math.min(Math.max(this.value(more, device) - this.value(less, device), -1), 1);
  }
  /** Pressed just now, true for one picture. */
  hit(action, device) {
    if (device !== 'pad') for (const k of this.bound(action)) if (this.tapped.has(k)) return true;
    if (device !== 'keys' && this.tapped.has('@' + action)) return true;
    if (device !== 'keys' && this.pad) for (const p of this.bound(action, 'pad')) if (this.#fresh[slot(p)] && !this.#mute[slot(p)]) return true;
    return false;
  }
}
