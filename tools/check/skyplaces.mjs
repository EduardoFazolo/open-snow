// Real clouds where they could disturb: the mountain from above (they are there too), first person, on foot, away from the sun, and the way back.  bash tools/turn.sh node tools/check/skyplaces.mjs <port> <prefix> [day]
import puppeteer from 'puppeteer-core';
const [, , port = 5216, pre = 'sp', day = 'bright'] = process.argv,
  b = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1512,900'], defaultViewport: { width: 1512, height: 900, deviceScaleFactor: 1.5 } }),
  p = await b.newPage(), wait = ms => new Promise(r => setTimeout(r, ms)), shot = async n => { await p.screenshot({ path: `shots/${pre}_${n}.jpg`, type: 'jpeg', quality: 88 }); console.log(n, await p.evaluate(() => `clouds there ${game.clouds.seen.toFixed(2)}, sun on him ${game.clouds.here.toFixed(2)}, ${game.ui.mode}`)); };
p.on('pageerror', e => console.log('ERR', String(e.stack ?? e).slice(0, 400))); p.on('console', m => m.type() === 'error' && !/404/.test(m.text()) && console.log('ERR', m.text().slice(0, 400)));
const back = () => p.waitForFunction('!game.ui.sight.on', { timeout: 20000 });
await p.goto(`http://localhost:${port}/?scale=0.8&hour=14`); await p.waitForFunction('window.game?.ready', { timeout: 60000 });
await p.click('#go'); await back(); while ((await p.evaluate(() => game.weather.day)) !== day) { await p.keyboard.press('KeyC'); await wait(400); }
await p.keyboard.down('KeyW'); await wait(4000); await shot('ride');
await p.keyboard.press('KeyV'); await wait(1500); await shot('first'); await p.keyboard.press('KeyV');
await p.keyboard.up('KeyW'); await p.keyboard.press('KeyM'); await wait(3500); await shot('map');
await p.keyboard.press('KeyM'); await back(); await wait(1500); await shot('back');
await p.keyboard.press('KeyX'); await wait(2500); await shot('walk');
await Promise.race([b.close(), wait(3000)]); process.exit();
