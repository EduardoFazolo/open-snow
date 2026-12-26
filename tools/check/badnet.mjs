// each start-up file is refused twice; does the game still come up whole? node bad.mjs <port> [0]
import { createRequire } from 'node:module';
const puppeteer=(await import(createRequire(process.cwd()+'/x.js').resolve('puppeteer-core'))).default;
const port=process.argv[2], times=+(process.argv[3]??2);
const files=['rider/shell.bin','rider/dye.png','trees/forest.bin','trees/leaf.webp','trees/species.png','scan/grain.webp','scan/rock.webp','resort/siding.webp','resort/spill.r8','resort/street.f32'];
const b=await puppeteer.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--enable-unsafe-webgpu','--use-angle=metal','--mute-audio','--window-size=1000,700'],defaultViewport:{width:1000,height:700}});
const p=await b.newPage(),err=[];p.on('pageerror',e=>err.push(String(e?.message??e).slice(0,140)));
const c=await p.createCDPSession(),asked={};
await c.send('Fetch.enable',{patterns:files.map(f=>({urlPattern:`*/${f}`}))});
c.on('Fetch.requestPaused',e=>{const f=files.find(f=>e.request.url.endsWith(f));asked[f]=(asked[f]??0)+1;(asked[f]<=times?c.send('Fetch.failRequest',{requestId:e.requestId,errorReason:'ConnectionReset'}):c.send('Fetch.continueRequest',{requestId:e.requestId})).catch(()=>{})});
const t0=Date.now();
await p.goto(`http://localhost:${port}/?test&scale=0.77`,{waitUntil:'domcontentloaded'});
const ready=await p.waitForFunction('window.game?.ready',{timeout:40000}).then(()=>true,()=>false);
console.log(JSON.stringify({port,refused:times,ready,ms:Date.now()-t0,asked,err:[...new Set(err)].slice(0,5)}));
await b.close();process.exit(0)
