import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {PATROL_BEAM_RADIUS, PATROL_LAMP_OFFSET, PATROL_MAT_WIDTH, type RegionalPatrol} from '../systems/regionalPatrol'

type PaintedPart = [geometry: T.BufferGeometry, color: number]
type GroundHeight = (x: number, z: number) => number

function painted(parts: PaintedPart[]) {
  const faces = parts.map(([source, color]) => {
    const geo = source.index ? source.toNonIndexed() : source
    if (geo !== source) source.dispose()
    const {r,g,b} = new T.Color(color), rgb = new Float32Array(geo.getAttribute('position').count*3)
    for (let i = 0; i < rgb.length; i += 3) { rgb[i]=r;rgb[i+1]=g;rgb[i+2]=b }
    geo.setAttribute('color',new T.BufferAttribute(rgb,3))
    return geo
  })
  const geometry = mergeGeometries(faces)
  for (const geo of faces) geo.dispose()
  return new T.Mesh(geometry,new T.MeshLambertMaterial({vertexColors:true}))
}

const block = (x: number,y: number,z: number,w: number,h: number,d: number) => new T.BoxGeometry(w,h,d).translate(x,y,z)
const oval = (x: number,y: number,z: number,w: number,h: number,d: number) => new T.SphereGeometry(1,9,5).scale(w,h,d).translate(x,y,z)

function cautionMat() {
  const parts: PaintedPart[] = [[block(0,.01,0,PATROL_MAT_WIDTH,.028,1.08),0x28313a]]
  for (let i = 0; i < 11; i++) parts.push([block((i-5)*.58,.028,0,.29,.018,.97),0xffbf50])
  for (const side of [-1,1]) {
    parts.push([block(side*3.36,.037,0,.12,.018,1.06),0xffdda4])
    for (const lead of [-1,1]) {
      parts.push([block(side*3.26,.006,lead*1.24,.24,.014,.91),0xffd184])
    }
  }
  return painted(parts)
}

function dogModel() {
  const parts: PaintedPart[] = [
    [oval(0,.62,-.12,.26,.27,.53),0xa67443],
    [oval(0,.78,.37,.17,.26,.23),0x302b29],
    [oval(0,.88,.6,.18,.19,.22),0xa67443],
    [oval(0,.83,.76,.15,.1,.15),0x463526],
    [block(0,.6,-.01,.53,.32,.23),0x275e78],
    [block(0,.62,-.01,.54,.053,.20),0xf8d886],
    [block(0,.69,-.65,.09,.09,.31).rotateX(-.14),0x6c4b3a],
  ]
  for (const x of [-.13,.13]) {
    parts.push([new T.ConeGeometry(.102,.23,4).translate(x,1.07,.6),0x39302b],
      [oval(x,.91,.781,.029,.022,.024),0x23222b])
  }
  const group = new T.Group()
  group.add(painted(parts))
  const material = new T.MeshLambertMaterial({color:0x84563a})
  const geometry = block(0,-.2,0,.13,.47,.15)
  const legs = new T.InstancedMesh(geometry,material,4)
  legs.instanceMatrix.setUsage(T.DynamicDrawUsage)
  legs.boundingSphere = new T.Sphere(new T.Vector3(0,.25,-.05),.75)
  group.add(legs)
  return {group,legs}
}

function helicopterBody(detailed: boolean) {
  const curved = detailed ? oval : (x: number,y: number,z: number,w: number,h: number,d: number) =>
    new T.SphereGeometry(1,6,3).scale(w,h,d).translate(x,y,z)
  const parts: PaintedPart[] = [
    [curved(0,0,.18,1.03,1.01,1.76),0x2f515b],
    [curved(0,.15,.97,.87,.66,1.03),0x59788e],
    [block(0,.1,-2.42,.35,.42,3.22),0x204d5e],
    [block(0,.54,-3.94,.13,1.45,.42),0xecc065],
    [curved(0,-.87,.72,.25,.18,.25),0xffe9a1],
    [block(-1.09,-1.19,.16,.13,.12,2.86),0x39465b],
    [block(1.09,-1.19,.16,.13,.12,2.86),0x39465b],
  ]
  if (detailed) parts.push(
    [block(0,-.26,.27,2.03,.19,2.15),0xd9c89f],
    [block(0,.99,0,.23,.37,.22),0x283444],
    [block(0,.1,-4.11,.32,.23,.23),0x39465b],
    [block(.22,.1,-4.11,.065,1.24,.13),0x39465b],
    [block(.22,.1,-4.11,.065,.12,1.24),0x39465b],
    [block(0,-1.1,-.67,2.19,.11,.12),0x59616c],
    [block(0,-1.1,.73,2.19,.11,.12),0x59616c],
  )
  return painted(parts)
}

function helicopterModel() {
  const group = new T.Group(), compact = helicopterBody(false)
  const rotor = painted([
    [block(0,0,0,6.7,.055,.29),0x39465b],
    [block(0,.03,0,.28,.055,6.7),0x39465b],
    [block(-3.23,0,0,.28,.057,.29),0xefc45c],
    [block(3.23,0,0,.28,.057,.29),0xefc45c],
  ])
  rotor.position.y=1.2
  group.add(compact,rotor)
  let detail: T.Mesh | undefined
  return {group,rotor,setDetail: (detailed: boolean) => {
    if (detailed && !detail) {
      detail = helicopterBody(true)
      group.add(detail)
    }
    compact.visible = !detailed
    if (detail) detail.visible = detailed
  }}
}

