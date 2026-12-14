import {angleDelta,clamp} from '../core/time'

export const airfield = {name:'Orchard Air Club',x:1118,z:977,yaw:Math.PI/2} as const
export const airTarget = {x:1124,z:983,radius:12} as const
export type AirSite = {
  field:{name:string;x:number;z:number;yaw:number}
  target:{x:number;z:number;radius:number}
  height:number
  heading:number
}
export const originalAirSite:AirSite = {field:airfield,target:airTarget,height:0,heading:0}
export type AirMode = 'skydive' | 'glider'
export type AirStage = 'freefall' | 'canopy' | 'glide'
export interface AirPose {
  x:number; y:number; z:number; yaw:number; pitch:number; roll:number; speed:number
}
export type AirSweep = (from:Readonly<AirPose>, to:Readonly<AirPose>, stage:AirStage) =>
  {fraction:number;landable:boolean}|null
type AirResult = {x:number;z:number;yaw:number;score:number;cash:number;reason:'landed'|'assisted'|'cancelled'}
type AirSave = {version:1;best:Record<AirMode,number>;paid:Record<AirMode,boolean>}
type Wind = {x:number;z:number}
const modes = ['skydive','glider'] as const
const maxRadius = 188
const maxSeconds = 80
const initialPose=(site:AirSite):AirPose=>({x:site.field.x,y:site.height,z:site.field.z,yaw:site.field.yaw,pitch:0,roll:0,speed:0})
const finite = (value:number,limit:number) => Number.isFinite(value) ? clamp(value,-limit,limit) : 0
const mix = (a:number,b:number,t:number) => a+(b-a)*t
const approach = (from:number,to:number,rate:number,dt:number) => mix(from,to,-Math.expm1(-rate*dt))

export class RegionalAir {
  private readonly current:AirPose
  private readonly previous:AirPose
  private readonly interpolated:AirPose
  private activeMode:AirMode|null = null
  private flightStage:AirStage|null = null
  private descent = 0
  private elapsed = 0
  private best:AirSave['best'] = {skydive:0,glider:0}
  private paid:AirSave['paid'] = {skydive:false,glider:false}

  constructor(readonly site:AirSite=originalAirSite){
    this.current=initialPose(site)
    this.previous=initialPose(site)
    this.interpolated=initialPose(site)
  }

  get mode() {return this.activeMode}
  get stage() {return this.flightStage}
  get pose():Readonly<AirPose> {return this.current}
  get safeExit() {return {x:this.site.field.x,z:this.site.field.z,yaw:this.site.field.yaw}}

  near(x:number,z:number) {return (x-this.site.field.x)**2+(z-this.site.field.z)**2<=6.5**2}

  launch(mode:AirMode,x:number,z:number) {
    if(this.activeMode||!this.near(x,z)||!modes.includes(mode))return false
    const dive=mode==='skydive'
    this.activeMode=mode
    this.flightStage=dive?'freefall':'glide'
    this.elapsed=0
    this.descent=dive?-8:-2.7
    const {heading:yaw,height,target}=this.site, distance=dive?114:162
    Object.assign(this.current,{
      x:target.x-Math.sin(yaw)*distance,y:height+(dive?126:59),z:target.z-Math.cos(yaw)*distance,
      yaw,pitch:0,roll:0,speed:dive?13:21,
    })
    Object.assign(this.previous,this.current)
    return true
  }

  deploy() {
    if(this.flightStage!=='freefall')return false
    this.flightStage='canopy'
    return true
  }

  sample(alpha:number):Readonly<AirPose> {
    const a=this.previous,b=this.current,r=this.interpolated
    const t=Number.isFinite(alpha)?clamp(alpha,0,1):1
    r.x=mix(a.x,b.x,t);r.y=mix(a.y,b.y,t);r.z=mix(a.z,b.z,t)
    r.yaw=a.yaw+angleDelta(a.yaw,b.yaw)*t
    r.pitch=mix(a.pitch,b.pitch,t);r.roll=mix(a.roll,b.roll,t);r.speed=mix(a.speed,b.speed,t)
    return r
  }

