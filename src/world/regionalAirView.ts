import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {airTarget,originalAirSite,type AirSite,type RegionalAir} from '../systems/regionalAir'

const material=new T.MeshLambertMaterial({vertexColors:true,emissive:0x121411,emissiveIntensity:.45,side:T.DoubleSide})
type Part=T.BufferGeometry
const box=(x:number,y:number,z:number,w:number,h:number,d:number,color:number,roll=0)=>
  paint(new T.BoxGeometry(w,h,d).rotateZ(roll),color,x,y,z)
const ball=(x:number,y:number,z:number,w:number,h:number,d:number,color:number)=>
  paint(new T.SphereGeometry(1,9,6).scale(w,h,d),color,x,y,z)
const band=(x:number,y:number,z:number,r:number,thickness:number,color:number)=>
  paint(new T.TorusGeometry(r,thickness,5,40).rotateX(-Math.PI/2),color,x,y,z)

function paint(shape:Part,color:number,x:number,y:number,z:number):Part {
  const geometry=shape.index?shape.toNonIndexed():shape
  if(geometry!==shape)shape.dispose()
  geometry.deleteAttribute('uv')
  const shade=new T.Color(color),count=geometry.attributes.position.count
  const colors=new Float32Array(count*3)
  for(let i=0;i<count;i++)shade.toArray(colors,i*3)
  geometry.setAttribute('color',new T.BufferAttribute(colors,3))
  return geometry.translate(x,y,z)
}

function mesh(name:string,parts:Part[]) {
  const geometry=mergeGeometries(parts)
  parts.forEach(p=>p.dispose())
  const model=new T.Mesh(geometry,material)
  model.name=name
  model.visible=false
  return model
}

function brace(a:T.Vector3,b:T.Vector3,width:number,color:number){
  const axis=b.clone().sub(a),p=a.clone().lerp(b,.5)
  const rotation=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),axis.clone().normalize())
  return paint(new T.BoxGeometry(width,axis.length(),width).applyQuaternion(rotation),color,p.x,p.y,p.z)
}

function rig(jacket:number,cap:number,canopy:boolean) {
  const canvas=canopy?[
    ball(0,2.4,.26,3.6,.45,1.57,0x368499),
    ...[-1,1].flatMap(side=>[
      ball(side*2.47,2.26,.17,1.12,.33,1.38,0xf1b94e),
      brace(new T.Vector3(side*.32,.21,.18),new T.Vector3(side*3.05,2.21,.74),.027,0xd8e2de),
      brace(new T.Vector3(side*.29,.18,-.14),new T.Vector3(side*3.02,2.15,-.62),.027,0xd8e2de),
    ]),
  ]:[]
  if(canopy)return [
    ...canvas,
    ball(0,.42,0,.25,.39,.16,jacket),ball(0,.95,.05,.17,.19,.16,cap),
    box(0,.81,.158,.205,.092,.09,0x704b3a),box(0,.48,-.15,.36,.35,.17,0x2c4b56),
    ...[-1,1].flatMap(side=>[
      box(side*.32,.56,.09,.12,.41,.12,jacket,side*.43),
      box(side*.128,-.1,.05,.146,.49,.18,0x354850,side*.06),
      box(side*.13,-.38,.11,.153,.10,.22,0x28353a),
    ]),
  ]
  return [
    ball(0,.02,.13,.23,.15,.37,jacket),ball(0,-.017,.64,.176,.17,.169,cap),
    box(0,-.109,.712,.209,.045,.145,0x704b3a),box(0,.152,.12,.31,.148,.44,0x2c4b56),
    ...[-1,1].flatMap(side=>[
      box(side*.39,.022,.235,.48,.111,.137,jacket,side*.11),
      box(side*.61,.037,.295,.115,.115,.13,0x405258),
      box(side*.14,.003,-.29,.145,.146,.49,0x354850),
      box(side*.145,.06,-.59,.15,.131,.23,0x28353a),
    ]),
  ]
}

