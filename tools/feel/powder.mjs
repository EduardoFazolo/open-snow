// Is snow flying, and can anybody see it? The same moments with the thrown snow drawn and not drawn; prints how much of the picture it changes.
//   DPR=2 takes them as sharp as the player sees them. The same dice every time; TRIES=3 throws them three times and gives the mean and the spread.
//   bash tools/turn.sh node tools/feel/powder.mjs <port> [prefix] [gentle,carve,hard,stop,drift,land,hit,fall,slide,deep] [behind,first] [hours, 10,13.9] [clear|misty]
// Ends with an error if a hard turn changes less than 3 % of the picture or a hard stop less than 8 % (from behind, clear day, 13.9 h: the run lies in the sun).
import puppeteer from '../chrome.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
const [
  ,
  ,
  port = 5317,
  pre = 'powder',
  list = 'carve,hard,stop,land,fall,deep',
  views = 'behind',
  hours = '13.9',
  day = 'clear',
] = process.argv;
mkdirSync('shots/powder', { recursive: true });
const turn = (k, p) => t => k * Math.sin((t * 2 * Math.PI) / p);
// at: x, z, compass, speed. shoot: when the picture is taken (seconds). keys(t): what he does
const run = [-4231, 331, 350],
  swing = `t=>({tuck:1,steer:t<0.4?0:Math.sin((t-0.4)*2*Math.PI/3.4)})`;
