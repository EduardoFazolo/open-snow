import { Matrix4, Quaternion, Vector3 } from 'three';
import { Rider } from './rider.js';
import { Figure } from './figure.js';
/** Behind the loading screen somebody nobody sees rides, turns, stops hard, jumps, lands and falls. The browser learns this code before he needs it: his first landing held the picture up by 20 ms, the second one did not. */
export function rehearse(ground, { x, z }) {
  const r = new Rider(ground), figure = new Figure(true), q = new Quaternion(), nose = new Vector3(), side = new Vector3(), m = new Matrix4(), dt = 1 / 60;
  let time = 0;
  const go = (long, input) => {
    Object.assign(r.input, { steer: 0, tuck: 0, brake: 0, jump: false }, input);
    for (let t = 0; t < long; t += dt) {
      r.step(dt / 2);
      r.step(dt / 2);
      r.crash = 0;
      r.nose(nose);
      q.setFromRotationMatrix(m.makeBasis(side.crossVectors(nose, r.normal), r.normal, nose.negate()));
      figure.update(r, r.pos, q, dt, (time += dt));
    }
  };
  for (const steer of [1, -1]) {
    r.place(x, z, 0, 14);
    go(0.5, { tuck: 1, steer });
    go(0.3, { jump: true });
    go(1);
    go(0.5, { brake: 1, steer });
  }
  figure.fall({ cause: 'edge', vel: new Vector3(4, 0, 4) });
  go(0.5);
  return figure;
}