export class RegionalAirView {
  private readonly field=mesh('Orchard Air Club landing pad',[
    paint(new T.CylinderGeometry(airTarget.radius,airTarget.radius,.04,36),0x858d62,6,-.032,6),
    band(6,.023,6,airTarget.radius-.15,.09,0xf6deb1),band(6,.022,6,2.4,.075,0xf4dc9a),
    box(6,.012,6,3.8,.022,.3,0xf4dc9a),box(6,.012,6,.3,.021,3.8,0xf4dc9a),
    box(-2,.82,-2,.12,1.7,.12,0x374e53),box(2,.82,-2,.12,1.7,.12,0x374e53),
    box(0,1.48,-2,4.45,.72,.19,0x315d66),box(0,1.79,-1.89,4.57,.08,.06,0xf5d290),
    box(0,1.09,-1.88,3.5,.12,.06,0x72a4a1),box(0,.82,-1.9,.11,.35,.08,0xf5d290),
    ...Array.from({length:4},(_,i)=>{
      const a=Math.PI*i/2
      return box(6+Math.cos(a)*11.5,.07,6+Math.sin(a)*11.5,.33,.14,.33,0xe8b350)
    }),
  ])
  private readonly diveRowan=mesh('Rowan · skydiving gear',rig(0xc57236,0x31565a,false))
  private readonly diveDrew=mesh('Drew · skydiving gear',rig(0x457e83,0x845538,false))
  private readonly canopyRowan=mesh('Rowan · open canopy',rig(0xc57236,0x31565a,true))
  private readonly canopyDrew=mesh('Drew · open canopy',rig(0x457e83,0x845538,true))
  private readonly glider=mesh('Orchard meter-class glider',[
    ball(0,.06,.28,.37,.3,2.24,0xe6e2cb),ball(0,.27,.95,.29,.29,.83,0x345c71),
    box(0,.015,.36,7.8,.15,1.23,0xe7e9dc),box(0,.04,.96,7.85,.15,.13,0x5494a1),
    ...[-1,1].map(side=>box(side*3.59,.052,.33,.65,.17,1.2,0xe28b41)),
    box(0,.2,-1.86,2.52,.105,.44,0xe6e2cb),box(0,.53,-1.77,.105,.74,.49,0x5494a1),
    box(0,-.23,.53,.27,.22,.26,0x374247),box(0,-.15,-1.3,.13,.16,.17,0x374247),
  ])
  private readonly actors=[this.diveRowan,this.diveDrew,this.canopyRowan,this.canopyDrew,this.glider]
  private readonly aim=new T.Vector3()

  constructor(scene:T.Scene,private readonly site:AirSite=originalAirSite){
    this.field.position.set(site.field.x,site.height,site.field.z)
    this.field.matrixAutoUpdate=false;this.field.updateMatrix()
    scene.add(this.field,...this.actors)
  }

  update(camera:T.Camera,air:RegionalAir,alpha:number,outdoor:boolean,drew=false){
    const {x,y,z}=camera.position
    this.field.visible=outdoor&&(x-this.site.field.x)**2+(z-this.site.field.z)**2+(y-this.site.height)**2*.18<150**2
    for(const actor of this.actors)actor.visible=false
    if(!outdoor||!air.stage)return
    const model=air.stage==='glide'?this.glider:air.stage==='canopy'?(drew?this.canopyDrew:this.canopyRowan):(drew?this.diveDrew:this.diveRowan)
    const pose=air.sample(alpha)
    model.position.set(pose.x,pose.y,pose.z)
    model.rotation.set(-pose.pitch,pose.yaw,pose.roll,'YXZ')
    model.visible=true
  }

  camera(camera:T.PerspectiveCamera,air:RegionalAir,alpha:number,elevation=.2){
    const pose=air.sample(alpha),sin=Math.sin(pose.yaw),cos=Math.cos(pose.yaw)
    const orbit=air.stage==='glide'?12.8:9.2
    const height=4.5+Math.max(0,elevation)*6
    camera.position.set(pose.x-sin*orbit,pose.y+height,pose.z-cos*orbit)
    camera.up.set(0,1,0)
    this.aim.set(pose.x+sin*5.7,Math.max(-2,pose.y-4.1-Math.max(0,elevation)*8),pose.z+cos*5.7)
    camera.lookAt(this.aim)
  }
}
