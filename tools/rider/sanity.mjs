// Resample each complete stride separately so averaging can't hide a bad plant.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const measure = fileURLToPath(new URL('./compare.mjs', import.meta.url));
const range = a => Math.max(...a) - Math.min(...a);
const jump = a => Math.max(...a.slice(1).map((v, i) => Math.abs(v - a[i])));
function check(label, cycles) {
  const stats = cycles.map(c => ({
    contact: c.knee[0],
    loading: Math.max(...c.knee.slice(5, 23)),
    stance: Math.min(...c.knee.slice(25, 46)),
    swing: Math.max(...c.knee.slice(60, 86)),
    hip: range(c.hip),
    vertical: range(c.vertical),
    verticalStep: jump(c.vertical),
    angularStep: Math.max(
      ...Object.keys(c)
        .filter(k => !['scale', 'vertical', 'lateral'].includes(k))
        .map(k => jump(c[k])),
    ),
  }));
  assert(stats.length);
  const limits = { angularStep: [0, 6], vertical: [35, 56], verticalStep: [0, 5] };
  Object.assign(limits, { contact: [0, 10], loading: [12, 24], stance: [0, 10], swing: [55, 73], hip: [33, 50] });
  console.log(label, stats.length, 'cycles');
  for (const key in stats[0]) {
    const values = stats.map(v => v[key]),
      lo = Math.min(...values),
      hi = Math.max(...values);
    console.log(key, lo.toFixed(2), hi.toFixed(2));
    if (limits[key]) assert(lo >= limits[key][0] && hi <= limits[key][1], key);
  }
}
function resample(frames) {
  let n = 0;
  const x = frames.map(({ phase }, i) => {
    if (i && phase < frames[i - 1].phase) n++;
    return phase + n;
  });
  const result = [];
  let j = 1;
  for (let start = Math.ceil(x[0]); start + 1 <= x.at(-1); start++) {
    const c = {};
    for (let i = 0; i <= 100; i++) {
      const p = start + i / 100;
      while (x[j] < p) j++;
      const t = (p - x[j - 1]) / (x[j] - x[j - 1]);
      for (const k in frames[j].pose) {
        // Measure bob relative to the slowly changing boot sink in powder.
        const value = f => f.pose[k] + (k === 'vertical' ? 1000 * (f.sink || 0) : 0);
        (c[k] ??= []).push((1 - t) * value(frames[j - 1]) + t * value(frames[j]));
      }
    }
    result.push(c);
  }
  return result;
}
for (const powder of [false, true]) {
  const { frames, samples } = JSON.parse(execFileSync(process.execPath, [measure, ...(powder ? ['--powder'] : [])]));
  if (!powder) check('Reference', resample([...samples, samples[0]].map((pose, i) => ({ phase: i / samples.length, pose }))));
  check(powder ? 'Powder' : 'Firm', resample(frames));
}
