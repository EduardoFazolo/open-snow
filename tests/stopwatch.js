// How much slower than a quiet Mac this computer is at this moment: other programs may have most of it, and a stopwatch would blame the game for that.
// Take one `lap()` beside every measurement; `slow()` is then 1 on a quiet Mac, 3 when everything takes three times as long. Never below 1.
const QUIET = 0.34, a = new Float64Array(8192).map((_, i) => i * 0.37); // ms a lap takes on the quiet M3 Pro
export class Stopwatch {
  laps = [];
  lap() {
    const from = performance.now();
    let s = 0;
    for (let k = 0; k < 40; k++) for (let i = 0; i < 8192; i++) s += a[i] * a[(i * 7 + k) & 8191];
    this.laps.push(performance.now() - from + (s === 1 ? 1 : 0));
  }
  /** Without a number the mean, for sums; with one the lap at that place from the quickest, for whoever keeps his own quickest ones. */
  slow(nth) {
    const l = this.laps, x = nth === undefined ? l.reduce((p, q) => p + q, 0) / l.length : [...l].sort((p, q) => p - q)[nth];
    return Math.max(1, x / QUIET);
  }
}
