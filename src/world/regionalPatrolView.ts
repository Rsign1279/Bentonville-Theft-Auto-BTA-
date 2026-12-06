import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import type {RegionalPatrol} from '../systems/regionalPatrol'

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
  const parts: PaintedPart[] = [[block(0,.01,0,6.9,.028,1.08),0x28313a]]
  for (let i = 0; i < 11; i++) parts.push([block((i-5)*.58,.028,0,.29,.018,.97),0xffbf50])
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
  legs.frustumCulled=false
  group.add(legs)
  return {group,legs}
}

function helicopterModel() {
  const group = new T.Group()
  group.add(painted([
    [oval(0,0,.18,1.03,1.01,1.76),0x2f515b],
    [oval(0,.15,.97,.87,.66,1.03),0x59788e],
    [block(0,.1,-2.42,.35,.42,3.22),0x204d5e],
    [block(0,.54,-3.94,.13,1.45,.42),0xecc065],
    [block(0,-.26,.27,2.03,.19,2.15),0xd9c89f],
    [block(0,.99,0,.23,.37,.22),0x283444],
    [oval(0,-.87,.72,.25,.18,.25),0xffe9a1],
  ]))
  const rotor = painted([
    [block(0,0,0,6.7,.055,.29),0x39465b],
    [block(0,.03,0,.28,.055,6.7),0x39465b],
    [block(-3.23,0,0,.28,.057,.29),0xefc45c],
    [block(3.23,0,0,.28,.057,.29),0xefc45c],
  ])
  rotor.position.y=1.2
  group.add(rotor)
  return {group,rotor}
}

function patrolModels(scene: T.Scene) {
  const mat=cautionMat(),dog=dogModel(),helicopter=helicopterModel()
  const cone = new T.Mesh(new T.ConeGeometry(6.8,1,15,1,true),new T.MeshBasicMaterial({
    color:0xffefad,transparent:true,opacity:0,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,
  }))
  const pool = new T.Mesh(new T.CircleGeometry(6.6,19),new T.MeshBasicMaterial({
    color:0xffe9a1,transparent:true,opacity:0,depthWrite:false,blending:T.AdditiveBlending,polygonOffset:true,polygonOffsetFactor:-2,
  }))
  pool.rotation.x=-Math.PI/2
  mat.name='Regional patrol · Caution mat'
  dog.group.name='Regional patrol · Search dog'
  helicopter.group.name='Regional patrol · Searchlight helicopter'
  cone.name='Regional patrol · Searchlight beam'
  pool.name='Regional patrol · Searchlight pool'
  scene.add(mat,dog.group,helicopter.group,cone,pool)
  return {mat,dog,helicopter,cone,pool}
}

export class RegionalPatrolView {
  private models?: ReturnType<typeof patrolModels>
  private readonly legPose=new T.Object3D()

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
      model.mat.position.set(mat.x,this.ground(mat.x,mat.z)+.06,mat.z)
      model.mat.rotation.y=mat.yaw
    } else model.mat.visible=false
    if (dog && near(dog.x,dog.z,66)) {
      const gait=1-Math.sin(time*12)**2
      const view=model.dog
      view.group.visible=true
      view.group.position.set(dog.x,this.ground(dog.x,dog.z)+(dog.pace>0?.025*gait:0),dog.z)
      view.group.rotation.y=dog.yaw
      for (let i=0;i<4;i++) {
        this.legPose.position.set(i%2===0?-.18:.18,.48,i<2?-.41:.2)
        this.legPose.rotation.x=Math.sin(time*13+(i===0||i===3?0:Math.PI))*Math.min(.36,dog.pace*.13)
        this.legPose.updateMatrix()
        view.legs.setMatrixAt(i,this.legPose.matrix)
      }
      view.legs.instanceMatrix.needsUpdate=true
    } else model.dog.group.visible=false
    if (light && near(light.x,light.z,155)) {
      const ground=this.ground(light.x,light.z)
      const height=light.y
      model.helicopter.group.visible=model.pool.visible=true
      model.helicopter.group.position.set(light.x,ground+height,light.z)
      model.helicopter.group.rotation.y=light.yaw
      model.helicopter.rotor.rotation.y=(time*31)%(2*Math.PI)
      model.pool.position.set(light.x,ground+.085,light.z)
      model.pool.material.opacity=.17*light.beam
      model.cone.visible=!software
      if (!software) {
        model.cone.position.set(light.x,ground+height/2,light.z)
        model.cone.scale.y=height
        model.cone.material.opacity=light.beam*.075
      }
    } else model.helicopter.group.visible=model.pool.visible=model.cone.visible=false
  }
}
