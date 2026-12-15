export type BreakInMethod = 'bypass' | 'window';
export type TheftPhase = 'approach' | 'choice' | 'unlocking' | 'claiming' | 'opening' | 'ejecting' | 'boarding';

const chooseSeconds = 12;
const approachSeconds = 5;
const claimSeconds = 5;

/** The animation clock never changes ownership. The game commits at the end of opening. */
export class VehicleTheftSequence {
  phase: TheftPhase = 'approach';
  method: BreakInMethod | null = null;
  private elapsed = 0;

  constructor(readonly locked: boolean, readonly occupied: boolean, readonly online: boolean){}

  choose(method: BreakInMethod){
    if(this.phase!=='choice')return false;
    this.method=method;
    this.enter('unlocking');
    return true;
  }

  confirmClaim(){
    if(this.phase!=='claiming')return false;
    this.enter('opening');
    return true;
  }

  step(dt: number, atDoor: boolean): 'timeout' | 'commit' | 'finish' | undefined{
    this.elapsed+=dt;
    switch(this.phase){
      case 'approach':
        if(atDoor)this.enter(this.locked?'choice':this.online?'claiming':'opening');
        else if(this.elapsed>=approachSeconds)return 'timeout';
        break;
      case 'choice':
        if(this.elapsed>=chooseSeconds)return 'timeout';
        break;
      case 'unlocking':
        if(this.elapsed>=(this.method==='window'?.40:.82))this.enter(this.online?'claiming':'opening');
        break;
      case 'claiming':
        if(this.elapsed>=claimSeconds)return 'timeout';
        break;
      case 'opening':
        if(this.elapsed>=.36){
          this.enter(this.occupied?'ejecting':'boarding');
          return 'commit';
        }
        break;
      case 'ejecting':
        if(this.elapsed>=.60)this.enter('boarding');
        break;
      case 'boarding':
        if(this.elapsed>=.27)return 'finish';
        break;
    }
  }

  private enter(phase: TheftPhase){
    this.phase=phase;
    this.elapsed=0;
  }
}

export function theftAlarm(id: number, method: BreakInMethod){
  const bucket=(Math.imul(id+11,0x45d9f3b)>>>0)%10;
  return bucket<(method==='window'?8:3);
}

export function theftMinimumStars(kind: string, police: boolean){
  if(police||kind==='Patrol')return 3;
  if(kind==='Plane'||kind==='Bus')return 2;
  return 1;
}
