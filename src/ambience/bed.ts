// The synthesised ambient bed: cicadas by day, crickets and katydids by night,
// dawn birds, wind in the leaves, the Square fountain, the church bell on the
// hour, highway hum near I-49, market murmur and the freewheel tick of a
// passing bike. WebAudio only, no files. One bus into the game's master gain.
//
// Node plan (kept under maxNodes): one shared looping noise source fans out to
// the filtered layers; pulsed layers (crickets, katydids, freewheel) are gated
// by gain automation scheduled a quarter second ahead, so no LFO nodes; birds
// and bell strikes are short-lived voices with a hard cap on how many live.

/** The level of the whole bed at full presence (master gain follows). */
export const busCeiling=.22;
/** Most audio nodes alive at once, voices included. */
export const maxNodes=40;
const lookAhead=.25;

export type BedInputs={
  hour:number;
  /** Listener position (the camera). */
  x:number;z:number;
  inCar:boolean;
  /** false in an interior or a menu: the bed falls silent. */
  outdoor:boolean;
  muted:boolean;
  /** 0..1 pavement wetness: insects quieten in rain. */
  wet:number;
  /** Trees within 40 m of the listener. */
  trees:number;
  /** Metres to the nearest coasting and pedalling rider (Infinity when none). */
  freewheel:number;
  reducedMotion?:boolean;
};

export const places={
  fountain:{x:0,z:2,range:40},
  bell:{x:-139,z:-135,range:400},
  market:{x:447,z:516,range:110,opens:10,closes:21},
};
/** I-49 centre line (mapData hwy points). */
export const interstate:readonly (readonly [number,number])[]=[[-1595,-1970],[-1530,-1390],[-1540,-930],[-1605,-360],[-1590,230],[-1552,540],[-1540,680],[-1535,830],[-1490,1250],[-1450,1950]];

const clamp01=(v:number)=>Math.max(0,Math.min(1,v));
/** Smooth rise from a to b (a > b gives a fall). */
const ramp=(v:number,a:number,b:number)=>{const t=clamp01((v-a)/(b-a));return t*t*(3-2*t)};

export function interstateDistance(x:number,z:number){
  let best=Infinity;
  for(let i=1;i<interstate.length;i++){
    const [ax,az]=interstate[i-1],[bx,bz]=interstate[i];
    const dx=bx-ax,dz=bz-az,t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz)));
    best=Math.min(best,Math.hypot(x-ax-t*dx,z-az-t*dz));
  }
  return best;
}

/** Target level 0..1 of every layer for these inputs (pure; tested). */
export function layerLevels(i:BedInputs){
  const h=((i.hour%24)+24)%24;
  const green=.35+.65*clamp01(i.trees/10);
  const dry=1-.75*clamp01(i.wet);
  const day=ramp(h,8.5,10.5)*(1-ramp(h,19.2,20.6));
  const night=Math.max(ramp(h,19.6,21),1-ramp(h,5,6.2));
  const dawn=ramp(h,5.3,6)*(1-ramp(h,8.2,9));
  const fountainD=Math.hypot(i.x-places.fountain.x,i.z-places.fountain.z);
  const marketD=Math.hypot(i.x-places.market.x,i.z-places.market.z);
  const marketOpen=h>=places.market.opens&&h<places.market.closes?1:0;
  const highway=interstateDistance(i.x,i.z);
  return {
    cicadas:day*green*dry,
    crickets:night*(.45+.55*green)*dry,
    katydids:night*green*dry*.8,
    birds:Math.max(dawn,.18*day)*green*dry,
    wind:.25+.75*clamp01(i.trees/14),
    fountain:fountainD<places.fountain.range?(1-fountainD/places.fountain.range)**2:0,
    highway:highway<650?(1-highway/650)**1.6:0,
    market:marketOpen*(marketD<places.market.range?(1-marketD/places.market.range)**1.5:0),
    freewheel:i.freewheel<16?(1-i.freewheel/16)**2:0,
  };
}
export type LayerName=keyof ReturnType<typeof layerLevels>;

/** The bus gain for these inputs: the ceiling, halved inside a car, off indoors or muted. */
export function busLevel(i:Pick<BedInputs,'inCar'|'outdoor'|'muted'>){
  return i.outdoor&&!i.muted?busCeiling*(i.inCar?.5:1):0;
}

