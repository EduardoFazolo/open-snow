const beds = ['wind', 'powder', 'edge', 'skid', 'pines', 'village', 'cable'];
const shots = ['soft', 'hard', 'pop', 'spill', 'bell', 'rollers', 'chough', 'heel', 'pack', 'sink', 'break', 'cloth', 'flick', 'lung', 'slap', 'spray'];
const slots = { heel:.42, pack:.38, sink:.58, break:.36, cloth:.36, flick:.24, lung:2.62, slap:.8, spray:.82 };
const stems = ['body', 'detail', 'space'];
const unit = x => Math.min(1, Math.max(0, x));
const bus = (ctx, dest, level = 0) => {
  const node = ctx.createGain();
  node.gain.value = level;
  node.connect(dest);
  return node;
};

// Crossfade inside decoded PCM, so codec priming and end padding never meet.
function loop(source, pcm) {
  const n = Math.round(pcm.sampleRate * 0.12);
  const end = pcm.length - n;
  for (let channel = 0; channel < pcm.numberOfChannels; channel++) {
    const x = pcm.getChannelData(channel);
    for (let i = 0; i < n; i++) {
      const a = i * Math.PI / (2 * (n - 1));
      x[end + i] = x[end + i] * Math.cos(a) + x[i] * Math.sin(a);
    }
  }
  source.loop = true;
  source.loopStart = n / pcm.sampleRate;
  source.loopEnd = pcm.duration;
}

function balance(layer, volume, rate, now, lag) {
  if (!layer) return;
  if (Math.abs(layer.level - volume) > .0008 || (!volume && layer.level)) {
    layer.gain.setTargetAtTime(volume, now, lag);
    layer.level = volume;
  }
  if (Math.abs(layer.rate - rate) > .003) {
    layer.pitch.setTargetAtTime(rate, now, .14);
    layer.rate = rate;
  }
}

export class GameAudio {
  constructor() {
    this.levels = { master: .85, world: 1, music: .78 };
    this.muted = false;
    this.layers = {};
    this.samples = {};
    this.next = {};
    this.last = {};
    this.breath = this.grain = this.effort = 0;
    this.delay = 9;
    this.bird = 6;
    this.bell = this.rattle = this.tick = this.elapsed = 0;
    this.paused = false;
  }

  async start() {
    if (this.ctx) return this.ctx.resume();
    if (!globalThis.AudioContext) return;
    const c = this.ctx = new AudioContext();
    const limiter = c.createDynamicsCompressor();
    limiter.threshold.value = -7;
    limiter.knee.value = 5;
    limiter.ratio.value = 12;
    limiter.attack.value = .003;
    limiter.release.value = .21;
    limiter.connect(c.destination);
    this.master = bus(c, limiter, this.muted ? 0 : this.levels.master);
    this.active = bus(c, this.master, 1);
    this.world = bus(c, this.active, this.levels.world);
    this.music = bus(c, this.active, this.levels.music);
    // Fixed graph. Overlapping phases share one HRTF per foot and contact type.
    this.points = {};
    for (const key of ['board','left','right','leftToe','rightToe','impact','cable','village','bell','pines','bird','gust']) {
      const pan = c.createPanner(), filter = c.createBiquadFilter();
      pan.panningModel = 'HRTF';
      pan.rolloffFactor = 0; // distance and absorption applied before spatialisation
      filter.Q.value = -2;
      filter.frequency.value = 15000;
      filter.connect(pan);
      pan.connect(this.world);
      this.points[key] = { pan, filter, x:0, y:0, z:-1 };
    }
    const echo = c.createBiquadFilter();
    echo.frequency.value = 1700;
    this.points.impact.pan.connect(echo);
    for (const t of [.146,.274]) {
      const tap = c.createDelay();
      tap.delayTime.value = t;
      echo.connect(tap);
      tap.connect(bus(c,this.world,.012/t));
    }
    this.tone = this.points.board.filter;
    this.score = stems.map(() => bus(c, this.music));
    const resume = c.resume();
    const load = this.load = async name => {
      const res = await fetch('/audio/' + name + '.opus');
      if (!res.ok) throw Error(name + ' ' + res.status);
      return c.decodeAudioData(await res.arrayBuffer());
    };
    const report = err => console.warn('Open Snow audio', err);
    await Promise.all(beds.map(async (name, i) => {
      const pcm = await load(name);
      const src = c.createBufferSource();
      loop(src, pcm);
      src.buffer = pcm;
      const dest = bus(c, i === 0 ? this.world : i <= 3 ? this.tone : this.points[name].filter);
      src.connect(dest);
      src.start(c.currentTime, .17);
      this.layers[name] = { gain: dest.gain, pitch: src.playbackRate, level: 0, rate: 1 };
      if (name === 'wind') {
        const gust = c.createBufferSource(), gain = bus(c,this.points.gust.filter);
        gust.buffer = pcm;
        gust.loop = true;
        gust.loopStart = src.loopStart;
        gust.connect(gain);
        gust.start(c.currentTime,7);
        this.layers.gust = { gain:gain.gain, pitch:gust.playbackRate, level:0, rate:1 };
      }
    }).map(p => p.catch(report)).concat(shots.map(name => load(name).then(b => { this.samples[name] = b; }).catch(report))));
    await resume;
  }

