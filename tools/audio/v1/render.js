// CPU only. Run from the project root with node tools/audio/render.js.
import puppeteer from '../../chrome.mjs';
import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args:['--disable-gpu'] });
try {
  const jobs = {landings:12, crust:12, directions:12, packed:12, powder:12, turn:12, lift:12, ride:12, quiet:12, dawn1:7,dawn2:7,day1:12,day2:12,golden1:17,golden2:17,night1:23,night2:23};
  const queue = process.argv.length>2 ? process.argv.slice(2) : Object.keys(jobs);
  async function worker() {
  const page = await browser.newPage();
  page.on('console', msg => console.log(msg.text()));
  await page.exposeFunction('asset', async url => (await readFile('public'+url)).toString('base64'));
  await page.addScriptTag({content:(await readFile('src/audio.js','utf8')).replace('export class GameAudio','window.GameAudio = class GameAudio')});
  while(queue.length) {
    const name=queue.shift(),hour=jobs[name];
    const data = await page.evaluate(async (name,hour) => {
      const music = /[12]$/.test(name), ride = name==='ride', test=name==='directions';
      const seconds = music ? 141 : ride ? 120 : test ? 18 : 30;
      const ctx = new OfflineAudioContext(2,48000*seconds,48000);
      let now = 0, seed = 748;
      Math.random = () => (seed = seed * 16807 % 2147483647)/2147483647;
      window.AudioContext = function() {
        return new Proxy(ctx,{get(obj,key){
          if(key === 'currentTime') return now;
          if(key === 'resume') return async () => {};
          const v=obj[key];
          return typeof v === 'function' ? v.bind(obj) : v;
        }});
      };
      window.fetch = async url => new Response(Uint8Array.fromBase64(await asset(url)));
      const audio = new GameAudio();
      await audio.start();
      if(Object.keys(audio.layers).length!==8 || Object.keys(audio.samples).length!==16) throw Error('Missing assets');
      if(music) {
        audio.delay=0;
        audio.next[name.slice(0,-1)]=Number(name.at(-1));
        audio.setVolume('world',0);
      } else audio.setVolume('music',0);
      const unit = x => Math.min(1,Math.max(0,x));
      const near = (t,a,b) => unit(Math.min(t-a,b-t)/2);
      const s = {hour,paused:false,events:[],crash:0};
      let cost=0;
      for(let i=0;i<seconds*60;i++){
        const t=now=i/60;
        s.events.length=0;
        s.speed=music?14:0;
        s.altitude=3200;
        if(ride) {
          const u=t%40;
          s.speed=23*unit(t/6)*unit((120-t)/10)-6*near(u,22,28);
          s.edge=Math.sin(t*1.8)*near(u,3,36);
          s.load=1+.87*Math.abs(s.edge);
          s.groomed=1-near(u,12,23);
          s.skid=near(u,23,28);
          s.grounded=u<30||u>=31.5;
          s.airTime=s.grounded?0:u-30;
          s.board={x:.32*s.edge,y:-1.6,z:-.7};
          s.trees=near(t,34,45);
          s.lift=near(t,41,50);
          s.village=near(t,97,120);
          if(i%2400===1800)s.events.push({type:'pop',power:1});
          if(i%2400===1890)s.events.push({type:'land',impact:8,air:1.5});
          if(i===4500)s.events.push({type:'crash',speed:20});
        } else if(name==='landings') {
          s.groomed=Math.floor(t/12)%2;
          if(i%120===15 && t<24) s.events.push({type:'land',air:1,impact:Math.floor(t/6)%2?9:3});
          if(i===1515) s.events.push({type:'crash',speed:18});
        } else if(name==='lift') {
          const x=5*(15-t);
          s.sources=[{kind:'lift',x,y:6,z:-2,level:unit(1-Math.abs(x)/65)}];
        } else if(!music && name!=='quiet') {
          const yaw=test?(t>=12?Math.PI:0):name==='turn'?Math.PI*unit((t-10)/10):0;
          const down=test&&t>=6&&t<12;
          s.fwd=down?{x:0,y:-1,z:0}:{x:Math.sin(yaw),y:0,z:-Math.cos(yaw)};
          s.up=down?{x:0,y:0,z:-1}:{x:0,y:1,z:0};
          s.mode='walk'; s.speed=test?0:1.48;
          s.altitude+=test?0:t*.3;
          const step=test?90:34, k=Math.floor(i/step), side=k%2?1:-1;
          const toe=i%step===23;
          if(i%step===9 || (toe&&!test)) s.events.push({type:toe?'toe':'step',side,x:side*.1,y:-1.7,z:toe?.32:-.32,force:.76,depth:name==='powder'?.24:.015,groomed:name==='powder'||name==='crust'?0:1,cold:.85});
        }
        const start=performance.now();
        audio.update(1/60,s);
        cost+=performance.now()-start;
        if(audio.loading) await audio.loading;
        if(music && i===3 && (!audio.voices || new Set(audio.voices.map(v=>v.buffer.length)).size!==1)) throw Error('Stem mismatch');
      }
      console.log(name+' mean update '+(cost/(seconds*60)).toFixed(5)+' ms');
      const b=await ctx.startRendering(), x=new Int16Array(b.length*2);
      for(let ch=0;ch<2;ch++){
        const y=b.getChannelData(ch);
        for(let i=0;i<y.length;i++){
          if(!(Math.abs(y[i])<1))throw Error('Clipped sample');
          x[i*2+ch]=32767*y[i];
        }
      }
      return new Uint8Array(x.buffer).toBase64();
    },name,hour);
    const file='tools/audio/out/'+name+'.wav';
    execFileSync('ffmpeg',['-loglevel','error','-y','-f','s16le','-ar','48000','-ac','2','-i','-',file],{input:Buffer.from(data,'base64')});
  }
  }
  await Promise.all([worker(),worker()]);
} finally { await browser.close(); }
