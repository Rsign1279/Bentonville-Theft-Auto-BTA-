import {pursuitTuning as tuning} from './pursuitConfig';
import {WORLD_EDGE, WORLD_WEST} from '../world/campuses';

export type PursuitPoint = {x:number;z:number;yaw:number;speed:number;riding?:boolean};
type Report = {point:PursuitPoint; heat:number; due:number; witness:string};
export type PursuitReportSave = {
  version:1;
  pending:{point:PursuitPoint; heat:number; remaining:number; witness:string}[];
};
const heatLimit=tuning.heatPerStar*2.3;
const object=(value:unknown):Record<string,unknown> =>
  value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{};
const finite=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value);
const validWitness=(value:unknown):value is string=>typeof value==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(value);

function reportPoint(value:unknown):PursuitPoint|null {
  const {x,z,yaw,speed,riding}=object(value);
  if(!finite(x)||!finite(z)||!finite(yaw)||!finite(speed)||x<WORLD_WEST||x>WORLD_EDGE||Math.abs(z)>WORLD_EDGE)return null;
  return {x,z,yaw:Math.abs(yaw)<=Math.PI?yaw:Math.atan2(Math.sin(yaw),Math.cos(yaw)),
    speed:Math.max(-160,Math.min(160,speed)),...(typeof riding==='boolean'?{riding}:{})};
}

/** Radio dispatch receives a snapshot of the offense, not the player's live position. */
export class PursuitReports {
  private readonly pending: Report[] = [];
  private readonly byWitness = new Map<string, Report>();

  get count(){return this.pending.length;}

  reset() {
    this.pending.length=0;
    this.byWitness.clear();
  }

  call(now:number, witness:string, heat:number, location:PursuitPoint) {
    if(!finite(now)||!validWitness(witness)||!finite(heat)||heat<=0)return false;
    const point=reportPoint(location);
    if(!point)return false;
    const previous=this.byWitness.get(witness);
    if(previous){
      previous.heat=Math.min(heatLimit,previous.heat+heat);
      previous.point=point;
      return false;
    }
    if(this.pending.length>=tuning.witnessLimit)return false;
    const report={point,heat:Math.min(heatLimit,heat),due:now+tuning.witnessDelay,witness};
    this.pending.push(report);
    this.byWitness.set(witness,report);
    return true;
  }

  save(now:number):PursuitReportSave {
    return {version:1,pending:finite(now)?this.pending.map(({point,heat,due,witness})=>({
      point:{...point},heat,remaining:Math.max(0,Math.min(tuning.witnessDelay,due-now)),witness,
    })):[]};
  }

  load(raw:unknown, now:number) {
    this.reset();
    const data=object(raw);
    if(data.version!==1||!Array.isArray(data.pending)||!finite(now))return;
    for(const value of data.pending.slice(0,tuning.witnessLimit)){
      const {point:location,heat,remaining,witness}=object(value);
      if(!validWitness(witness)||this.byWitness.has(witness)||!finite(heat)||heat<=0||!finite(remaining)||remaining<0)continue;
      const point=reportPoint(location);
      if(!point)continue;
      const report={point,heat:Math.min(heatLimit,heat),due:now+Math.min(tuning.witnessDelay,remaining),witness};
      this.pending.push(report);
      this.byWitness.set(witness,report);
    }
    this.pending.sort((a,b)=>a.due-b.due);
  }

  onPhone(witness:string) { return this.byWitness.get(witness)?.point; }

  dispatch(now:number, receive:(heat:number,point:PursuitPoint)=>void) {
    while(this.pending.length&&this.pending[0].due<=now){
      const report=this.pending.shift()!;
      this.byWitness.delete(report.witness);
      receive(report.heat,report.point);
    }
  }
}
