import puppeteer from 'puppeteer-core';
import http from 'node:http';
const srv = http
  .createServer((_, r) => {
    r.setHeader('content-type', 'text/html');
    r.end('<h1>probe</h1>');
  })
  .listen(0);
const b = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal'],
});
try {
  const p = await b.newPage();
  await p.goto(`http://localhost:${srv.address().port}`);
  console.log(
    await b.version(),
    JSON.stringify(
      await p.evaluate(async () => {
        const a = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
        if (!a) return 'no webgpu';
        const l = a.limits;
        return {
          vendor: a.info.vendor,
          arch: a.info.architecture,
          tex: l.maxTextureDimension2D,
          buffer: l.maxBufferSize,
          storage: l.maxStorageBufferBindingSize,
          features: [...a.features].filter(f => /float32|timestamp|f16|subgroups/.test(f)),
        };
      }),
      null,
      1,
    ),
  );
} finally {
  await b.close();
  srv.close();
}