/** Strikes for the hour bell: 1..12, rung 7:00 to 21:00 only. */
export function bellStrikes(hour:number){
  const h=Math.floor(((hour%24)+24)%24);
  if(h<7||h>21)return 0;
  return h%12||12;
}
/** Bell loudness at distance d (0 beyond 400 m). */
export const bellLevel=(d:number)=>d>=places.bell.range?0:.55/(1+d/70)*(1-d/places.bell.range);

/** Per-layer mix: how loud each layer sits in the bed at level 1. */
const mix:Record<LayerName,number>={cicadas:.32,crickets:.16,katydids:.2,birds:.5,wind:.42,fountain:.5,highway:.55,market:.38,freewheel:.5};

type Voice={nodes:AudioNode[];end:number};

export class AmbientBed {
  private readonly ctx:BaseAudioContext;
  private readonly bus:GainNode;
  private readonly noise:AudioBufferSourceNode;
  private readonly layers=new Map<LayerName,GainNode>();
  private readonly gates=new Map<'crickets'|'katydids'|'freewheel',{gate:GainNode;until:number}>();
  private readonly persistent:AudioNode[]=[];
  private readonly voices:Voice[]=[];
  private cicadaBuzz:OscillatorNode;
  private lastHour=-1;
  private bellQueue:number[]=[];
  private nextBird=0;
  private gust=0;
  private babble=0;
  private rand:()=>number;
  private disposed=false;
  /** Nodes created over the bed's life and alive now (tests and stats). */
  created=0;
  readonly levels:Record<LayerName,number>={cicadas:0,crickets:0,katydids:0,birds:0,wind:0,fountain:0,highway:0,market:0,freewheel:0};
  bellStruck=0;birdsSung=0;

  constructor(ctx:BaseAudioContext,destination:AudioNode,seed=1){
    this.ctx=ctx;
    let state=seed>>>0||1;
    this.rand=()=>{state^=state<<13;state>>>=0;state^=state>>>17;state^=state<<5;state>>>=0;return state/4294967296};
    this.bus=this.keep(ctx.createGain());
    this.bus.gain.value=0;
    this.bus.connect(destination);
    // Two seconds of pink-ish noise, shared by every filtered layer.
    const length=Math.floor(ctx.sampleRate*2);
    const buffer=ctx.createBuffer(1,length,ctx.sampleRate);
    const data=buffer.getChannelData(0);
    let b0=0,b1=0,b2=0;
    for(let n=0;n<length;n++){
      const white=this.rand()*2-1;
      b0=.99765*b0+white*.099046;b1=.963*b1+white*.2965164;b2=.57*b2+white*1.0526913;
      data[n]=(b0+b1+b2+white*.1848)*.16;
    }
    this.noise=this.keep(ctx.createBufferSource());
    this.noise.buffer=buffer;this.noise.loop=true;
    // Cicadas: a high noise band whose amplitude a 130 Hz tone shakes into a buzz.
    const cicadaBand=this.filter('bandpass',4700,3.2);
    const cicadaAm=this.keep(ctx.createGain());cicadaAm.gain.value=.55;
    this.cicadaBuzz=this.keep(ctx.createOscillator());this.cicadaBuzz.frequency.value=131;
    const depth=this.keep(ctx.createGain());depth.gain.value=.45;
    this.cicadaBuzz.connect(depth);depth.connect(cicadaAm.gain);
    this.noise.connect(cicadaBand);cicadaBand.connect(cicadaAm);
    this.layer('cicadas',cicadaAm);
    // Crickets: a 4.5 kHz tone, gated into chirps.
    const cricket=this.keep(ctx.createOscillator());cricket.frequency.value=4480;
    const cricketGate=this.keep(ctx.createGain());cricketGate.gain.value=0;
    cricket.connect(cricketGate);
    this.gates.set('crickets',{gate:cricketGate,until:0});
    this.layer('crickets',cricketGate);
    // Katydids: a rasp of band noise in short trains.
    const katydidBand=this.filter('bandpass',3100,2.2);
    const katydidGate=this.keep(ctx.createGain());katydidGate.gain.value=0;
    this.noise.connect(katydidBand);katydidBand.connect(katydidGate);
    this.gates.set('katydids',{gate:katydidGate,until:0});
    this.layer('katydids',katydidGate);
    // Wind in the leaves, the fountain, the interstate and the market crowd: shaped noise.
    for(const [name,type,frequency,q] of [['wind','bandpass',820,.5],['fountain','bandpass',1900,.45],
      ['highway','lowpass',190,.7],['market','bandpass',560,1.1]] as const){
      const f=this.filter(type,frequency,q);
      this.noise.connect(f);
      this.layer(name,f);
    }
    // Freewheel: a high click train while a rider coasts past.
    const tick=this.filter('highpass',3600,.7);
    const tickGate=this.keep(ctx.createGain());tickGate.gain.value=0;
    this.noise.connect(tick);tick.connect(tickGate);
    this.gates.set('freewheel',{gate:tickGate,until:0});
    this.layer('freewheel',tickGate);
    // Birds sing through their own layer gain (voices connect into it).
    this.layer('birds',null);
    this.noise.start();this.cicadaBuzz.start();cricket.start();
  }

