// The choices of the pages Sound and Ride, and what each of them does in the game. Everything takes effect at once; what is switched off is not worked out any more.
import { settings } from '../settings.js';
import { page } from './pages.js';
import { onOff } from './settings.js';
import './units.js'; // ride.units

const VOLUMES = { master: 'Everything', music: 'Music', snow: 'Board, skis and snow', wind: 'Wind and nature', place: 'People, lifts and village', menu: 'Menu' }, // the channels of src/sound/engine.js
  MANY = { none: 0, few: 0.3, life: 1 };
settings.define({
  ...Object.fromEntries(Object.keys(VOLUMES).map(k => ['sound.' + k, 1])),
  'sound.off': false,
  'ride.hints': true,
  'ride.view': 'behind', // or 'first'
  'ride.shake': 1,
  'ride.titleMusic': true,
  'ride.people': 'life',
  'ride.village': true,
  'ride.queues': true,
});
/** Until 26 December 2026 the sound had three steps under a name of its own. */
export const oldSound = (s = settings) => s.inherit('open-snow-sound', n => (n === '1' ? s.set('sound.music', 0) : n === '2' && s.set('sound.off', true)));
oldSound();

let game = null;
const crowd = () => game?.resort.people;
page('Sound', 1, [
  ...Object.entries(VOLUMES).map(([k, label]) => ({
    name: 'sound.' + k,
    label,
    kind: 'slider',
    tried(v) {
      if (v) settings.set('sound.off', false); // whoever turns something up wants to hear it
      game?.ui.taste(k);
    },
  })),
  {
    name: 'sound.off',
    label: 'Silent',
    kind: 'switch',
    hint: () => {
      const key = game?.play.input.bound('hush')[0]?.replace(/^(Key|Digit)/, '');
      return key ? `${key} does the same at any time` : '';
    },
  },
]);
page('Ride', 2, [
  { name: 'ride.units', label: 'Units', kind: 'choice', choices: [['kmh', 'km/h'], ['mph', 'mph']] },
  { name: 'ride.view', label: 'A ride begins', kind: 'choice', choices: [['behind', 'From behind'], ['first', 'First person']] },
  { name: 'ride.shake', label: 'Camera movement', kind: 'slider', hint: 'How much it shakes and leans into the turns' },
  { name: 'ride.hints', label: 'Hints', kind: 'switch', hint: 'What the keys do' },
  { name: 'ride.people', label: 'Skiers on the runs', kind: 'choice', choices: [['none', 'None'], ['few', 'Few'], ['life', 'As in life']], when: () => !!crowd() },
  { name: 'ride.queues', label: 'Queues at the lifts', kind: 'switch', when: () => !!crowd()?.queues && settings.get('ride.people') !== 'none' },
  { name: 'ride.village', label: 'Life in the village', kind: 'switch', hint: 'People in the streets, cars that drive', when: () => !!crowd()?.street },
  { name: 'ride.titleMusic', label: 'Music on the title', kind: 'switch' },
  { label: 'Full screen', kind: 'own', when: () => !!document.fullscreenEnabled, draw: fullScreen },
]);

/** The browser alone knows whether it is on, and only a click may turn it on: nothing to keep. */
function fullScreen(place) {
  const b = onOff('Full screen', () => !!document.fullscreenElement, on => {
    if (!on) return void document.exitFullscreen().catch(() => {});
    document.documentElement
      .requestFullscreen()
      .then(() => navigator.keyboard?.lock?.(['Escape'])) // else Escape would leave the full screen instead of pausing; holding it still does
      .catch(() => {});
  });
  place.append(b);
  document.addEventListener('fullscreenchange', b.read);
  return () => document.removeEventListener('fullscreenchange', b.read);
}

/** Once everything is there: { ui, sound, play, resort }. */
export function follow(parts) {
  game = parts;
  const { ui, sound, play, resort } = parts,
    people = () => resort.people?.want({ much: MANY[settings.get('ride.people')] ?? 1, village: settings.get('ride.village'), queues: settings.get('ride.queues') });
  for (const k in VOLUMES) settings.on('sound.' + k, v => sound.audio.setVolume(k, v));
  settings.on('ride.shake', v => (play.swings = v));
  settings.on('ride.view', () => ui.see(), false);
  for (const k of ['people', 'village', 'queues']) settings.on('ride.' + k, people, false);
  people();
}
