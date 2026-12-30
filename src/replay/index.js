import { Recorder } from './recorder.js';
import { Player, printsRound } from './player.js';
import { menu } from './menu.js';

export function attachReplay(game) {
  const { play, day, sound, ui } = game;
  const recorder = new Recorder();
  let eventTime = 0;
  const replay = (game.replay = {
    recorder,
    player: null,
    start(ride) {
      if (this.player) this.player.stop();
      this.player = new Player(ride, game);
      play.replaying = true;
      controls.show(this.player);
    },
    stop() {
      this.player.stop();
      this.player = null;
      printsRound(play.at, recorder.steps(), play);
      play.replaying = false;
      controls.hide();
    },
    get busy() {
      return !!this.player?.seeking;
    },
    update(dt) {
      if (!this.player) {
        eventTime = recorder.frames ? recorder.time + dt : 0;
        return play.paused ? this.quiet(dt) : dt;
      }
      sound.before();
      const elapsed = this.player.update(dt);
      controls.update(this.player);
      play.paused = elapsed === null || this.player.paused;
      if (elapsed === null) return this.quiet(dt);
      return elapsed;
    },
    quiet(dt) {
      const paused = play.paused;
      play.paused = true;
      play.steps.length = 0;
      sound.update(dt);
      play.paused = paused;
      return null;
    },
    record(dt) {
      if (ui.mode === 'ride') recorder.record(play, day.hour, dt);
    },
  });
  const controls = menu(game, replay);
  const r = play.rider,
    land = r.onLand,
    crash = r.onCrash;
  r.onLand = e => {
    if (!replay.player) recorder.event('land', e, eventTime);
    land?.(e);
  };
  r.onCrash = v => {
    if (!replay.player) recorder.event('crash', v, eventTime);
    crash?.(v);
  };
  return replay;
}
