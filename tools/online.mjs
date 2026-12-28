// Serves the built game to other machines: a phone, a laptop, a friend in the same private network. One process, nothing but node.
//   npx vite build && node tools/online.mjs [port 5290] [dist]
// A browser gives the graphics chip only to a safe address (https, or the machine itself). Over Tailscale, for your own devices only:
//   tailscale serve --bg --https=10443 http://127.0.0.1:5290      and to end it: tailscale serve --https=10443 off
// The maps travel packed if `node tools/data.mjs pack` was run before. What goes wrong on the other machine, and how many pictures a second it draws, comes back here: `told.log` beside the built game.
import { createServer } from 'node:http';
import { appendFileSync, createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
const port = +(process.argv[2] ?? 5290), dist = resolve(process.argv[3] ?? 'dist'), ROOTS = [dist, resolve('public')], LOG = join(dist, 'told.log'),
  KINDS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.wasm': 'application/wasm', '.m4a': 'audio/mp4', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.woff2': 'font/woff2' },
  small = new Map(); // text packed once, by its mark
/** Runs in the page before anything else of it. Only this server puts it there: the game itself sends nothing to anybody. */
const listen = () => {
  const said = new Map(), id = Math.random().toString(36).slice(2, 6),
    tell = (kind, what) => {
      const text = String(what).slice(0, 1500), n = (said.get(kind + text) ?? 0) + 1;
      said.set(kind + text, n);
      if (n < 4) navigator.sendBeacon('/told', JSON.stringify({ id, t: Math.round(performance.now()), kind, text }));
    };
  window.tell = tell;
  addEventListener('error', e => tell('error', `${e.message ?? e.target?.src} ${e.error?.stack ?? ''}`), true);
  addEventListener('unhandledrejection', e => tell('refused', e.reason?.stack ?? e.reason));
  for (const k of ['error', 'warn']) { const own = console[k]; console[k] = (...a) => (own.apply(console, a), tell(k, a.map(v => v?.stack ?? v?.message ?? v).join(' '))); }
  tell('here', `${navigator.userAgent} ${innerWidth}x${innerHeight}@${devicePixelRatio} memory ${navigator.deviceMemory} cores ${navigator.hardwareConcurrency} safe ${isSecureContext} chip ${!!navigator.gpu}`);
  navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' }).then(a => {
    if (!a) return tell('chip', 'none');
    const limits = {}; for (const k in a.limits) limits[k] = a.limits[k];
    tell('chip', JSON.stringify({ vendor: a.info?.vendor, kind: a.info?.architecture, name: a.info?.description, features: [...a.features] }));
    tell('limits', JSON.stringify(limits));
  }, e => tell('chip', e));
  let n = 0, worst = 0, last = 0, from = 0, shown = '';
  const beat = t => {
    if (last) worst = Math.max(worst, t - last);
    last = t; n++;
    if (t - from > 5000) {
      const g = window.game, c = g?.renderer?.domElement, now = document.querySelector('#load') ? 'loading' : (g?.ui?.mode ?? 'before');
      tell('fps', `${((n * 1000) / (t - from)).toFixed(0)} longest ${worst.toFixed(0)} ms, ${now}, level ${g?.graphics?.level}, ${c?.width}x${c?.height}, heap ${((performance.memory?.usedJSHeapSize ?? 0) / 1e6).toFixed(0)} MB, kmh ${((g?.play?.rider?.vel?.length?.() ?? 0) * 3.6).toFixed(0)}`);
      if (now !== shown) (shown = now), tell('screen', now);
      n = worst = 0; from = t;
    }
    requestAnimationFrame(beat);
  };
  requestAnimationFrame(beat);
  addEventListener('pagehide', () => tell('left', `after ${Math.round(performance.now() / 1000)} s`));
};
/** The same mark as vite gives, so that packed maps know their raw ones (tools/pack.mjs). */
const mark = s => `W/"${s.size}-${s.mtime.getTime()}"`,
  find = path => {
    const at = normalize(path).replace(/^(\.\.[/\\])+/, '');
    if (/(^|[/\\])\./.test(at)) return null;
    const all = /^[/\\]data[/\\](baked|packed)[/\\]/.test(at) ? [resolve('.' + at)] : ROOTS.map(r => join(r, at));
    return all.find(f => existsSync(f) && statSync(f).isFile()) ?? null;
  };
createServer((ask, answer) => {
  const path = decodeURIComponent(new URL(ask.url, 'http://x').pathname);
  if (ask.method === 'POST' && path === '/told') {
    let body = '';
    ask.on('data', d => body.length < 4000 && (body += d));
    return ask.on('end', () => { appendFileSync(LOG, `${new Date().toTimeString().slice(0, 8)} ${body.replaceAll('\n', ' ')}\n`); answer.writeHead(204).end(); });
  }
  if (ask.method !== 'GET' && ask.method !== 'HEAD') return answer.writeHead(405).end();
  const file = find(path.endsWith('/') ? path + 'index.html' : path);
  if (!file) return answer.writeHead(404, { 'content-type': 'text/plain' }).end('not here');
  const s = statSync(file), kind = KINDS[extname(file)] ?? 'application/octet-stream', etag = mark(s), text = /^text|json|svg/.test(kind), forever = file.startsWith(join(dist, 'assets')),
    head = { 'content-type': kind, etag, 'accept-ranges': 'bytes', 'cache-control': forever ? 'public, max-age=31536000, immutable' : 'no-cache', 'last-modified': s.mtime.toUTCString() };
  if (ask.headers['if-none-match'] === etag) return answer.writeHead(304, head).end();
  if (text && !ask.headers.range) {
    const packs = /gzip/.test(ask.headers['accept-encoding'] ?? ''), key = `${file} ${etag} ${packs}`;
    if (!small.has(key)) {
      let b = readFileSync(file);
      if (extname(file) === '.html') b = Buffer.from(b.toString().replace(/<meta charset="utf-8">/, m => `${m}<script>(${listen})()</script>`));
      small.set(key, packs ? gzipSync(b) : b);
    }
    const b = small.get(key);
    return answer.writeHead(200, { ...head, 'content-length': b.length, ...(packs ? { 'content-encoding': 'gzip' } : {}) }).end(ask.method === 'HEAD' ? undefined : b);
  }
  const part = /^bytes=(\d*)-(\d*)$/.exec(ask.headers.range ?? '');
  let from = 0, to = s.size - 1;
  if (part && (part[1] || part[2])) {
    if (part[1]) (from = +part[1]), (to = part[2] ? Math.min(+part[2], to) : to);
    else from = Math.max(0, s.size - part[2]);
    if (from > to) return answer.writeHead(416, { 'content-range': `bytes */${s.size}` }).end();
    answer.writeHead(206, { ...head, 'content-length': to - from + 1, 'content-range': `bytes ${from}-${to}/${s.size}` });
  } else answer.writeHead(200, { ...head, 'content-length': s.size });
  if (ask.method === 'HEAD' || !s.size) return answer.end();
  createReadStream(file, { start: from, end: to }).on('error', () => answer.destroy()).pipe(answer);
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}/  from ${dist}`));