  setMuted(b) {
    this.muted = !!b;
    this.setVolume('master', this.levels.master);
  }

  setVolume(kind, v) {
    if (!Object.hasOwn(this.levels, kind) || !Number.isFinite(v)) return;
    this.levels[kind] = unit(v);
    this[kind]?.gain.setTargetAtTime(kind === 'master' && this.muted ? 0 : unit(v), this.ctx.currentTime, .025);
  }

  #place(key, x, y, z, now) {
    const p = this.points[key];
    p.x = x; p.y = y; p.z = z;
    const d = Math.hypot(x,y,z);
    if (d === p.distance) return p.attenuation;
    p.distance = d;
    if (key !== 'board') p.filter.frequency.setTargetAtTime(15500/(1+.045*d), now, .07);
    return p.attenuation = 1 / Math.sqrt(1 + (d/22)**2);
  }

  #orient(s, now) {
    const f = s.fwd, u = s.up;
    const fx = f?.x ?? 0, fy = f?.y ?? 0, fz = f?.z ?? -1;
    const ux = u?.x ?? 0, uy = u?.y ?? 1, uz = u?.z ?? 0;
    const rx = fy*uz-fz*uy, ry = fz*ux-fx*uz, rz = fx*uy-fy*ux;
    // Rotate into listener space. Widen the lateral projection only near the nadir.
    for (const key in this.points) {
      const p = this.points[key], {x,y,z,pan} = p;
      let a = x*rx+y*ry+z*rz, b = x*ux+y*uy+z*uz, c = -(x*fx+y*fy+z*fz);
      if (key === 'left' || key === 'right' || key === 'leftToe' || key === 'rightToe') {
        a *= 1 + 3 / (1 + 6*a*a);
        if (Math.abs(c)<.65) c = .65*Math.tanh(8*c);
      }
      if (a === p.a && b === p.b && c === p.c) continue;
      p.a = a; p.b = b; p.c = c;
      pan.positionX.setTargetAtTime(a,now,.018);
      pan.positionY.setTargetAtTime(b,now,.018);
      pan.positionZ.setTargetAtTime(c,now,.018);
    }
  }

  #shot(name, level, rate, now, key, first=0, count=0) {
    const pcm = this.samples[name];
    if (!pcm || level < .001) return;
    const src = this.ctx.createBufferSource(), length = slots[name] || pcm.duration;
    if (!count) count = Math.round(pcm.duration / length);
    let index = first + Math.floor(Math.random()*count);
    if (index === this.last[name]) index = first + (index-first+1)%count;
    this.last[name] = index;
    src.buffer = pcm;
    src.playbackRate.value = rate;
    src.connect(bus(this.ctx, key ? this.points[key].filter : this.world, level));
    src.start(now,index*length,length);
  }

  #event(e,s,now) {
    const g = unit(e.groomed ?? s.groomed ?? 0), rate = .92 + Math.random()*.16;
    if (e.type === 'step' || e.type === 'toe') {
      const toe = e.type === 'toe', left = e.side < 0;
      const key = toe ? (left?'leftToe':'rightToe') : (left?'left':'right');
      const depth = unit((e.depth ?? 0)/.24), force = unit(e.force ?? .6);
      const run = unit(((e.speed ?? s.speed ?? 1)-1.4)/2.6);
      const cold = unit(e.cold ?? s.cold ?? .6);
      const crust = (1-g)*(1-depth);
      const gain = (.38+.53*force+.12*run)*this.#place(key,e.x ?? (left?-.1:.1),e.y ?? -1.7,e.z ?? (toe?.32:-.32),now);
      const pitch = rate*(.89+.23*run+.07*g), t = now+.014;
      this.#shot('cloth',gain*(toe?.048:.074),rate,now);
      if (toe) {
        this.#shot('flick',gain*(.15+.075*g),pitch,t,key);
        this.#shot('break',gain*.085*crust,pitch*1.13,t+.018,key);
        this.#shot('sink',gain*.075*depth,.94*pitch,t+.025,key);
        return;
      }
      this.#shot('heel',gain*(.245-.07*g),pitch,t,key);
      this.#shot('break',gain*.54*crust,rate,t,key);
      const compress = t+(.042+.046*depth+.023*crust)*(1-.48*run-.18*force);
      this.#shot('pack',gain*g*(.44+.31*cold),pitch+.11*cold,compress,key);
      this.#shot('sink',gain*(1-g)*.265,pitch*.91,compress,key);
      this.#shot('flick',gain*(.114+.04*g),rate*.81,compress+.09+.08*Math.random(),key);
      return;
    }
    const b = s.board;
    const distance = this.#place('impact',e.x ?? b?.x ?? 0,e.y ?? b?.y ?? -1.6,e.z ?? b?.z ?? -.4,now);
    if (e.type === 'land') {
      const force = unit((e.impact ?? 5)/9)**.75 * unit((e.air ?? 1)*8);
      const gain = distance*force, heavy = force>.62;
      this.#shot('slap',gain*(.32+.53*g),rate*(heavy?.84:1.07),now,'impact',heavy?4:0,heavy?3:4);
      this.#shot('heel',gain*.72,rate*(heavy?.66:.84),now,'impact');
      this.#shot('spray',gain*(.55-.23*g),rate*(.74+.33*g),now+.035,'impact');
      this.#shot('sink',gain*(1-g)*.55,rate,now+.07,'impact');
    } else if (e.type === 'pop') this.#shot('pop',distance*(.14+.26*(e.power??0)),rate,now,'impact');
    else if (e.type === 'crash') {
      this.#shot('soft',.82*distance,.75,now,'impact');
      this.#shot('spill',distance*(.34+.45*unit((e.speed??10)/18)),.74*rate,now,'impact');
      this.#shot('sink',.52*distance,.72,now+.32,'impact');
      this.#shot('spray',.35*distance,.69,now+.56,'impact');
    }
  }

  #cue(dt, s, speed, now) {
    const h = s.hour ?? 12;
    const mood = h < 5.5 || h >= 20 ? 'night' : h < 9 ? 'dawn' : h < 16 ? 'day' : 'golden';
    if (this.playing && (now >= this.until || this.playing !== mood)) {
      for (let i=0;i<3;i++) {
        this.score[i].gain.setTargetAtTime(0,now,1.4);
        if (now < this.until) this.voices[i].stop(now+8);
      }
      this.delay = now < this.until ? 16 : 95+90*Math.random();
      this.playing = this.voices = null;
    }
    if (!this.playing) {
      this.delay -= dt*(.22+.78*speed);
      if (this.delay > 2 || !this.levels.music || this.muted || this.loading) return;
      if (this.ready !== mood) {
        const n = this.next[mood] ?? (Math.random()<.5?1:2);
        this.ready = this.buffers = null;
        this.loading = Promise.all(stems.map(k=>this.load(mood+n+'-'+k))).then(buffers=>{
          this.buffers = buffers;
          this.ready = mood;
          this.next[mood] = 3-n;
        }).catch(err=>{ console.warn('Open Snow music',err); this.delay=30; }).finally(()=>{ this.loading=null; });
        return;
      }
      if (this.delay>0) return;
      this.playing = mood;
      const start = now+.045;
      this.until = start+this.buffers[0].duration;
      this.voices = this.buffers.map((buffer,i)=>{
        const src = this.ctx.createBufferSource();
        src.buffer = buffer;
        src.connect(this.score[i]);
        src.start(start);
        return src;
      });
      this.ready = this.buffers = null;
    }
    const energy = mood==='night'?.37:.61;
    this.score[0].gain.setTargetAtTime(energy*(.8+.2*speed),now,2);
    this.score[1].gain.setTargetAtTime(energy*(.61+.46*speed),now,2.6);
    this.score[2].gain.setTargetAtTime(energy*(.78+.22*speed+.45*unit(s.airTime??0)),now,.85);
  }

  #environment(dt,s,day,now,gust) {
    const l = this.layers, sources = s.sources;
    let lift, village, trees, bell;
    for (let i=0;i<(sources?.length??0);i++) {
      const p = sources[i];
      if (p.kind==='lift') lift ??= p;
      if (p.kind==='village') village ??= p;
      if (p.kind==='trees') trees ??= p;
      if (p.kind==='bell') bell ??= p;
    }
    const cable = lift ? lift.level*this.#place('cable',lift.x,lift.y,lift.z,now)
      : sources ? 0 : (s.lift??0)*this.#place('cable',3,6,-2,now);
    const town = village ? village.level*this.#place('village',village.x,village.y,village.z,now)
      : sources ? 0 : (s.village??0)*this.#place('village',-12,-6,-18,now);
    const forest = trees ? trees.level*this.#place('pines',trees.x,trees.y,trees.z,now)
      : sources ? 0 : (s.trees??0)*this.#place('pines',8,3,-6,now);
    bell ??= village;
    const church = bell ? bell.level*this.#place('bell',bell.x,bell.y,bell.z,now)
      : sources ? 0 : (s.village??0)*this.#place('bell',-12,7,-15,now);
    balance(l.pines,forest*(.035+day*.14)*gust,.82+.03*Math.sin(this.elapsed),now,.6);
    balance(l.village,town*.27*day,.95,now,.55);
    balance(l.cable,cable*.34*day,.96,now,.24);
    this.bird-=dt; this.bell-=dt; this.rattle-=dt;
    if (day>.35 && this.bird<=0 && town<.35 && (forest>.1 || (s.speed??0)>3)) {
      const d = this.#place('bird',Math.random()*40-20,9,-15,now);
      this.#shot('chough',.12*d*day,.89+Math.random()*.21,now,'bird');
      this.bird=37+Math.random()*71;
    }
    if (day>.35 && this.bell<=0 && church>.15) {
      this.#shot('bell',.4*day*church,1,now,'bell');
      this.bell=90+Math.random()*180;
    }
    if (day>.35 && this.rattle<=0 && cable>.39) {
      this.#shot('rollers',.39*day*cable,.85+Math.random()*.18,now,'cable');
      this.rattle=8+Math.random()*6;
    }
  }

  update(dt,s) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.paused !== !!s.paused) {
      this.paused = !!s.paused;
      this.active.gain.setTargetAtTime(this.paused?0:1,now,.045);
    }
    if (this.paused) return;
    const n = s.events?.length ?? 0;
    for (let i=0;i<n;i++) this.#event(s.events[i],s,now);
    this.tick+=dt;
    if (!n && this.tick<.022 && this.grounded===s.grounded) return;
    this.grounded=s.grounded;
    dt=this.tick; this.tick=0;
    this.elapsed+=dt;
    const t=this.elapsed, speed=s.speed??0, v=unit(speed/26), walk=s.mode==='walk';
    const edge=unit(Math.abs(s.edge??0)), skid=unit(s.skid??0), g=unit(s.groomed??0);
    const h=s.hour??12, day=unit(Math.min(h-5.5,20-h)/1.6);
    const b=s.board;
    const d=this.#place('board',b?.x??(s.edge??0)*.25,b?.y??-1.6,b?.z??-.55,now);
    const contact=!walk && s.grounded ? d*Math.sqrt(unit((speed-.12)/17))*(s.crash?.23:1) : 0;
    const pressure=unit(((s.load??1)+(s.charge??0)*.35)/2.3);
    const cut=edge*(.44+.84*pressure);
    const drift=.028*Math.sin(t*.81)+.014*Math.sin(t*2.13);
    const l=this.layers, lag=contact?.065:.014;
    const chatter=1+skid*(.14*Math.sin(t*52)+.12*Math.sin(71*t+3*Math.sin(t*5)));
    balance(l.powder,contact*(.18+.315*(1-g))*(.82+cut*.34),.62+.52*v+drift,now,lag);
    balance(l.edge,contact*(.11+.89*g)*(.19+.63*cut)*(1-.55*skid),.65+.65*v-drift,now,lag);
    balance(l.skid,contact*skid*(.32+.48*g)*chatter,.74+.34*v+drift,now,.018);
    this.tone.frequency.setTargetAtTime((1500+6100*v+3400*cut+2300*skid)*(.51+.49*g),now,.08);
    this.grain-=dt;
    if (contact*g>.1 && this.grain<=0) {
      this.#shot(skid>.5?'break':'flick',contact*g*(.045+.16*skid+.09*cut)*(s.cold??.75),.83+Math.random()*.46,now,'board');
      this.grain=(.08+.24*Math.random())/(.6+v+skid);
    }
    const height=unit(((s.altitude??2400)-1400)/2100);
    const gust=.93+.12*Math.sin(.43*t)+.09*Math.sin(.87*t);
    const breeze=(.009+.008*day+.004*height+.43*v**1.5+.08*unit(s.airTime??0))*gust*(1-.54*(s.trees??0));
    this.#place('gust',5*Math.cos(.17*t),1,4*Math.sin(.17*t),now);
    balance(l.wind,breeze*.88,.77+.29*v+drift,now,.26);
    balance(l.gust,breeze*.48,.91+.24*v-drift,now,.32);
    const rise=(s.altitude??0)-(this.altitude??s.altitude??0);
    this.altitude=s.altitude;
    const effort=walk ? unit(s.effort ?? (.18*speed+unit(rise/Math.max(dt,.001))*.7)) : .15*contact;
    this.effort+=(effort-this.effort)*(1-Math.exp(-dt/(effort>this.effort?2:6)));
    this.breath-=dt;
    if (this.breath<=0) {
      this.#shot('lung',.0016+.068*this.effort,.78+.39*this.effort,now);
      this.breath=4.7-2.15*this.effort+Math.random()*.36;
    }
    this.#environment(dt,s,day,now,gust);
    this.#orient(s,now);
    this.#cue(dt,s,v,now);
  }
}
