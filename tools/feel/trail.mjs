// Pictures out of one ride through deep snow, always the same moments: trail, sinking board and cloud.
//   bash tools/turn.sh node tools/feel/trail.mjs <port> <out prefix> x:z:heading:speed <hour> behind|first '1.6,2.2' ['js run first']
import puppeteer from 'puppeteer-core';
const [,,port,out,place,hour,view='behind',times='2.2,2.6,3,3.4,3.8,4.2',js='']=process.argv;
const b=await puppeteer.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,protocolTimeout:300000,args:['--enable-unsafe-webgpu','--use-angle=metal','--mute-audio','--window-size=1600,900'],defaultViewport:{width:1600,height:900}});
try{const p=await b.newPage();p.on('pageerror',e=>console.log('ERR',String(e).slice(0,400)));p.on('console',m=>m.type()==='error'&&console.log(m.text().slice(0,900)));
await p.evaluateOnNewDocument(()=>{window.WebSocket=class{addEventListener(){}close(){}send(){}}});
await p.goto(`http://localhost:${port}/?test&scale=0.85&day=clear`);await p.waitForFunction('window.game?.ready',{timeout:90000});
await p.addStyleTag({content:'#ui{opacity:0!important}'});
if(js)await p.evaluate(js);
await p.evaluate((q,hour,first)=>{const g=game,P=g.play;g.ui.show('ride');P.manual=true;g.setHour(hour);g.terrain.light(g.sky,g.renderer,true);if(!!P.first!==first)P.toggleView();const[x,z,a,v]=q;P.start(x,z,a*Math.PI/180,v);window.k=0},place.split(':').map(Number),+hour,view==='first');
let n=0;for(const t of times.split(',').map(Number)){
 const s=await p.evaluate(async T=>{const g=game,P=g.play,R=P.rider;while(k<T*60){P.paused=false;Object.assign(R.input,{steer:Math.max(-1,Math.min(1,1.3*Math.sin(k/32))),tuck:1,brake:0});g.sim(1/60);k++;if(k>T*60-24){await new Promise(requestAnimationFrame);g.frame()}}await g.renderer.backend.device.queue.onSubmittedWorkDone();return `sink ${R.sink?.toFixed(3)} edge ${R.edge.toFixed(2)} ${(R.vel.length()*3.6).toFixed()} km/h ${g.spray.mesh.count}`},t);
 await p.screenshot({path:`${out}_${n++}.png`});console.log(t,s)}
}finally{await Promise.race([b.close(),new Promise(r=>setTimeout(r,4000))])}process.exit(0)
