// How long does a start take, and on what? The page as a player opens it, twice in the same browser profile, the browser closed in between: first visit, second visit.
//   ALONE=1 bash tools/turn.sh node tools/check/start.mjs <port>                 from this computer, a minute
//   ALONE=1 bash tools/turn.sh node tools/check/start.mjs <port> line            over a line of 100 Mbit/s with 20 ms, maps packed (node tools/data.mjs pack)
//   TRACE=1: every quarter of a second, how much the page was busy and how many programs and files were on their way
//   VISITS=4: more visits. QUERY='&warm=0': anything for the address. PROFILE=1: also what the page worked on, by part of the start (PROFILE=30: down to 30 ms)
// Every row is a stretch of the clock from opening the page (from, to, in seconds); they overlap. `busy`: the page itself stood still, in pieces over 50 ms.
import puppeteer from '../chrome.mjs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const [, , port, what] = process.argv,
  { VISITS = 2, QUERY = '', PROFILE } = process.env,
  dir = mkdtempSync(join(tmpdir(), 'open-snow-start-')),
  url = `http://localhost:${port}/?day=clear${what === 'line' ? '&packed=1' : ''}${QUERY}`;

/** Runs in the page before anything else and only looks on. */
function listen() {
  const S = (window.S = { parts: [], did: {}, busy: [], made: [], end: 0 }),
    now = () => performance.now(),
    did = (name, from, to, bytes = 0) => {
      const d = (S.did[name] ??= { from, to, n: 0, ms: 0, bytes: 0 });
      if (/side/.test(name)) S.made.push([from, to]);
      Object.assign(d, { from: Math.min(d.from, from), to: Math.max(d.to, to), n: d.n + 1, ms: d.ms + to - from, bytes: d.bytes + bytes });
    },
    timed = (P, k, name, size = () => 0) => {
      const f = P[k];
      P[k] = function (...a) {
        const from = now(), r = f.apply(this, a), done = () => did(name, from, now(), size(a));
        r?.then ? r.then(done, done) : done();
        return r;
      };
    };
  performance.setResourceTimingBufferSize(5000);
  new PerformanceObserver(l => S.busy.push(...l.getEntries().map(e => [e.startTime, e.duration]))).observe({ type: 'longtask', buffered: true });
  // The loading screen is told how far the start is (src/opening/opening.js)
  const post = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (m, ...a) {
    if (m?.part) S.parts.push(now());
    if (m?.over) S.end = now();
    return post.call(this, m, ...a);
  };
  const D = GPUDevice.prototype, Q = GPUQueue.prototype;
  timed(Q, 'writeTexture', 'uploads', a => a[1].byteLength);
  timed(Q, 'writeBuffer', 'uploads', a => a[4] ?? a[2].byteLength);
  timed(Q, 'copyExternalImageToTexture', 'uploads of pictures');
  for (const k of ['Render', 'Compute']) {
    timed(D, `create${k}PipelineAsync`, 'programs side by side');
    timed(D, `create${k}Pipeline`, 'programs one by one');
  }
  timed(D, 'createShaderModule', 'programs read');
}

