// The contract bot's steering law, shared by the browser playthrough (tools/playthrough.mjs runs it
// inside the page) and the Node heist drive (tools/heist-drive.test.mjs runs it against the real
// vehicle physics and city solids). Extracted unchanged from playthrough.mjs in round seven.
//
// createRide must stay self-contained (no imports, no outer variables): playthrough.mjs sends
// its source text into the page and rebuilds it there.

/**
 * One ride along waypoints [x, z, arrival radius = 4, top speed = limit]. Call step(s, around)
 * once per frame with the game's debug state s (x, z, yaw, speed, vehicle, damage, stars, screen,
 * modal, odometer, mission.time) and around() returning trafficAround()'s {vehicles, pedestrians}.
 * step returns {keys} to hold this frame, {keys:null} to leave the keys as they are, {done} with
 * interrupted (the waypoint index when haltForWanted saw a star), or {fail} with the reason.
 * caps: {legSeconds, noProgressSeconds, recoveries}.
 */
export function createRide({points,limit=22,stop=true,allowResult=false,watchEscape=false,cautious=false,haltForWanted=false,caps}){
  let i=0,progress=0,reverseUntil=0,origin=null,start=null,firstPursuit=null;
  // Progress: at least 0.5 m closer to the waypoint over a 2 s window.
  // Recovery: throttle held under 0.4 m/s for 2.5 s backs off 1.2 s with
  // the opposite lock, at most caps.recoveries times per leg.
  let windowAt=null,windowDistance=Infinity,stallSince=null,recoveries=0,recoverSteer=null,lastSteer=null;
  // Round seven: a car coming the other way in our path (the receiver corner is driven on the
  // left, to stop at the north kerb) stops for us, being in its lane, and we stopped for it: a
  // standoff until the no-progress cap. The bot keeps right past such a car at a crawl, backing
  // off first when the two are nose to nose.
  let blockedSince=null;
  const bot={route:[],escapedInCar:null,stalls:0,passes:0,backoffs:0,get waypoint(){return i},get recoveries(){return recoveries}};
  const fail=message=>({fail:message+(firstPursuit?' First pursuit state '+JSON.stringify(firstPursuit):'')});
  bot.step=(s,around)=>{
    const now=s.mission.time;
    if(start===null){start=now;progress=now;}
    if(allowResult&&s.screen==='modal'&&s.modal==='result')return {done:true};
    if(haltForWanted&&s.stars)return {done:true,interrupted:i};
    const [x,z,r=4,max=limit]=points[i],d=Math.hypot(s.x-x,s.z-z),final=i===points.length-1;
    if(s.screen!=='playing'||!s.vehicle||s.damage>=100)return fail(`Interrupted driving to ${x},${z}: ${JSON.stringify(s)}`);
    if(s.stars&&!firstPursuit)firstPursuit={x:s.x,z:s.z,speed:s.speed,damage:s.damage,stars:s.stars};
    if(watchEscape&&!bot.escapedInCar&&s.stars===0&&Math.abs(s.speed)>.5){
      bot.escapedInCar={x:s.x,z:s.z,vehicle:s.vehicle,speed:s.speed,odometer:s.odometer};
    }
    if(d<r&&(!final||!stop||Math.abs(s.speed)<1.15)){
      origin=[x,z];progress=now;windowAt=null;stallSince=null;
      bot.route.push({waypoint:++i,x:s.x,z:s.z,damage:s.damage,stars:s.stars});
      if(i===points.length)return {done:true};
      return {keys:null};
    }
    if(windowAt===null){windowAt=now;windowDistance=d;}
    else if(now-windowAt>=2){if(windowDistance-d>=.5)progress=now;windowAt=now;windowDistance=d;}
    const cap=now-start>caps.legSeconds?`leg time cap ${caps.legSeconds} s`:now-progress>caps.noProgressSeconds?`no-progress cap ${caps.noProgressSeconds} s`:'';
    if(cap)return fail(`Stuck on waypoint ${i+1}/${points.length} (${x},${z}), ${cap} fired after ${recoveries} recoveries: ${JSON.stringify(s)}`);
    let tx=x,tz=z;
    if(cautious){
      origin??=[s.x,s.z];const dx=x-origin[0],dz=z-origin[1],len=Math.hypot(dx,dz);
      if(len>10){const t=Math.min(1,Math.max(0,((s.x-origin[0])*dx+(s.z-origin[1])*dz)/(len*len))+9/len);tx=origin[0]+dx*t;tz=origin[1]+dz*t;}
    }
    const sn=Math.sin(s.yaw),cs=Math.cos(s.yaw),speed=Math.abs(s.speed);
    const neighbors=around();
    const passing=(neighbors?.vehicles??[]).find(v=>{
      const dx=v.x-s.x,dz=v.z-s.z,ahead=dx*sn+dz*cs,side=dx*cs-dz*sn;
      return ahead>-3&&ahead<18&&Math.abs(side)<3.2&&Math.cos(v.yaw-s.yaw)<-.5;
    })??null;
    // Aim 4.3 m off its left side (our right; about the next lane), in its own frame so the aim does
    // not swing as we turn: abreast of it while it is well ahead, then on past it as we draw level.
    if(passing){
      const c=Math.cos(passing.yaw),n=Math.sin(passing.yaw);
      const past=Math.min(5,Math.max(0,6-((passing.x-s.x)*sn+(passing.z-s.z)*cs)));
      tx=passing.x+c*4.3-n*past;tz=passing.z-n*4.3-c*past;
    }
    const difference=Math.atan2(tx-s.x,tz-s.z)-s.yaw;
    const angle=Math.atan2(Math.sin(difference),Math.cos(difference)),abs=Math.abs(angle),keys=[];
    if(i>0&&d>r&&abs>2.35&&Math.abs(s.speed)<3.5&&now-progress>2.4&&now>reverseUntil+.9){reverseUntil=now+1.05;recoverSteer=null;}
    if(now>=reverseUntil&&lastSteer!==null&&lastSteer.throttle&&Math.abs(s.speed)<.4)stallSince??=now;else if(now>=reverseUntil)stallSince=null;
    if(passing&&now>=reverseUntil){
      const dx=passing.x-s.x,dz=passing.z-s.z,ahead=dx*sn+dz*cs,side=dx*cs-dz*sn;
      if(ahead<6.5&&Math.abs(side)<3&&speed<.4)blockedSince??=now;else blockedSince=null;
      if(blockedSince!==null&&now-blockedSince>=.5){blockedSince=stallSince=null;reverseUntil=now+1.2;recoverSteer=null;bot.backoffs++}
    }else if(now>=reverseUntil)blockedSince=null;
    if(stallSince!==null&&now-stallSince>=2.5){
      bot.stalls++;
      if(recoveries>=caps.recoveries)return fail(`Stuck on waypoint ${i+1}/${points.length} (${x},${z}), recovery cap ${caps.recoveries} reversals fired: ${JSON.stringify(s)}`);
      recoveries++;stallSince=null;reverseUntil=now+1.2;
      // Back off with the wheel turned the other way from the lock that wedged the car.
      recoverSteer=lastSteer.steer==='KeyA'?'KeyD':lastSteer.steer==='KeyD'?'KeyA':(angle>0?'KeyD':'KeyA');
    }
    const reversing=now<reverseUntil;
    let target=final&&stop&&d<r?0:Math.min(max,abs>1.2?4.2:abs>.62?6.5:abs>.28?9.8:max,
      final&&stop?Math.sqrt(Math.max(0,d-r*.72)*12):Infinity);
    if(passing){
      // A crawl past it, slower while still closing on it without the room to clear it.
      const dx=passing.x-s.x,dz=passing.z-s.z,ahead=dx*sn+dz*cs,side=dx*cs-dz*sn;
      target=Math.min(target,Math.abs(side)<3.3&&ahead>0&&ahead<8?1.2:2.5);
    }
    for(const v of neighbors?.vehicles??[]){
      if(v===passing)continue;
      const dx=v.x-s.x,dz=v.z-s.z,ahead=dx*sn+dz*cs,side=dx*cs-dz*sn,along=v.vx*sn+v.vz*cs,cross=v.vx*cs-v.vz*sn;
      const futureSide=side+cross*Math.min(cautious?1.55:.60,Math.max(0,ahead)/Math.max(4,speed));
      if(ahead>0&&ahead<Math.max(cautious?16:10,speed*.62+6)&&(Math.abs(side)<(s.vehicle==='Bike'?1.7:2.15)||Math.abs(futureSide)<2.05))
        target=Math.min(target,Math.max(0,Math.min(along,12)+Math.max(0,ahead-4.8)*1.15));
      if(cautious&&Math.abs(cross)>.8){
        const crossing=-side/cross;
        if(crossing>0&&crossing<2.2&&Math.abs(ahead+(along-speed)*crossing)<5)
          target=Math.min(target,Math.max(0,(ahead-4.8)*1.15));
      }
    }
    for(const p of neighbors?.pedestrians??[]){
      const dx=p.x-s.x,dz=p.z-s.z,ahead=dx*sn+dz*cs;
      if(cautious&&ahead>0&&ahead<speed*.82+6&&Math.abs(dx*cs-dz*sn)<2.55)
        target=Math.min(target,Math.max(0,(ahead-3.1)*1.35));
      else if(ahead>0&&ahead<Math.max(5,speed*.52+2)&&Math.abs(dx*cs-dz*sn)<1.82)
        target=Math.min(target,Math.max(0,(ahead-1.95)*1.7));
    }
    if(passing)bot.passes++;
    // Back off no faster than 2.5 m/s: reversing blind at speed is how people got struck (the
    // game counts contact above 3.5 m/s either way).
    if(reversing){if(s.speed>-2.5)keys.push('KeyS');}
    else if(s.speed>target+(s.vehicle==='Bike'?2.6:1.25))keys.push(s.vehicle==='Bike'&&target>=1?'Space':'KeyS');
    else if(s.speed<target-.25)keys.push(target>0?'KeyW':s.speed>.55?'KeyS':'Space');
    if(reversing&&recoverSteer)keys.push(recoverSteer);
    else if(abs>.085&&target>0)keys.push((angle>0)!==reversing?'KeyA':'KeyD');
    if(!reversing)recoverSteer=null;
    lastSteer={throttle:keys.includes('KeyW'),steer:keys.find(k=>k==='KeyA'||k==='KeyD')??null};
    return {keys};
  };
  return bot;
}

/** Source text of createRide, rebuilt in the page by playthrough.mjs. */
export const createRideSource=createRide.toString();

/** game.ts trafficAround() (radius 30 m round the player), for a Node world. */
export function trafficAround(cars,peds,player,car,radius=30){
  return {
    vehicles:cars.filter(v=>v.active&&v!==car&&!v.police&&Math.hypot(v.x-player.x,v.z-player.z)<radius).map(v=>({x:v.x,z:v.z,vx:v.vx,vz:v.vz,yaw:v.yaw})),
    pedestrians:peds.filter(p=>p.stun<=0&&Math.hypot(p.x-player.x,p.z-player.z)<radius).map(p=>({x:p.x,z:p.z})),
  };
}

/** input.ts driving from held key codes (keyboard scheme). */
export function drivingFromKeys(keys){
  const down=k=>keys.includes(k);
  return {throttle:+down('KeyW'),brake:+down('KeyS'),steer:+down('KeyD')-+down('KeyA'),handbrake:down('Space')||down('ShiftLeft')};
}