const S = {
  gentle: { at: [...run, 6], shoot: 2.6, keys: `t=>({tuck:0.4,steer:0.42*Math.sin(t*1.7)})` },
  spot: { at: [...run, 9], shoot: 4.16, keys: `t=>({tuck:1,steer:Math.max(-1,Math.min(1,1.5*Math.sin((t*2*Math.PI)/3.4)))})` }, // the ordinary carve of tools/check/views.mjs cretes
  carve: { at: [...run, 8.5], shoot: 2.6, keys: `t=>({tuck:0.6,steer:0.75*Math.sin(t*1.85)})` },
  hard: { at: [...run, 15], shoot: 2.55, keys: `t=>({tuck:1,steer:Math.max(-1,Math.min(1,1.6*Math.sin(t*1.85)))})`, least: 3 },
  stop: { at: [...run, 15], shoot: 1.75, keys: `t=>({tuck:t<1?1:0,brake:t<1?0:1,steer:t<0.7?0:0.5})`, least: 8 },
  drift: { at: [...run, 15], shoot: 1.75, keys: `t=>({tuck:1,slide:t<0.8?0:1})`, least: 8 }, // the board swung across with the second stick
  ribbon: { at: [...run, 13], shoot: 1.5, keys: swing },
  bank: { at: [...run, 13], shoot: 3.4, keys: swing }, // two hard turns on a bank that faces the sun: white before white
  bank2: { at: [...run, 13], shoot: 6.4, keys: swing },
  land: { at: [...run, 14], shoot: 0, keys: `t=>({tuck:1,jump:t>0.6&&t<0.95})` },
  fall: { at: [...run, 14], shoot: 2.3, keys: `t=>({tuck:1,fall:t>1.4})` },
  hit: { at: [...run, 14], shoot: 1.75, keys: `t=>({tuck:1,fall:t>1.4})` },
  slide: { at: [...run, 14], shoot: 2.9, keys: `t=>({tuck:1,fall:t>1.4})` },
  deep: { at: [2440, 40, 200, 9], shoot: 2.75, keys: `t=>({tuck:1,steer:Math.max(-1,Math.min(1,1.3*Math.sin(t*1.875)))})` },
};
const b = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  protocolTimeout: 120000,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1600,900'],
  defaultViewport: { width: 1600, height: 900, deviceScaleFactor: +(process.env.DPR ?? 1) },
});
let bad = 0;
try {
  const p = await b.newPage();
  const broken = new Promise((_, no) => p.on('pageerror', e => no(new Error('the page broke: ' + String(e).slice(0, 500)))));
  broken.catch(() => {});
  p.on('console', m => m.type() === 'error' && console.log(m.text().slice(0, 1200)));
  await p.evaluateOnNewDocument(() => {
    window.WebSocket = class {
      addEventListener() {}
      close() {}
      send() {}
    };
    let a = 1;
    window.dice = n => (a = n * 7919);
    Math.random = () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  });
  await p.goto(`http://localhost:${port}/?test&scale=0.85&day=${day}`);
  await Promise.race([p.waitForFunction('window.game?.ready', { timeout: 90000 }), broken]);
  await p.addStyleTag({ content: '#ui,#load{opacity:0!important;transition:none!important}' });
  const shot = async path => {
    const d = await p.screenshot({ encoding: 'base64' });
    writeFileSync(path, Buffer.from(d, 'base64'));
    return d;
  };
  const tries = +(process.env.TRIES ?? 1);
  let parts = [];
  for (const [view, hour, n, go] of views
    .split(',')
    .flatMap(v =>
      hours.split(',').flatMap(h => list.split(',').flatMap(n => Array.from({ length: tries }, (_, go) => [v, h, n, go + 1]))),
    )) {
    const said = await p.evaluate(
      async (s, first, hour, go) => {
        const g = game,
          P = g.play,
          R = P.rider,
          keys = (0, eval)(s.keys),
          raf = () => new Promise(requestAnimationFrame);
        g.ui.show('ride');
        P.manual = true;
        g.setHour(+hour);
        g.terrain.light(g.sky, g.renderer, true);
        if (!!P.first !== first) P.toggleView();
        P.start(s.at[0], s.at[1], (s.at[2] * Math.PI) / 180, s.at[3]);
        g.powder?.clear();
        dice(go);
        let fell = false,
          flew = 0,
          end = s.shoot;
        for (let i = 0; i / 60 < (end || 8); i++) {
          const k = keys(i / 60);
          Object.assign(R.input, { steer: 0, tuck: 0, brake: 0, jump: 0, slide: 0 }, k);
          if (k.fall && !fell) {
            fell = true;
            R.fall('edge', R.vel.length());
          }
          g.sim(1 / 60);
          if (!R.grounded) flew = i;
          else if (!end && flew > 60) end = i / 60 + 0.22;
          if (!end || i / 60 > end - 0.5) {
            await raf();
            g.frame();
          }
        }
        await g.renderer.backend.device.queue.onSubmittedWorkDone();
        return `${(R.vel.length() * 3.6).toFixed()} km/h, lean ${Math.sin(R.edge).toFixed(2)}, skid ${R.skid.toFixed(2)}, ${g.powder?.life.filter(x => x > 0).length ?? 0} puffs, faces the sun ${g.powder?.facing?.toFixed(2)}`;
      },
      S[n],
      view === 'first',
      hour,
      go,
    );
    const name = `shots/powder/${pre}_${n}_${view}_${hour}${day === 'clear' ? '' : '_' + day}${go > 1 ? '_try' + go : ''}`;
    const on = await shot(`${name}.png`);
    await p.evaluate(async () => {
      const g = game,
        gone = [
          g.powder?.mesh,
          g.powder?.shade,
          g.spray.mesh,
          ...g.play.figure.root.parent.children.filter(o => o.renderOrder === 4),
        ].filter(Boolean);
      for (const o of gone) o.visible = false;
      g.powder && (g.powder.off = true);
      if (window.newSnow) Object.defineProperty(newSnow, 'flies', { get: () => false, set() {}, configurable: true }); // the snow his own board throws, seen from behind
      for (let i = 0; i < 14; i++) {
        await new Promise(requestAnimationFrame);
        g.frame();
      }
      await g.renderer.backend.device.queue.onSubmittedWorkDone();
      window.gone = gone;
    });
    const off = await shot(`${name}_off.png`);
    const one = await p.evaluate(
      async (a, b) => {
        for (const o of gone) o.visible = true;
        if (window.newSnow) (delete newSnow.flies, (newSnow.flies = true));
        const px = async d => {
          const i = await createImageBitmap(await (await fetch('data:image/png;base64,' + d)).blob()),
            c = new OffscreenCanvas(400, 225).getContext('2d');
          c.filter = 'blur(1px)';
          c.drawImage(i, 0, 0, 400, 225);
          return c.getImageData(0, 0, 400, 225).data;
        };
        const [x, y] = [await px(a), await px(b)];
        let n = 0;
        for (let i = 0; i < x.length; i += 4)
          n += Math.max(Math.abs(x[i] - y[i]), Math.abs(x[i + 1] - y[i + 1]), Math.abs(x[i + 2] - y[i + 2])) > 9;
        return (400 * n) / x.length;
      },
      on,
      off,
    );
    parts.push(one);
    if (go < tries) continue;
    const part = parts.reduce((a, b) => a + b) / tries,
      spread = tries > 1 ? ` (${parts.map(x => x.toFixed(1)).join(' ')})` : '';
    parts = [];
    const low = view === 'behind' && day === 'clear' && +hour === 13.9 && part < (S[n].least ?? 0);
    if (low) bad++;
    console.log(
      `${n.padEnd(6)} ${view.padEnd(7)} ${hour} h ${part.toFixed(1).padStart(5)} % of the picture${spread}${low ? `  TOO LITTLE, at least ${S[n].least}` : ''}   ${said}`,
    );
  }
} finally {
  await Promise.race([b.close(), new Promise(r => setTimeout(r, 4000))]);
}
process.exit(bad ? 1 : 0);
