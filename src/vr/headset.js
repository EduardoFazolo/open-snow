// This module is fetched only when immersive VR is available. The headset lends us
// a clock, two views of the same room, and somewhere to put the finished picture.
import { Quaternion, Scene, Vector3 } from 'three/webgpu';
import { SHARP, worn } from '../graphics.js';
import { Pace } from '../pace.js';
import * as opening from '../opening/opening.js';
import { Eyes } from './eyes.js';
import { display } from './show.js';

const pose = () => ({ at: new Vector3(), turn: new Quaternion() });
function read(p, transform) {
  p.at.copy(transform.position);
  p.turn.copy(transform.orientation);
}

function hand() {
  return {
    ...pose(), aim: pose(), stick: { x: 0, y: 0 }, down: {}, seen: false,
    buzz(strength, ms) {
      const motor = this.motor;
      if (!motor) return;
      try { motor.pulse(Math.max(0, Math.min(1, strength)), ms)?.catch(() => {}); } catch {}
    },
  };
}

function controllers(hands, frame, space, pair) {
  hands.left = hands.right = null;
  for (const source of frame.session.inputSources) {
    const side = source.handedness;
    if (side !== 'left' && side !== 'right') continue;
    const h = hands[side] = pair[side], pad = source.gamepad,
      aim = frame.getPose(source.targetRaySpace, space),
      grip = source.gripSpace ? frame.getPose(source.gripSpace, space) : aim;
    h.seen = !!grip;
    if (grip) read(h, grip.transform);
    if (aim || grip) read(h.aim, (aim ?? grip).transform);
    h.motor = pad?.hapticActuators?.[0];
    const axes = pad?.axes, i = axes?.length >= 4 ? 2 : 0;
    h.stick.x = axes?.[i] ?? 0;
    h.stick.y = axes?.[i + 1] ?? 0;
    const b = pad?.buttons, d = h.down;
    d.trigger = b?.[0]?.value ?? 0;
    d.grip = b?.[1]?.value ?? 0;
    d.stick = b?.[3]?.value ?? 0;
    d.a = b?.[4]?.value ?? 0;
    d.b = b?.[5]?.value ?? 0;
  }
}

// The ordinary first-person ride can also be used to check the picture on its own.
function follow({ vr, play }) {
  const { first, behind, figure } = play, origin = new Vector3(), up = new Vector3(0, 1, 0);
  let heading;
  play.first = true;
  play.behind = false;
  figure.headless(true);
  return {
    recentre() { heading = null; },
    look() {
      if (heading == null) {
        const { x, z } = origin.set(0, 0, -1).applyQuaternion(vr.head.turn);
        heading = Math.atan2(x, -z);
        origin.copy(vr.head.at);
      }
      const { seat } = vr;
      seat.yaw = heading - (play.walking ? play.walker.yaw : play.rider.heading);
      seat.at.copy(origin).applyAxisAngle(up, seat.yaw).negate().add(figure.eye(play.cam.position));
    },
    end() {
      play.first = first;
      play.behind = behind;
      figure.headless(first);
      play.fresh = true;
      play.neck.fresh();
    },
  };
}
const ride = import.meta.glob('./body.js', { eager: true })['./body.js']?.ride ?? follow;

async function room(session) {
  try { return await session.requestReferenceSpace('local-floor'); }
  catch {
    // A seated headset may know only the point where the player put it on.
    const local = await session.requestReferenceSpace('local');
    return local.getOffsetReferenceSpace(new XRRigidTransform({ y: -1.62 }));
  }
}

const middle = list => Math.round(list.sort((a, b) => a - b)[list.length >> 1]);
const PATIENCE = 40000; // milliseconds for the programs of two eyes; then it goes on with whatever there is

