// Which drawing programs are only made while he rides (each may hang the picture for 50 to 300 ms), and for what? Whatever is named here belongs into the list `hidden` in src/main.js.
//   bash tools/turn.sh node tools/check/late.mjs <port> ['&query'] [name=x:z:heading:km/h:seconds,...]
import puppeteer from '../chrome.mjs';
const [, , port, query = '', list = 'forest=-5045:-1709:250:60:9,larch=-4760:860:260:110:9,run=-4231:331:330:110:9,street=-6041:-305:199:20:5'] = process.argv;
const b = await puppeteer.launch({ headless: true, protocolTimeout: 200000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: 960, height: 600, deviceScaleFactor: 1 } });
try {
  const p = await b.newPage(); p.on('pageerror', e => console.log('ERR', String(e).slice(0, 300)));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/?test&hour=14.6&day=clear${query}`); await p.waitForFunction('window.game?.ready', { timeout: 90000 });
  for (const s of list.split(',')) {
    const [name, at] = s.split('='), [x, z, heading, kmh, long] = at.split(':').map(Number);
    const says = await p.evaluate(async o => {
      const g = game, P = g.play, u = g.renderer.backend.pipelineUtils, make = u.createRenderPipeline, dev = g.renderer.backend.device, out = [], tick = () => new Promise(requestAnimationFrame);
      const who = r => { const names = []; for (let q = r.object; q; q = q.parent) names.push(q.name || q.type); return `${names.join(' < ')} | ${r.geometry?.attributes?.position?.count ?? '?'} corners (${Object.keys(r.geometry?.attributes ?? {})}), child ${r.object.parent?.children.indexOf(r.object)}, ${r.object.count ?? ''} times, material ${r.material.name || r.material.type} ${r.material.id}, for ${r.camera?.type ?? '?'} ${r.camera?.name ?? ''}, target ${g.renderer.getRenderTarget()?.texture?.name ?? 'screen'}`; };
      const owner = o => { const seen = new Set([g]), row = [[g, 'game'], [globalThis.newSnow, 'newSnow']]; for (let i = 0; i < row.length && i < 60000; i++) { const [v, n] = row[i]; for (const k of Object.keys(v ?? {})) { let w; try { w = v[k]; } catch { continue; } if (w === o) return `${n}.${k}`; if (w && typeof w === 'object' && !seen.has(w) && !ArrayBuffer.isView(w) && n.split('.').length < 6) { seen.add(w); row.push([w, `${n}.${k}`]); } } } return '?'; };
      let T = 0; const kernel = u.createComputePipeline; u.createComputePipeline = function (r, ...a) { out.push({ t: T, who: `compute, ${owner(r.computeNode ?? r.computeProgram)} ${JSON.stringify(Object.keys(r)).slice(0, 80)}` }); return kernel.call(this, r, ...a); }; u.createRenderPipeline = function (r, ...a) { const t = performance.now(); const v = make.call(this, r, ...a); out.push({ t: T, ms: performance.now() - t, who: `${owner(r.object)}: ${who(r)}` }); return v; };
      g.ui.show('ride'); P.manual = true; P.start(o.x, o.z, (o.heading * Math.PI) / 180, o.kmh / 3.6);
      const slow = [];
      for (let i = 0; i < o.long * 60; i++) { T = i / 60; await tick(); g.sim(1 / 60); const n = out.length, t = performance.now(); g.frame(); if (out.length > n) { await dev.queue.onSubmittedWorkDone(); slow.push(`${T.toFixed(2)} s: ${(performance.now() - t).toFixed(0)} ms for ${out.length - n}`); } else if (i % 30 === 0) await dev.queue.onSubmittedWorkDone(); }
      u.createRenderPipeline = make; u.createComputePipeline = kernel; return { slow, out: out.map(e => `${e.t.toFixed(2)} s ${e.who}`), at: P.at.toArray().map(v => +v.toFixed(0)) };
    }, { x, z, heading, kmh, long });
    console.log(`${name}: ${says.out.length} made late; ${says.slow.join('; ')}; ends at ${says.at}`); for (const l of says.out) console.log('   ', l);
  }
} finally { await b.close(); }