function patrolModels(scene: T.Scene) {
  const mat=cautionMat(),dog=dogModel(),helicopter=helicopterModel()
  const cone = new T.Mesh(new T.ConeGeometry(PATROL_BEAM_RADIUS,1,15,1,true),new T.MeshBasicMaterial({
    color:0xffefad,transparent:true,opacity:0,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,forceSinglePass:true,
  }))
  const pool = beamPool()
  pool.rotation.x=-Math.PI/2
  mat.name='Regional patrol · Caution mat'
  dog.group.name='Regional patrol · Search dog'
  helicopter.group.name='Regional patrol · Searchlight helicopter'
  cone.name='Regional patrol · Searchlight beam'
  pool.name='Regional patrol · Searchlight pool'
  scene.add(mat,dog.group,helicopter.group,cone,pool)
  return {mat,dog,helicopter,cone,pool}
}

/** Fade the pool to its edge with vertex alpha. Keep the shaft and pool at two draws. */
function beamPool() {
  const geometry = new T.CircleGeometry(PATROL_BEAM_RADIUS,20)
  const color = new T.Color(0xffe9a1)
  const rgba = new Float32Array(geometry.attributes.position.count*4)
  for (let i=0;i<rgba.length;i+=4) rgba.set([color.r,color.g,color.b,i===0?1:0],i)
  geometry.setAttribute('color',new T.BufferAttribute(rgba,4))
  return new T.Mesh(geometry,new T.MeshBasicMaterial({
    vertexColors:true,transparent:true,opacity:0,depthWrite:false,blending:T.AdditiveBlending,polygonOffset:true,polygonOffsetFactor:-2,
  }))
}

export class RegionalPatrolView {
  private models?: ReturnType<typeof patrolModels>
  private readonly legPose=new T.Object3D()
  private readonly up=new T.Vector3(0,1,0)
  private readonly lamp=new T.Vector3()
  private readonly shaft=new T.Vector3()
  private legTime = -Infinity

  constructor(private readonly scene: T.Scene, private readonly ground: GroundHeight = () => .05) {}

  private hide() {
    if (!this.models) return
    const {mat,dog,helicopter,cone,pool}=this.models
    mat.visible=dog.group.visible=helicopter.group.visible=cone.visible=pool.visible=false
  }

  update(camera: T.Camera, patrol: RegionalPatrol, outdoor: boolean, time = 0, software = false) {
    const mat=patrol.cautionMat,dog=patrol.searchDog,light=patrol.searchlight
    if (!outdoor || (!mat && !dog && !light)) { this.hide(); return }
    const model=this.models??=patrolModels(this.scene)
    const near = (x: number, z: number, range: number) => (camera.position.x-x)**2 + (camera.position.z-z)**2 < range**2
    if (mat && near(mat.x,mat.z,105)) {
      model.mat.visible=true
      model.mat.position.set(mat.x,(mat.ground??this.ground(mat.x,mat.z))+.03,mat.z)
      model.mat.rotation.y=mat.yaw
      model.mat.scale.x=mat.width/PATROL_MAT_WIDTH
    } else model.mat.visible=false
    if (dog && near(dog.x,dog.z,66)) {
      const gait=1-Math.sin(time*12)**2
      const view=model.dog
      view.group.visible=true
      view.group.position.set(dog.x,this.ground(dog.x,dog.z)+(dog.pace>0?.025*gait:0),dog.z)
      view.group.rotation.y=dog.yaw
      const detailed = !software && near(dog.x,dog.z,32)
      const legTime = dog.pace > 0 ? (detailed ? time : Math.floor(time*15)/15) : -1
      if (legTime !== this.legTime) {
        this.legTime = legTime
        for (let i=0;i<4;i++) {
          this.legPose.position.set(i%2===0?-.18:.18,.48,i<2?-.41:.2)
          this.legPose.rotation.x=Math.sin(legTime*13+(i===0||i===3?0:Math.PI))*Math.min(.36,dog.pace*.13)
          this.legPose.updateMatrix()
          view.legs.setMatrixAt(i,this.legPose.matrix)
        }
        view.legs.instanceMatrix.needsUpdate=true
      }
    } else model.dog.group.visible=false
    if (light && near(light.x,light.z,155)) {
      const helicopter = model.helicopter
      helicopter.group.visible=true
      helicopter.setDetail(!software && near(light.x,light.z,58))
      helicopter.group.position.set(light.x,light.y,light.z)
      helicopter.group.rotation.y=light.yaw
      helicopter.rotor.rotation.y=(time*31)%(2*Math.PI)
      model.pool.visible=light.open
      model.cone.visible=light.open && !software && near(light.targetX,light.targetZ,92)
      if (light.open) {
        const ground=this.ground(light.targetX,light.targetZ)
        model.pool.position.set(light.targetX,ground+.085,light.targetZ)
        model.pool.material.opacity=.38*light.beam
      }
      if (model.cone.visible) {
        this.lamp.set(light.lampX,light.y-PATROL_LAMP_OFFSET,light.lampZ)
        this.shaft.subVectors(this.lamp,model.pool.position)
        const length=this.shaft.length()
        model.cone.position.copy(model.pool.position).lerp(this.lamp,.5)
        model.cone.scale.y=length
        model.cone.quaternion.setFromUnitVectors(this.up,this.shaft.divideScalar(Math.max(.001,length)))
        model.cone.material.opacity=light.beam*.105
      }
    } else model.helicopter.group.visible=model.pool.visible=model.cone.visible=false
  }
}