/** told: gets what there is to say when it is over. */
function enter(game, hooks, session, space, screen, told) {
  const { ui, play, renderer, cam } = game, fromTitle = ui.mode === 'title',
    loop = renderer.getAnimationLoop(), auto = renderer.frameAutoUpdate,
    pace = game.speed && new Pace(SHARP[game.graphics.get('sharp')]),
    pair = { left: hand(), right: hand() };
  let last, request, riding, eyes, reset = false, ending = false, gone = false, placed = false, came = 0, asked = 0, begun = 0, pictures = 0, broken = 0, why = '', waits = false;
  const page = [], chip = []; // milliseconds of work in some of the pictures: so one sees afterwards which of the two was too slow
  const { device } = renderer.backend,
    // A piece of work the chip refuses is left out without a word, and with it the whole picture: black for ever, while the sound goes on.
    refused = e => { broken++; why ||= String(e.error?.message ?? e).split('\n')[0]; };
  device.addEventListener('uncapturederror', refused);
  const vr = game.vr = ui.headset = {
    on: true, ready: false, head: pose(), hands: { left: null, right: null }, seat: { at: new Vector3(), yaw: 0 }, parts: [], over: new Scene(),
    recentre() {
      if (last == null) reset = true;
      else riding.recentre();
    },
    end() {
      if (ending || !vr.on) return;
      ending = true;
      return session.end().catch(leave);
    },
    /** The chip is gone (src/main.js): out of the dark, and say so. A new page gets it back. */
    lost() {
      why ||= 'The graphics chip stopped';
      gone = true;
      session.end().catch(leave);
      told({ fault: why, lost: true }); // this stops the page, and throws to do so: last
      return true;
    },
  };
  // Window frames may stop completely, or continue at another rate. Advance three
  // once per headset frame, even when the desktop has pictures in between turned on.
  const lostOrigin = () => { reset = true; };
  session.addEventListener('end', leave, { once: true });
  space.addEventListener('reset', lostOrigin);
  renderer.setAnimationLoop(null);
  renderer.frameAutoUpdate = false;
  hooks.reset();
  if (fromTitle) {
    ui.titleLens = cam.fov;
    ui.see(true);
    ui.onPlace?.();
  }
  ui.show('ride');
  ui.el.inert = true;
  play.input.clear();
  riding = ride(game);
  eyes = vr.eyes = new Eyes(game, hooks, screen);
  if (pace) game.sharp(pace.share);
  function leave() {
    if (!vr.on) return;
    vr.on = false;
    if (gone) return; // nothing can be drawn any more
    device.removeEventListener('uncapturederror', refused);
    const fps = pictures > 20 ? (pictures - 1) * 1000 / (last - begun) : 0;
    told({ fault: why, fps, text: `${screen.name}, ${renderer.domElement.width} × ${renderer.domElement.height}, ${pictures} pictures` + (begun ? `, the first after ${((begun - came) / 1000).toFixed(1)} s` : ', none of the mountain') + (chip.length > 2 ? `; each took the page ${middle(page)} ms, the chip ${middle(chip)} ms` : '') });
    if (request != null) session.cancelAnimationFrame(request);
    space.removeEventListener('reset', lostOrigin);
    try {
      riding?.end();
      if (eyes) eyes.dispose();
      else screen.dispose();
    } finally {
      ui.el.inert = false;
      delete ui.headset;
      delete game.vr;
      hooks.reset();
      renderer.frameAutoUpdate = auto;
      renderer.setAnimationLoop(loop);
      play.paused = false;
      play.input.clear();
      play.update(0);
      ui.pause(); // keep the rider here, ready for Resume on the screen
    }
  }
  function draw(t, frame) {
    if (ending || !vr.on) return;
    try {
      const pose = frame.getViewerPose(space);
      if (!pose?.views.length || session.visibilityState !== 'visible') {
        last = undefined;
        // The system menu may still show the mountain behind it. Follow the head
        // while the ride is stopped. No controller input or catch-up on return.
        if (placed && pose?.views.length && session.visibilityState === 'visible-blurred') {
          renderer.updateFrame(0);
          eyes.draw(pose, vr.seat, t);
        }
      } else if (!vr.ready) {
        came ||= t;
        renderer.updateFrame(0);
        read(vr.head, pose.transform);
        const waited = t - came;
        if (!asked && waited > 250) { // the waiting picture is on the glass
          asked = t;
          controllers(vr.hands, frame, space, pair);
          for (const part of vr.parts) part.step(1 / 72, game);
          game.sim(1 / 72);
          riding.look?.();
          const go = () => { vr.ready = true; last = undefined; };
          eyes.prepare(pose, vr.seat, t).then(go, error => { console.warn('The pictures for both eyes are made one by one:', error); go(); });
        }
        if (asked && t - asked > PATIENCE) vr.ready = true;
        eyes.wait(pose, 1 - Math.exp(-waited / 9000));
      } else {
        const headset = 1000 / (session.frameRate || 72), elapsed = last == null ? headset : t - last,
          dt = Math.min(0.1, Math.max(0, elapsed / 1000));
        last = t;
        const started = performance.now();
        if (pace?.took(elapsed, { headset })) game.sharp(pace.share);
        renderer.updateFrame(dt);
        read(vr.head, pose.transform);
        controllers(vr.hands, frame, space, pair);
        if (reset) { reset = false; riding.recentre(); }
        for (const part of vr.parts) part.step(dt, game);
        if (ending || !vr.on) return;
        game.sim(dt, eyes.paints);
        if (ending || !vr.on) return;
        riding.look?.();
        placed = true;
        if (eyes.draw(pose, vr.seat, t)) begun ||= t, pictures++;
        if (pictures % 20 === 19 && !waits) {
          const sent = performance.now();
          page.push(sent - started);
          waits = true;
          device.queue.onSubmittedWorkDone().then(() => { waits = false; chip.push(performance.now() - sent); }, () => {});
        }
        if (pictures === 12) broken = 0;
        if (pictures > 12 && broken > 30) throw Error(why);
      }
      request = session.requestAnimationFrame(draw);
    } catch (error) {
      console.error('Headset picture failed', error);
      why ||= String(error?.message ?? error).split('\n')[0];
      vr.end();
    }
  }
  request = session.requestAnimationFrame(draw);
}

