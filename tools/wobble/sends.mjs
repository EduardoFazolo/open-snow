// How often does one picture go to the graphics chip? Counts, for each picture: sendings (submit), what is written between them, drawing and computing passes, and who sends.
//   bash tools/turn.sh node tools/wobble/sends.mjs <port> ['&query'] [x:z:heading:hour:km/h]
import puppeteer from '../chrome.mjs';
const [, , port, query = '', seat = '-4700:900:270:13:60'] = process.argv;
const b = await puppeteer.launch({ headless: true, protocolTimeout: 100000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: 1512, height: 860, deviceScaleFactor: 2 } });
try {
  const p = await b.newPage(); p.on('pageerror', e => console.log('ERR', String(e).slice(0, 300)));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/?test&scale=0.77&day=clear${query}`); await p.waitForFunction('window.game?.ready', { timeout: 80000 });
  const r = await p.evaluate(async ([x, z, h, hour, kmh]) => {
    const g = game, P = g.play, R = P.rider, d = g.renderer.backend.device, q = d.queue, wait = () => new Promise(requestAnimationFrame), log = []; let on = false;
    g.ui.show('ride'); P.manual = true; g.setHour(hour); P.start(x, z, (h * Math.PI) / 180, kmh / 3.6);
    const go = async () => { await wait(); const l = R.vel.length(); if (l > 0.5) R.vel.multiplyScalar(kmh / 3.6 / l); g.sim(1 / 60); g.frame(); await q.onSubmittedWorkDone(); };
    for (let i = 0; i < 60; i++) await go();
    const who = () => (new Error().stack.split('\n').slice(3).find(s => !/three|Queue/.test(s)) ?? '').trim().replace(/https?:\/\/[^/]+/, '').slice(0, 90);
    const submit = q.submit.bind(q), write = q.writeBuffer.bind(q), tex = q.writeTexture.bind(q), enc = d.createCommandEncoder.bind(d);
    q.submit = a => { if (on) log.push(['send', a.map(c => c.what ?? '?').join(' + ') || 'nothing', who()]); return submit(a); };
    q.writeBuffer = (...a) => { if (on) log.push(['write', a[0].label || a[0].size, a[4] ?? a[2].byteLength]); return write(...a); };
    q.writeTexture = (...a) => { if (on) log.push(['picture', '', '']); return tex(...a); };
    d.createCommandEncoder = o => { const e = enc(o), what = [], draw = e.beginRenderPass.bind(e), work = e.beginComputePass.bind(e), end = e.finish.bind(e); e.beginRenderPass = o => (what.push('draw'), draw(o)); e.beginComputePass = o => (what.push('compute'), work(o)); e.finish = o => { const c = end(o); c.what = what.join(',') || 'copy'; return c; }; return e; };
    const out = [];
    for (let i = 0; i < 8; i++) { log.length = 0; on = true; await go(); on = false; out.push(log.map(l => [...l])); }
    return out;
  }, seat.split(':').map(Number));
  for (const l of r) console.log(`${l.filter(q => q[0] === 'send').length} sendings, ${l.filter(q => q[0] === 'write').length} writes (${(l.filter(q => q[0] === 'write').reduce((a, q) => a + q[2], 0) / 1024).toFixed(0)} KB), ${l.filter(q => q[0] === 'picture').length} pictures`);
  let w = 0; for (const q of r.at(-1)) if (q[0] === 'send') { console.log(`   ${String(w).padStart(4)} writes, then ${q[1].slice(0, 60).padEnd(60)} ${q[2]}`); w = 0; } else w++;
} finally { await Promise.race([b.close(), new Promise(done => setTimeout(done, 5000))]); }
process.exit(0);
