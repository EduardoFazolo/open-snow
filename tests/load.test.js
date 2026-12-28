import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { loader, part, pause, SAME } from '../src/load.js';

const FILE = Uint8Array.from({ length: 300000 }, (_, i) => (i * 7 + (i >> 8)) & 255),
  OTHER = FILE.map(v => v ^ 255);

/** A real server. answers: one function per request, the last one stays. Each gets (req, res, send) and send(file, { etag, range, cut, ...headers }). */
async function serve(answers, run, options = {}) {
  const asked = [],
    waits = [],
    told = [];
  let bytes = 0;
  const server = createServer((req, res) => {
    asked.push({ range: req.headers.range, ifRange: req.headers['if-range'] });
    const send = (file, { etag = '"a"', range = true, cut = Infinity, status, headers = {} } = {}) => {
      const from = range && req.headers.range ? +req.headers.range.match(/=(\d+)/)[1] : 0,
        body = file.subarray(from, from + cut);
      res.writeHead(status ?? (from ? 206 : 200), {
        'content-length': file.length - from,
        ...(etag && { etag }),
        ...(from && { 'content-range': `bytes ${from}-${file.length - 1}/${file.length}` }),
        ...headers,
      });
      bytes += body.length;
      if (cut < file.length - from) res.write(body, () => setTimeout(() => res.destroy(), 30));
      else res.end(body);
    };
    answers[Math.min(asked.length, answers.length) - 1](req, res, send);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/map`,
    warn = console.warn;
  console.warn = () => {};
  try {
    const load = loader({ wait: async ms => void waits.push(ms), tell: v => told.push(v), ...options });
    await run({ url, load, asked, waits, told, sent: () => bytes });
  } finally {
    console.warn = warn;
    server.closeAllConnections();
    server.close();
  }
}
const same = (b, file = FILE) => assert.ok(Buffer.from(b).equals(Buffer.from(file)));
const refuse = (req, res) => res.destroy(),
  busy = (req, res) => res.writeHead(503).end('try again'),
  whole = (req, res, send) => send(FILE);

test('a good connection: one request, no pause, no message', () =>
  serve([whole], async ({ url, load, asked, waits, told }) => {
    same(await load(url));
    assert.deepEqual([asked.length, waits, told], [1, [], []]);
  }));

test('refused and 503: tried again with growing pauses, the player is told once and then no longer', () =>
  serve([refuse, busy, busy, refuse, busy, busy, busy, whole], async ({ url, load, waits, told }) => {
    same(await load(url));
    assert.deepEqual(waits, [500, 1000, 2000, 4000, 5000, 5000, 5000]);
    assert.deepEqual(told, [true, false]);
  }));

test('a cut file goes on from the bytes that are here', () =>
  serve([(q, s, send) => send(FILE, { cut: 270000 }), whole], async ({ url, load, asked, sent }) => {
    same(await load(url));
    assert.equal(asked[1].range, 'bytes=270000-');
    assert.equal(asked[1].ifRange, '"a"');
    assert.equal(sent(), FILE.length);
  }));

test('a weak mark is never sent as If-Range, but still checked', () =>
  serve([(q, s, send) => send(FILE, { cut: 1000, etag: 'W/"a"' }), (q, s, send) => send(FILE, { etag: 'W/"a"' })], async ({ url, load, asked }) => {
    same(await load(url));
    assert.deepEqual(asked[1], { range: 'bytes=1000-', ifRange: undefined });
  }));

test('the file changed in between: never two halves of different files', async () => {
  const cut = (q, s, send) => send(FILE, { cut: 1000 });
  // a server that keeps to If-Range sends the new file from the start
  await serve([cut, (q, s, send) => send(OTHER, { etag: '"b"', range: false })], async ({ url, load }) => same(await load(url), OTHER));
  // one that does not sends the rest of the new file
  await serve([cut, (q, s, send) => send(OTHER, { etag: '"b"' })], async ({ url, load, asked }) => {
    same(await load(url), OTHER);
    assert.deepEqual(asked.map(a => a.range), [undefined, 'bytes=1000-', undefined]);
  });
  // shorter than what is here
  const short = OTHER.subarray(0, 500);
  await serve([cut, (q, s) => s.writeHead(416).end(), (q, s, send) => send(short, { etag: '"b"' })], async ({ url, load }) => same(await load(url), short));
});

test('without Range, or without any mark of its version, it starts again and is still right', async () => {
  await serve([(q, s, send) => send(FILE, { cut: 1000 }), (q, s, send) => send(FILE, { range: false })], async ({ url, load }) => same(await load(url)));
  await serve([(q, s, send) => send(FILE, { cut: 1000, etag: null }), (q, s, send) => send(FILE, { etag: null })], async ({ url, load, asked }) => {
    same(await load(url));
    assert.equal(asked[1].range, undefined);
  });
});

test('cut at the same place again and again, without Range: that is no progress, so the player is told', () =>
  serve([...Array(4).fill((q, s, send) => send(FILE, { range: false, cut: 1000 })), whole], async ({ url, load, waits, told }) => {
    same(await load(url));
    assert.deepEqual(waits, [500, 1000, 2000, 4000]);
    assert.deepEqual(told, [true, false]);
  }));

test('a server that does not say how long the file is', () =>
  serve([(q, s) => (s.write(FILE.subarray(0, 1000)), setTimeout(() => s.destroy(), 30)), (q, s) => (s.write(FILE.subarray(0, 1000)), s.end(FILE.subarray(1000)))], async ({ url, load, asked }) => {
    same(await load(url));
    assert.equal(asked[1].range, undefined);
  }));

test('an error page is never taken for a map', () =>
  serve([(q, s) => s.writeHead(200, { 'content-type': 'text/html' }).end('<h1>oops</h1>'), whole], async ({ url, load }) => same(await load(url))));

test('files the game can do without: missing ones at once, broken ones after a while', async () => {
  const optional = { optional: true };
  await serve([(q, s) => s.writeHead(404).end()], async ({ url, load, asked }) => assert.deepEqual([await load(url, optional), asked.length], [null, 1]));
  await serve([(q, s) => s.writeHead(200, { 'content-type': 'text/html' }).end('<p>')], async ({ url, load, asked }) => assert.deepEqual([await load(url, optional), asked.length], [null, 1]));
  await serve([busy], async ({ url, load, asked, told }) => assert.deepEqual([await load(url, optional), asked.length, told], [null, 8, [true, false]]));
});

test('a connection that says nothing any more is given up, a file that waits while others arrive is not', async () => {
  await serve([(q, s) => (s.writeHead(200, { 'content-length': FILE.length, etag: '"a"' }), s.write(FILE.subarray(0, 1000))), whole], async ({ url, load, asked }) => {
    same(await load(url));
    assert.equal(asked[1].range, 'bytes=1000-');
  }, { silence: 200 });
  // the first answers late, the second drips all the while
  const late = (q, s, send) => setTimeout(() => send(FILE), 700),
    drip = (q, s) => {
      s.writeHead(200, { 'content-length': 40 });
      let n = 0;
      const t = setInterval(() => (++n < 40 ? s.write('x') : (clearInterval(t), s.end('x'))), 25);
    };
  await serve([late, drip], async ({ url, load, asked }) => {
    await Promise.all([load(url), load(url)]);
    assert.equal(asked.length, 2);
  }, { silence: 200 });
});

test('a piece of a file is exactly that piece or an error', async () => {
  const headers = { 'content-range': 'x' };
  await serve([(q, s) => s.writeHead(206, headers).end(FILE.subarray(10, 20))], async ({ url }) => same(await part(url)(10, 20), FILE.subarray(10, 20)));
  await serve([(q, s, send) => send(FILE, { range: false })], async ({ url }) => same(await part(url)(10, 20), FILE.subarray(10, 20)));
  for (const bad of [busy, refuse, (q, s) => s.writeHead(206, headers).end('abc'), (q, s) => s.writeHead(200, { 'content-type': 'text/html' }).end('<h1>a long page</h1>')])
    await serve([bad], async ({ url }) => assert.rejects(part(url)(10, 20)));
});

test('bytes handed on as they come: whole, in order, after a cut from there, and an end when they cannot be taken', async () => {
  const cut = (q, s, send) => send(FILE, { cut: 200000 }),
    all = new Uint8Array(FILE.length),
    into = { size: FILE.length, put: (at, b) => (all.set(b, at), new Promise(r => setTimeout(r, 1))) };
  await serve([cut, whole], async ({ url, load, sent }) => {
    assert.equal(await load(url, { optional: true, into }), true);
    same(all);
    assert.equal(sent(), FILE.length);
    assert.equal(await load(url, { optional: true, into: { ...into, size: 5 } }), null);
    assert.equal(await load(url, { optional: true, into: { ...into, put() { throw Error('no'); } } }), null);
  });
});

test('a known file is not sent again, a changed one is', () =>
  serve([(q, s) => s.writeHead(304).end(), whole], async ({ url, load, asked }) => {
    assert.equal(await load(url, { known: 'W/"a"' }), SAME);
    same(await load(url, { known: 'W/"b"' }));
    assert.equal(asked.length, 2);
  }));

test('pauses grow and stay short enough to notice when the connection is back', () => {
  const p = [1, 2, 3, 4, 5, 6, 50].map(pause);
  assert.deepEqual(p, [500, 1000, 2000, 4000, 5000, 5000, 5000]);
});
