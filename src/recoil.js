// A spring that comes to rest at 0: `o[at]` is where it is, `o[by]` how fast it moves, `push` a blow of this moment. Worked out in one go it swings up without end when the
// pictures are slow (130 and 15: from 0.095 s a picture on), and the camera flew out of the world. So a long picture is taken in short pieces; a normal one is the plain sum.
const LONG = 1 / 30;
export function recoil(o, at, by, stiff, damp, dt, push = 0) {
  const n = Math.max(1, Math.ceil(dt / LONG - 1e-9)), h = dt / n;
  for (let i = 0; i < n; i++, push = 0) {
    o[by] += push - (o[at] * stiff + o[by] * damp) * h;
    o[at] += o[by] * h;
  }
}