const s = ms => (ms / 1000).toFixed(2).padStart(6);
try {
  for (let visit = 1; visit <= +VISITS; visit++) {
    const b = await puppeteer.launch({ headless: true, userDataDir: dir, protocolTimeout: 300000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: 1280, height: 800, deviceScaleFactor: 1 } });
    try {
      const p = await b.newPage(), cdp = await p.createCDPSession();
      p.on('pageerror', e => { console.log('ERR', String(e.stack ?? e).slice(0, 300)); if (/SyntaxError/.test(e)) process.exit(1); });
      p.on('console', m => /warn|error/.test(m.type()) && !/TSL|powerPreference|Compilation log|AttributeNode/.test(m.text()) && console.log('  says:', m.text().slice(0, 200)));
      await p.evaluateOnNewDocument(listen);
      if (what === 'line') {
        await cdp.send('Network.enable');
        await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 20, downloadThroughput: 12.5e6, uploadThroughput: 2.5e6 });
      }
      if (PROFILE) {
        await cdp.send('Profiler.enable');
        await cdp.send('Profiler.setSamplingInterval', { interval: 1000 });
        await cdp.send('Profiler.start');
      }
      await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 200000 });
      await p.waitForFunction('S.end', { timeout: 100000, polling: 100 });
      const profile = PROFILE && (await cdp.send('Profiler.stop')).profile,
        r = await p.evaluate(async () => {
          const files = performance.getEntriesByType('resource').map(e => ({ name: e.name, from: e.startTime, to: e.responseEnd, bytes: e.transferSize })),
            kept = await navigator.storage.estimate();
          return { ...S, origin: performance.timeOrigin, now: performance.now(), files, kept: kept.usage, heap: performance.memory?.usedJSHeapSize };
        });
      const names = ['code', 'maps', 'world', 'snow', 'calm'], ends = [...r.parts, r.end];
      console.log(`\nvisit ${visit}: ${s(r.end).trim()} s, ${(r.kept / 1e6).toFixed(0)} MB kept by the browser for the page`);
      ends.forEach((to, i) => {
        const from = i ? ends[i - 1] : 0, busy = r.busy.reduce((a, [t, ms]) => a + Math.max(0, Math.min(t + ms, to) - Math.max(t, from)), 0);
        console.log(`  ${names[i].padEnd(24)}${s(from)} ${s(to)}   busy ${s(busy)}`);
      });
      const files = (name, list) => list.length && console.log(`  ${name.padEnd(24)}${s(Math.min(...list.map(f => f.from)))} ${s(Math.max(...list.map(f => f.to)))}   ${list.length} files, ${(list.reduce((a, f) => a + f.bytes, 0) / 1e6).toFixed(1)} MB over the line`);
      const early = r.files.filter(f => f.from < r.end), map = f => /\/data\//.test(f.name) && !/walls\d/.test(f.name), code = f => /\.m?js(\?|$)|\/@/.test(f.name);
      files('download: maps', early.filter(map));
      files('download: code', early.filter(code));
      files('download: all else', early.filter(f => !map(f) && !code(f)));
      for (const [k, d] of Object.entries(r.did)) console.log(`  ${k.padEnd(24)}${s(d.from)} ${s(d.to)}   ${d.n} times${d.bytes ? `, ${(d.bytes / 1e6).toFixed(0)} MB` : ''}${/side/.test(k) ? '' : `, ${s(d.ms).trim()} s in all`}`);
      if (process.env.TRACE)
        for (let t = 0; t < r.end; t += 250) {
          const on = l => l.filter(([a, b]) => a < t + 250 && b > t).length, busy = r.busy.reduce((a, [f, ms]) => a + Math.max(0, Math.min(f + ms, t + 250) - Math.max(f, t)), 0);
          console.log(`  ${s(t)}  busy ${'#'.repeat(Math.round(busy / 25)).padEnd(10)}  programs ${String(on(r.made)).padStart(3)}  files ${String(on(r.files.map(f => [f.from, f.to]))).padStart(3)}  ${names.filter((_, i) => (i ? ends[i - 1] : 0) >= t && (i ? ends[i - 1] : 0) < t + 250)}`);
        }
      if (profile) {
        const node = new Map(profile.nodes.map(n => [n.id, n])), up = new Map(profile.nodes.flatMap(n => (n.children ?? []).map(c => [c, n.id]))), say = f => `${f.functionName || '?'} ${f.url.split('/').slice(-2).join('/').split('?')[0]}:${f.lineNumber + 1}`, zero = profile.endTime / 1000 - r.now; // the page's own clock in the profile, to a few ms
        let t = profile.startTime / 1000;
        const tops = names.map(() => new Map()), wholes = names.map(() => ({ in: new Map() }));
        profile.samples.forEach((id, i) => {
          t += profile.timeDeltas[i] / 1000;
          const at = ends.findIndex(e => t - zero < e), f = node.get(id).callFrame;
          if (at < 0 || /^\((idle|program)\)$/.test(f.functionName)) return;
          const way = [];
          for (let q = id; q; q = up.get(q)) way.unshift(say(node.get(q).callFrame));
          let w = wholes[at];
          for (const k of way.slice(1)) {
            if (!w.in.has(k)) w.in.set(k, { ms: 0, in: new Map() });
            (w = w.in.get(k)).ms += profile.timeDeltas[i] / 1000;
          }
          const k = say(f);
          tops[at].set(k, (tops[at].get(k) ?? 0) + profile.timeDeltas[i] / 1000);
        });
        tops.forEach((m, i) => {
          console.log(`  -- ${names[i]}`);
          const tree = (t, deep) => {
            for (const [k, v] of [...t.in].sort((a, b) => b[1].ms - a[1].ms)) if (v.ms > (PROFILE > 1 ? +PROFILE : 100)) console.log(`     ${v.ms.toFixed(0).padStart(5)} ms  ${'  '.repeat(deep)}${k}`), tree(v, deep + 1);
          };
          tree(wholes[i], 0);
          console.log('     the single functions, without what they call');
          for (const [k, ms] of [...m].sort((a, b) => b[1] - a[1]).slice(0, 22)) if (ms > 15) console.log(`     ${ms.toFixed(0).padStart(5)} ms  ${k}`);
        });
      }
    } finally {
      await b.close();
    }
  }
} finally {
  rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
}
