/**
 * What the player has chosen, kept in this browser: one flat list of names and values ('sound.music': 0.8).
 * Whoever owns a choice declares it once with `define`; whoever depends on it listens with `on`. Nothing in here knows the game.
 */
import { movedSettings } from './moved.js';
const KEY = 'open-snow-settings';
export class Settings {
  #standard = new Map();
  #hear = new Map();
  #own;
  constructor(store = globalThis.localStorage) {
    this.store = store;
    if (store && store === globalThis.localStorage) movedSettings(store);
    try {
      this.#own = new Map(Object.entries(JSON.parse(store?.getItem(KEY) ?? '{}')));
    } catch {
      this.#own = new Map(); // a private window, or something unreadable: the standard then
    }
  }
  /** choices: { name: standard }. A stored value of another kind than the standard is dropped. */
  define(choices) {
    for (const [name, standard] of Object.entries(choices)) {
      this.#standard.set(name, standard);
      const own = this.#own.get(name);
      if (own !== undefined && (typeof own !== typeof standard || Array.isArray(own) !== Array.isArray(standard))) this.#own.delete(name);
    }
    return this;
  }
  get(name) {
    if (!this.#standard.has(name)) throw Error(`Nobody declared the setting ${name}.`);
    return this.#own.get(name) ?? this.#standard.get(name);
  }
  standard(name) {
    return this.#standard.get(name);
  }
  set(name, value) {
    if (JSON.stringify(value) === JSON.stringify(this.get(name))) return;
    if (JSON.stringify(value) === JSON.stringify(this.#standard.get(name))) this.#own.delete(name);
    else this.#own.set(name, value);
    this.#keep();
    for (const fn of this.#hear.get(name) ?? []) fn(this.get(name));
  }
  /** fn(value) now and after every change. Returns how to stop listening. */
  on(name, fn, now = true) {
    if (!this.#hear.has(name)) this.#hear.set(name, new Set());
    this.#hear.get(name).add(fn);
    if (now) fn(this.get(name));
    return () => this.#hear.get(name).delete(fn);
  }
  /** A choice from before it had its place here: take(what was kept under the old name), once, then the old name is gone. */
  inherit(old, take) {
    try {
      const v = this.store?.getItem(old);
      if (v == null) return;
      this.store.removeItem(old);
      take(v);
    } catch {
      // nothing can be kept in this window, so nothing was
    }
  }
  /** Back to the standard: everything, or all names that begin with `part`. */
  reset(part = '') {
    for (const name of [...this.#own.keys()]) if (name.startsWith(part) && this.#standard.has(name)) this.set(name, this.#standard.get(name));
  }
  #keep() {
    try {
      this.store?.setItem(KEY, JSON.stringify(Object.fromEntries(this.#own)));
    } catch {
      // no room, or not allowed: the choice still holds until the page closes
    }
  }
}
export const settings = new Settings();
