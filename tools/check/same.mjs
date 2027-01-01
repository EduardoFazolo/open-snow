// Is the picture still the same, dot for dot? For changes that must not be seen: moved code, numbers that now come from a file.
//   bash tools/turn.sh node tools/check/same.mjs <port> before          before the change: pictures of a dozen seats and the text of every program of the chip
//   bash tools/turn.sh node tools/check/same.mjs <port> after before    after it: the same again, compared with the first
//   ... after before,again                                              the best of several runs of the old code
//   ... after before title,forest                                       only these seats (they must be compared with a run of the same seats)
// The picture is put together from many, each a little aside: two runs of the same code may end in another step of that and then differ by a faint grain (a third of the dots by 1 or 2, a few by 30). So make two runs
// before the change; what differs from both, look at.
// Time, dice and crowd are held still, so two runs of the same code give the same dots. Everything lands in shots/same_<name>/.
import puppeteer from '../chrome.mjs';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { SEATS, differ, kinds, listen, seat } from './seats.mjs';
const [, , port, name, old, only, query = ''] = process.argv,
  dir = `shots/same_${name}`;
mkdirSync(dir, { recursive: true });
const browser = await puppeteer.launch({ headless: true, protocolTimeout: 240000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1200,750'], defaultViewport: { width: 1200, height: 750 } }),
  p = await browser.newPage();
let bad = 0;
p.on('pageerror', e => (bad++, console.log('ERR', String(e.stack ?? e).slice(0, 500))));
p.on('console', m => m.type() === 'error' && (bad++, console.log('said:', m.text().slice(0, 500))));
await p.evaluateOnNewDocument(listen);
await p.goto(`http://localhost:${port}/?test&scale=1&day=clear${query}`);
await p.waitForFunction('window.game?.ready', { timeout: 90000 });
await p.evaluate(kinds);
for (const [n, s] of Object.entries(SEATS)) {
  if (only && !only.split(',').includes(n)) continue;
  const file = await p.evaluate(seat, [n, s]), was = (old?.split(',') ?? []).map(o => `shots/same_${o}/${n}.png`).filter(existsSync);
  writeFileSync(`${dir}/${n}.png`, file, 'base64');
  if (!was.length) { console.log(n); continue; }
  let d = null;
  for (const w of was) { const e = await p.evaluate(differ, readFileSync(w, 'base64'), file); if (!d || e.n < d.n) d = e; }
  if (d.n) bad++;
  console.log(n, d.n ? `${d.n} of ${d.of} dots differ, at most by ${d.most} of 255` : 'the same');
}
const codes = [...new Set((await p.evaluate('window.programs')).map(c => createHash('sha1').update(c).digest('hex').slice(0, 12) + ' ' + c.length))].sort();
writeFileSync(`${dir}/programs.txt`, codes.join('\n'));
if (old && !only) {
  const was = new Set(readFileSync(`shots/same_${old.split(',')[0]}/programs.txt`, 'utf8').split('\n')), now = new Set(codes);
  console.log(`programs: ${now.size}, new ${codes.filter(c => !was.has(c)).length}, gone ${[...was].filter(c => !now.has(c)).length}`);
} else console.log(`programs: ${codes.length}`);
await browser.close();
process.exit(bad ? 1 : 0);
