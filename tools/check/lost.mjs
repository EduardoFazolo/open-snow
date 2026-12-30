// A phone may take the graphics chip away from a page at any moment (another app, a call). Does the living map come back, on the front page and on the page of a mountain?
//   bash tools/turn.sh node tools/check/lost.mjs <port> [mountain]
import puppeteer from '../chrome.mjs';
const [port, id = 'zermatt'] = process.argv.slice(2),
  browser = await puppeteer.launch({ headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
let bad = 0;
const one = async (page, at) => {
  const p = await browser.newPage(), said = []; // prettier-ignore
  p.on('pageerror', e => said.push(String(e.message).slice(0, 120)));
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p.evaluateOnNewDocument(at => {
    const own = HTMLCanvasElement.prototype.getContext;
    window.sheets = [];
    HTMLCanvasElement.prototype.getContext = function (kind, ...a) {
      const c = own.call(this, kind, ...a);
      if (kind !== 'webgl2' || !c || sheets.includes(this)) return c;
      if (sheets.push(this) === 1) setTimeout(() => c.getExtension('WEBGL_lose_context').loseContext(), at);
      return c;
    };
    // the map that is shown: made after the first one was taken, whole, and on a sheet that still has its chip
    window.back = () => sheets.length > 1 && window.living?.ready && sheets.some(s => s.isConnected && !own.call(s, 'webgl2').isContextLost() && (s.id === 'map' || s.closest('#living .on')));
  }, at);
  await p.goto(`http://localhost:${port}/${page}`, { waitUntil: 'load' });
  const start = Date.now(),
    ok = await p.waitForFunction('back()', { timeout: 20000, polling: 100 }).then(() => true, () => false); // prettier-ignore
  if (!ok || said.length) bad++;
  console.log(`${page}: taken after ${at} ms:`, ok ? `it stands again ${((Date.now() - start) / 1000).toFixed(1)} s after the page came` : 'IT NEVER COMES BACK', said.join(' | '));
  await p.close();
};
for (const page of ['home.html', `map.html?m=${id}`]) for (const at of [0, 150, 600, 4000]) await one(page, at);
await browser.close();
console.log(bad ? `lost: ${bad} FAULTS` : 'lost ok');
process.exit(bad ? 1 : 0);
