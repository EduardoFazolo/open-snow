import { Recorder } from './recorder.js';
import { Player, Snow } from './player.js';
import { menu } from './menu.js';

export function attachReplay(game, wake) {
  const { play, day, sound, ui } = game;
  const recorder = new Recorder();
  let eventTime = 0;
  const replay = (game.replay = {
    recorder,
    player: null,
    restore: null,
    start(ride) {
      if (this.player) this.player.stop();
      this.restore = null;
      this.player = new Player(ride, game, wake);
      play.replaying = true;
      controls.show(this.player);
    },
    stop() {
      this.player.stop();
      this.player = null;
      if (recorder.duration) {
        const ride = recorder.snapshot();
        this.restore = new Snow(ride, play, game.renderer);
        this.restore.seek(ride.duration);
      }
      play.replaying = false;
      controls.hide();
    },
    get busy() {
      return !!(this.player?.seeking || this.restore);
    },
    update(dt) {
      if (this.restore) {
        if (!this.restore.advance(this.restore.ride.duration, true)) return this.quiet(dt);
        this.restore = null;
      }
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