  private keep<N extends AudioNode>(node:N){this.persistent.push(node);this.created++;return node}
  private filter(type:BiquadFilterType,frequency:number,q:number){
    const f=this.keep(this.ctx.createBiquadFilter());
    f.type=type;f.frequency.value=frequency;f.Q.value=q;
    return f;
  }
  private layer(name:LayerName,source:AudioNode|null){
    const g=this.keep(this.ctx.createGain());
    g.gain.value=0;
    source?.connect(g);
    g.connect(this.bus);
    this.layers.set(name,g);
  }

  /** Nodes alive now: the persistent graph plus live voices. */
  get alive(){return this.disposed?0:this.persistent.length+this.voices.reduce((n,v)=>n+v.nodes.length,0)}

  update(i:BedInputs,dt:number){
    if(this.disposed)return;
    const now=this.ctx.currentTime;
    const levels=layerLevels(i);
    // Gusts and crowd swells: slow random walks in JS (no LFO nodes).
    this.gust+=((this.rand()-.5)*.9-this.gust*.25)*Math.min(.2,dt);
    this.babble+=((this.rand()-.5)*2.4-this.babble*1.4)*Math.min(.2,dt);
    levels.wind*=.7+.6*Math.max(-.5,Math.min(.5,this.gust));
    levels.market*=.8+.4*Math.max(-.5,Math.min(.5,this.babble));
    for(const [name,level] of Object.entries(levels) as [LayerName,number][]){
      this.levels[name]=level;
      const g=this.layers.get(name)!;
      g.gain.setTargetAtTime(level*mix[name],now,.35);
    }
    this.bus.gain.setTargetAtTime(busLevel(i),now,.25);
    const audible=busLevel(i)>0;
    // Cicada swell: the buzz rate wanders a little so it never drones.
    this.cicadaBuzz.frequency.setTargetAtTime(124+14*Math.sin(now*.31),now,.5);
    if(audible){
      this.schedule('crickets',levels.crickets,now,(t)=>{
        // Three or four pulses, then a rest.
        const pulses=3+(this.rand()<.4?1:0);
        for(let p=0;p<pulses;p++)this.blip('crickets',t+p*.052,.006,.03,1);
        return pulses*.052+.28+this.rand()*.22;
      });
      this.schedule('katydids',levels.katydids,now,(t)=>{
        // "Ka-ty-did": three rasps.
        for(let p=0;p<3;p++)this.blip('katydids',t+p*.14,.01,.08,1);
        return .42+.55+this.rand()*.5;
      });
      this.schedule('freewheel',levels.freewheel,now,(t)=>{this.blip('freewheel',t,.001,.012,1);return .062});
      this.birds(levels.birds,now);
      this.bell(i,now);
    }
    this.reap(now);
  }