  abort():AirResult|null {
    if(!this.activeMode)return null
    return this.finish('cancelled')
  }

  step(dt:number,input:{steer:number;trim:number},wind:Wind,
    canLand?:(x:number,z:number,y:number)=>boolean,collide?:AirSweep):AirResult|null {
    if(!this.flightStage||!Number.isFinite(dt)||dt<=0||dt>.125)return null
    Object.assign(this.previous,this.current)
    this.elapsed+=dt
    const p=this.current
    if(this.flightStage==='freefall'&&p.y-this.site.height<=29)this.deploy()
    const canopy=this.flightStage==='canopy',freefall=this.flightStage==='freefall'
    const steer=finite(input.steer,1),trim=finite(input.trim,1)
    const turnRate=canopy?1.03:freefall?.74:.65
    p.yaw=(p.yaw+turnRate*steer*dt+Math.PI*3)%(Math.PI*2)-Math.PI
    p.roll=approach(p.roll,-steer*(freefall?.32:.55),5,dt)
    p.pitch=approach(p.pitch,trim*(canopy?.12:.29),4,dt)
    const speed=canopy?8.4-2.1*trim:freefall?14+2.7*trim:21-4.5*trim
    const sink=canopy?-3.85+1.2*trim:freefall?-26+3.5*trim:-4.7+4.8*trim
    p.speed=approach(p.speed,speed,canopy?2.9:2.3,dt)
    this.descent=approach(this.descent,sink,canopy?4.8:2.6,dt)
    if(p.y-this.site.height>133)this.descent=Math.min(this.descent,-1.0)
    const drift=canopy?.68:freefall?.25:.44
    p.x+=(Math.sin(p.yaw)*p.speed+finite(wind.x,16)*drift)*dt
    p.z+=(Math.cos(p.yaw)*p.speed+finite(wind.z,16)*drift)*dt
    p.y+=this.descent*dt

    const hit=collide?.(this.previous,p,this.flightStage)
    if(hit){
      const fraction=Number.isFinite(hit.fraction)?clamp(hit.fraction,0,1):0
      const descending=p.y<this.previous.y
      p.x=mix(this.previous.x,p.x,fraction);p.y=mix(this.previous.y,p.y,fraction);p.z=mix(this.previous.z,p.z,fraction)
      return this.finish(hit.landable&&descending&&this.canLand(p,canLand)?'landed':'assisted')
    }
    if(this.elapsed>=maxSeconds||(p.x-this.site.field.x)**2+(p.z-this.site.field.z)**2>maxRadius**2)return this.finish('assisted')
    if(collide||p.y-this.site.height>.45)return null
    return this.finish(this.canLand(p,canLand)?'landed':'assisted')
  }

  private canLand(p:AirPose,check?:(x:number,z:number,y:number)=>boolean) {
    return check?.(p.x,p.z,p.y)??Math.hypot(p.x-this.site.target.x,p.z-this.site.target.z)<30
  }

  private finish(reason:AirResult['reason']):AirResult {
    const {x,z,yaw}=this.current,mode=this.activeMode!
    const distance=Math.hypot(x-this.site.target.x,z-this.site.target.z)
    const score=reason==='landed'?Math.max(0,Math.round(100-distance*(100/(2.2*this.site.target.radius)))):0
    const cash=score>=55&&!this.paid[mode]?(mode==='skydive'?62:76):0
    this.best[mode]=Math.max(score,this.best[mode])
    if(cash)this.paid[mode]=true
    this.activeMode=null;this.flightStage=null
    return {...(reason==='landed'?{x,z,yaw}:this.safeExit),score,cash,reason}
  }

  save():AirSave {return {version:1,best:{...this.best},paid:{...this.paid}}}

  load(raw:unknown) {
    this.abort()
    const input=raw as Partial<AirSave>|null
    for(const mode of modes){
      const score=input?.version===1?input.best?.[mode]:undefined
      this.best[mode]=typeof score==='number'&&Number.isFinite(score)?Math.round(clamp(score,0,100)):0
      this.paid[mode]=input?.version===1&&input.paid?.[mode]===true
    }
  }
}
