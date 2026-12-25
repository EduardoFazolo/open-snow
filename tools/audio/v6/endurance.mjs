// ALONE=1 bash tools/turn.sh node tools/audio/v6/endurance.mjs <port>
// Constant pressure makes repetition easier to expose than a changing ride.
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--disable-gpu', '--mute-audio'],
});
try {
  const page = await browser.newPage();
  await page.goto(`http://localhost:${process.argv[2]}/lab.html`);
  console.log(
    await page.evaluate(async () => {
      const { DrySnow } = await import('/src/sound/v6/dry.js');
      const rate = 48000,
        seconds = 600,
        span = 20;
      let seed = 634,
        elapsed = 0;
      const voice = new DrySnow(null, null, () => (seed = (seed * 16807) % 2147483647) / 2147483647);
      const s = { snowBands: [14, 16, 24] };
      // Render short batches. A single offline graph would keep 18,000
      // sources alive and charge the audio thread for future contacts.
      const samples = new Float32Array(seconds * rate);
      for (let offset = 0; offset < seconds; offset += span) {
        const ctx = new OfflineAudioContext(1, rate * (span + 1), rate);
        voice.ctx = ctx;
        voice.out = ctx.destination;
        const start = performance.now();
        for (let i = 0; i < span * 60; i++) voice.update(i / 60, s);
        elapsed += performance.now() - start;
        const data = (await ctx.startRendering()).getChannelData(0);
        const end = Math.min(data.length, samples.length - offset * rate);
        for (let j = 0; j < end; j++) samples[offset * rate + j] += data[j];
        voice.next -= span;
      }
      const msPerUpdate = elapsed / (seconds * 60);
      const blocks = new Set();
      const bins = new Float64Array(1000);
      const envelope = new Float64Array(seconds * 50);
      // Average 1 Hz power bins at 200..600 Hz, checking for a standing tone.
      for (let i = 0; i < seconds; i++) {
        const frame = samples.subarray(i * rate, (i + 1) * rate);
        blocks.add(frame.subarray(0, 64).join());
        for (let j = 0; j < rate; j++) envelope[i * 50 + Math.floor(j / 960)] += frame[j] ** 2;
        // Downsample with a box average. Inspect 200-600 Hz against nearby bins.
        const y = new Float64Array(2000);
        for (let j = 0; j < rate; j++) y[Math.floor(j / 24)] += frame[j];
        for (let k = 180; k <= 620; k++) {
          const c = 2 * Math.cos((2 * Math.PI * k) / y.length);
          let a = 0,
            b = 0;
          for (let j = 0; j < y.length; j++) {
            const v = y[j] + c * a - b;
            b = a;
            a = v;
          }
          bins[k] += a * a + b * b - c * a * b;
        }
      }
      let peak = 0;
      for (let k = 200; k <= 600; k++) {
        const near = bins.slice(k - 20, k + 21).sort()[20];
        peak = Math.max(peak, 10 * Math.log10(bins[k] / near));
      }
      // Look for repeated dynamics too, allowing non-integer-second loops.
      const mean = envelope.reduce((a, b) => a + b, 0) / envelope.length;
      const e = envelope.map(x => x - mean);
      const power = e.reduce((a, b) => a + b * b, 0) / e.length;
      let repeat = 0;
      for (let lag = 25; lag <= e.length / 2; lag++) {
        let r = 0;
        for (let i = lag; i < e.length; i++) r += e[i] * e[i - lag];
        repeat = Math.max(repeat, r / ((e.length - lag) * power));
      }
      return { msPerUpdate, repeat, uniqueSeconds: blocks.size, peakAboveLocalMedianDb: peak };
    }),
  );
} finally {
  await browser.close();
}