  /** Schedules gate events from where the last ran out to now + lookAhead. */
  private schedule(name:'crickets'|'katydids'|'freewheel',level:number,now:number,event:(t:number)=>number){
    const gate=this.gates.get(name)!;
    if(level<.01){gate.until=now;return}
    let t=Math.max(gate.until,now+.02);
    while(t<now+lookAhead)t+=event(t);
    gate.until=t;
  }
  private blip(name:'crickets'|'katydids'|'freewheel',t:number,attack:number,hold:number,peak:number){
    const g=this.gates.get(name)!.gate.gain;
    g.setValueAtTime(0,t);g.linearRampToValueAtTime(peak,t+attack);g.linearRampToValueAtTime(0,t+attack+hold);
  }

  private birds(level:number,now:number){
    if(level<.02){this.nextBird=now+1;return}
    if(now<this.nextBird)return;
    this.nextBird=now+(.35+this.rand()*2.2)/Math.max(.25,level);
    if(this.alive+2>maxNodes-8)return;
    // A short whistled phrase: a sine gliding between two notes.
    const osc=this.ctx.createOscillator(),env=this.ctx.createGain();
    this.created+=2;
    const base=2300+this.rand()*1900,dur=.12+this.rand()*.22,t=now+.03;
    osc.type='sine';
    osc.frequency.setValueAtTime(base,t);
    osc.frequency.exponentialRampToValueAtTime(base*(this.rand()<.5?1.35:.72),t+dur*.6);
    osc.frequency.exponentialRampToValueAtTime(base*(.95+this.rand()*.2),t+dur);
    env.gain.setValueAtTime(0,t);env.gain.linearRampToValueAtTime(.5,t+.015);env.gain.linearRampToValueAtTime(0,t+dur);
    osc.connect(env);env.connect(this.layers.get('birds')!);
    osc.start(t);osc.stop(t+dur+.02);
    this.voices.push({nodes:[osc,env],end:t+dur+.05});
    this.birdsSung++;
  }

  private bell(i:BedInputs,now:number){
    const hour=Math.floor(i.hour);
    if(this.lastHour<0)this.lastHour=hour;
    if(hour!==this.lastHour){
      this.lastHour=hour;
      const strikes=bellStrikes(i.hour);
      this.bellQueue=Array.from({length:strikes},(_,k)=>now+.2+k*2.6);
    }
    const level=bellLevel(Math.hypot(i.x-places.bell.x,i.z-places.bell.z));
    while(this.bellQueue.length&&this.bellQueue[0]<=now+lookAhead){
      const t=Math.max(now,this.bellQueue.shift()!);
      if(level<.005||this.alive+4>maxNodes)continue;
      // A struck bell: hum, prime and tierce partials, the upper ones dying first.
      const env=this.ctx.createGain();
      env.gain.setValueAtTime(0,t);env.gain.linearRampToValueAtTime(level,t+.008);
      env.gain.setTargetAtTime(0,t+.01,1.15);
      env.connect(this.bus);
      const nodes:AudioNode[]=[env];
      for(const [ratio,amp] of [[.5,.5],[1,.8],[1.2,.45]] as const){
        const osc=this.ctx.createOscillator();
        osc.frequency.value=392*ratio;
        const partial=ratio>1?this.ctx.createGain():null;
        if(partial){
          partial.gain.setValueAtTime(amp,t);partial.gain.setTargetAtTime(0,t+.01,.5);
          osc.connect(partial);partial.connect(env);nodes.push(partial);
        }else osc.connect(env);
        osc.start(t);osc.stop(t+4.6);
        nodes.push(osc);
      }
      this.created+=nodes.length;
      this.voices.push({nodes,end:t+4.7});
      this.bellStruck++;
    }
  }

  private reap(now:number){
    for(let k=this.voices.length-1;k>=0;k--){
      const v=this.voices[k];
      if(v.end>now)continue;
      for(const n of v.nodes)n.disconnect();
      this.voices.splice(k,1);
    }
  }

  /** Stops and disconnects every node; the bed cannot be used again. */
  dispose(){
    if(this.disposed)return;
    const now=this.ctx.currentTime;
    for(const n of [...this.voices.flatMap(v=>v.nodes),...this.persistent]){
      const source=n as Partial<AudioScheduledSourceNode>;
      if(typeof source.stop==='function'){try{source.stop(now)}catch{/* already stopped */}}
      n.disconnect();
    }
    this.voices.length=0;
    this.persistent.length=0;
    this.disposed=true;
  }
}
