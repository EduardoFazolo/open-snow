import { Recorder } from './recorder.js';
import { Player, Snow } from './player.js';
import { menu } from './menu.js';
import { ridden } from './store.js';

export function attachReplay(game, wake) {
  const { play, day, sound, ui } = game;
  const recorder = new Recorder();
  let eventTime = 0;
  const replay = (game.replay = {
    recorder,
    player: null,
    restore: null, // his own tracks, laid again after a film
    coming: null, // the ride they are laid from, while it is still being laid out
    start(ride) {
      if (this.player) this.player.stop();
      this.coming = null;
      this.restore = null;
      this.player = new Player(ride, game, wake);
      play.replaying = true;
      controls.show(this.player);
    },
    stop() {
      this.player.stop();
      this.player = null;
      if (recorder.duration) {
        const mine = (this.coming = ridden(recorder));
        mine.then(ride => {
          if (this.coming !== mine) return; // another film has begun
          this.restore = new Snow(ride, play, game.renderer);
          this.restore.seek(ride.duration);
        }).catch(error => console.error(error)).finally(() => this.coming === mine && (this.coming = null));
      }
      play.replaying = false;
      controls.hide();
    },
    get busy() {
      return !!(this.player?.seeking || this.restore || this.coming);
    },
    update(dt) {
      if (this.coming) return this.quiet(dt);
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
