// Lamp state of one glb vehicle for one frame. Pure, so it is unit tested.

/** Bits of the per-instance lamp mask read by the body shader. */
export const Lamp={
  head:1,tail:2,brake:4,reverse:8,indicatorLeft:16,indicatorRight:32,beaconRed:64,beaconBlue:128,drl:256,
  /** Not a lamp: shows the body's trim part (style 27, the Pickup's tailgate bike pad). */
  trim:512,
} as const;

export type LampInput=Readonly<{
  /** 0 day .. 1 night, as Models.roadNight. */
  night:number;
  braking:boolean;reverse:boolean;
  /** Road-wheel steering angle in radians, + turns toward +x (the car's left). */
  steer:number;
  /** Forward speed, m/s. */
  speed:number;
  /** Game time, seconds. */
  time:number;
  id:number;
  /** Stock patrol car: light bar flashes. */
  patrol:boolean;
  /** A street car that the AI drives (holds the brake when stopped). */
  traffic:boolean;
  /** Driver door open: hazards. */
  doorOpen:boolean;
  /** Wrecked (damage 100): hazards. */
  wrecked:boolean;
}>;

const fract=(v:number)=>v-Math.floor(v);

/** Headlights switch on at the same dusk level as the primitive cars. */
export const headlightNight=.38;
/** Indicators show for a turn sharper than this wheel angle below `indicatorSpeed`. */
export const indicatorSteer=.16;
export const indicatorSpeed=9.5;

export function lampMask(s:LampInput){
  let mask:number=Lamp.drl;
  const lights=s.night>headlightNight;
  if(lights)mask|=Lamp.head|Lamp.tail;
  if(s.braking||s.traffic&&Math.abs(s.speed)<.4)mask|=Lamp.brake;
  if(s.reverse)mask|=Lamp.reverse;
  // 1.5 Hz with a per-car phase, on for half the cycle.
  const blink=fract(s.time*1.5+s.id*.137)<.5;
  if(blink){
    if(s.doorOpen||s.wrecked)mask|=Lamp.indicatorLeft|Lamp.indicatorRight;
    else if(Math.abs(s.speed)<indicatorSpeed&&Math.abs(s.steer)>indicatorSteer)
      mask|=s.steer>0?Lamp.indicatorLeft:Lamp.indicatorRight;
  }
  if(s.patrol){
    // Alternating double flash, about 1.7 cycles a second.
    const phase=fract(s.time*1.7+s.id*.31);
    const flash=(p:number)=>p<.09||p>=.15&&p<.24;
    if(flash(phase))mask|=Lamp.beaconRed;
    if(flash(fract(phase+.5)))mask|=Lamp.beaconBlue;
  }
  return mask;
}

/**
 * The wheel angle a car that has no steering model shows (traffic follows a
 * path by turning its yaw): the bicycle-model angle for the yaw rate.
 */
export function steerFromYawRate(yawRate:number,speed:number,wheelbase:number){
  const v=Math.abs(speed);
  if(v<.3)return 0;
  const angle=Math.atan(wheelbase*yawRate/Math.max(v,1))*Math.sign(speed);
  return Math.max(-.6,Math.min(.6,angle));
}