export function offer(game, hooks, gpu) {
  const { ui, cam, renderer } = game,
    button = Object.assign(document.createElement('button'), { id: 'vr', textContent: 'Enter VR' }),
    note = Object.assign(document.createElement('p'), { id: 'vrsays' });
  note.style.cssText = 'margin:0;max-width:22em;font-size:15px;line-height:1.4;white-space:pre-line';
  // Nobody can look over his shoulder in there. What went wrong stands here afterwards, and how fast it was in a headset by itself.
  const told = ({ fault, lost, fps, text }) => {
    if (lost) return opening.stop('VR was too much for this headset: its graphics chip stopped.', [['Play without VR', location.href]]);
    const slow = fps && fps < 40 ? 'By itself this headset is a small computer. With a PC on its cable (Link) the same button is much smoother.' : '';
    note.textContent = fault || worn || slow ? [fault ? 'VR stopped: ' + fault : fps ? `VR ran at ${Math.round(fps)} FPS.` : '', slow, text].filter(Boolean).join('\n') : '';
    if (note.textContent) button.after(note);
    else note.remove();
  };
  button.onclick = async () => {
    if (button.disabled || game.vr?.on) return;
    button.disabled = true;
    let session, screen;
    try {
      // requestSession needs the click itself. All imports are ready before the button appears.
      const optionalFeatures = gpu ? ['local-floor', 'webgpu'] : ['local-floor'];
      const pending = navigator.xr.requestSession('immersive-vr', { optionalFeatures });
      if (ui.mode === 'title') ui.onStart?.();
      session = await pending;
      let ended = false;
      session.addEventListener('end', () => ended = true, { once: true });
      const space = await room(session);
      if (ended) return;
      session.updateRenderState({ depthNear: cam.near, depthFar: cam.far });
      screen = display(renderer, session, gpu, worn ? 0.8 : 1);
      note.remove();
      enter(game, hooks, session, space, screen, told);
      button.textContent = 'Enter VR';
    } catch (error) {
      // A WebGPU session cannot switch to a WebGL layer. On a broken binding the
      // next press asks for a fresh session with just the WebGL presentation path.
      if (session?.enabledFeatures?.includes('webgpu') && !screen) gpu = false;
      if (!game.vr?.on) screen?.dispose();
      await session?.end().catch(() => {});
      button.textContent = 'Retry VR';
      if (error?.name !== 'NotAllowedError') told({ fault: String(error?.message ?? error).split('\n')[0] });
      console.warn('Could not enter VR', error);
    } finally {
      button.disabled = false;
    }
  };
  return yes => {
    if (!yes) button.remove(), note.remove();
    else if (!button.isConnected) ui.$('go').after(button);
  };
}
