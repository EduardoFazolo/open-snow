// Where a hand points, to be seen: a thin beam from the glove to the sheet, or out into the air when it points beside it. It lies over the finished picture of each eye like the sheets (sign.js), as sharp as the glass.
import { Mesh, MeshBasicNodeMaterial, PlaneGeometry, Quaternion, Vector3 } from 'three/webgpu';
import { cameraPosition, mix, positionGeometry, smoothstep, varying, vec3, vec4 } from 'three/tsl';
import { uniform } from '../shared.js';

const FREE = 2.4, STARTS = 0.045, // metres: how long it is in the air, and how far before the hand it begins
  Y = new Vector3(0, 1, 0), turn = new Quaternion(), from = new Vector3(), to = new Vector3(), way = new Vector3();

/** A hand held out trembles, and pulling a trigger jerks it. Slow movements are calmed, quick ones come through at once (the "1 euro" filter), and while the finger goes down it is held firmer still. */
export class Steady {
  aim = { at: new Vector3(), turn: new Quaternion() };
  seen = false;
  stick = null;
  down = null;
  step(dt, hand) {
    const { aim } = this, now = hand?.seen && hand.aim;
    if (!now) return (this.seen = false), null;
    const { trigger = 0 } = hand.down, fresh = !this.seen || !(dt > 0), finger = trigger > 0.08 && trigger < 0.6 ? 0.4 : 1,
      calm = (least, speed) => (fresh ? 1 : 1 - Math.exp(-2 * Math.PI * dt * finger * (least + speed)));
    const swings = fresh ? 0 : aim.turn.angleTo(now.turn) / dt, moves = fresh ? 0 : aim.at.distanceTo(now.at) / dt;
    aim.turn.slerp(now.turn, calm(1.6, 5 * swings));
    aim.at.lerp(now.at, calm(2.2, 14 * moves));
    this.seen = true;
    this.stick = hand.stick;
    this.down = hand.down;
    return this;
  }
}

export class Beam {
  constructor(game) {
    this.game = game;
    this.to = uniform(new Vector3(0, 0, -1)); // seen from the hand, so that the numbers stay small
    this.end = uniform(1); // 1: it ends on a sheet. 0: it fades away in the air
    this.glow = uniform(0); // the trigger is down
    const m = new MeshBasicNodeMaterial({ transparent: true, fog: false, depthWrite: false, depthTest: false, side: 2, forceSinglePass: true }),
      mesh = (this.mesh = new Mesh(new PlaneGeometry(1, 1, 1, 16), m)), along = positionGeometry.y.add(0.5), across = varying(positionGeometry.x.mul(2)), t = varying(along),
      at = this.to.mul(along), eye = cameraPosition.sub(uniform(mesh.position)), out = eye.sub(at), side = out.cross(this.to).normalize();
    // As wide for the eye at its far end as at its near one. Dark at its edges: orange alone is lost on sunlit snow.
    m.positionNode = at.add(side.mul(positionGeometry.x).mul(out.length().mul(0.0125)));
    const r = across.abs();
    m.colorNode = vec4(
      mix(mix(vec3(1, 0.86, 0.66), vec3(0.99, 0.35, 0.07), smoothstep(this.glow.mul(0.3), this.glow.mul(0.3).add(0.3), r)), vec3(0.06), smoothstep(0.5, 0.64, r)),
      smoothstep(0.42, 1, r).oneMinus().mul(smoothstep(0, 0.05, t)).mul(mix(smoothstep(0.25, 1, t).oneMinus(), 1, this.end)).mul(0.92),
    );
    mesh.renderOrder = 10001;
    mesh.frustumCulled = false;
    mesh.visible = false;
    game.vr.over.add(mesh);
  }
  /** hand: as `Steady` gives it, or none. far: metres to what it meets, 0: nothing. */
  show(hand, far) {
    const { mesh } = this, { seat } = this.game.vr;
    if (!(mesh.visible = !!hand)) return;
    way.set(0, 0, -1).applyQuaternion(hand.aim.turn);
    from.copy(hand.aim.at).addScaledVector(way, STARTS);
    to.copy(way).multiplyScalar(Math.max((far || FREE) - STARTS, 0.01));
    turn.setFromAxisAngle(Y, seat.yaw);
    mesh.position.copy(from).applyQuaternion(turn).add(seat.at);
    this.to.value.copy(to).applyQuaternion(turn);
    this.end.value = +!!far;
    this.glow.value = +(hand.down.trigger > 0.5);
  }
  hide() {
    this.mesh.visible = false;
  }
  close() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
