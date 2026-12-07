import * as T from 'three'
import type {Fabric} from './props'

type Point = [x: number, y: number, z: number]
type Quad = [Point, Point, Point, Point]
type UV = [u0: number, v0: number, u1: number, v1: number]
type Plan = {x:number; z:number; width:number; depth:number; yaw:number}

const concrete = 0xc5c0ad
const pier = 0x9b9887
const glazing = [0x667f80, 0x748d8a, 0x789495, 0x688385]
const frame = 0x566564
const copperTile: UV = [.012, .02, .488, .98]
const concreteTile: UV = [.512, .02, .988, .98]

function place({x,z,yaw}:Plan, u:number, y:number, v:number):Point {
  const c = Math.cos(yaw), s = Math.sin(yaw)
  return [x+u*c+v*s,y,z-u*s+v*c]
}

/** The roof and the sloped concrete abutments share one locally culled draw. */
class PavilionSurfaces {
  private positions: number[] = []
  private colors: number[] = []
  private uvs: number[] = []
  private indices: number[] = []

  quad(points: Quad, color: number, [u0,v0,u1,v1]: UV) {
    const first = this.positions.length/3
    const tint = new T.Color(color)
    for (const p of points) {
      this.positions.push(...p)
      this.colors.push(tint.r,tint.g,tint.b)
    }
    this.uvs.push(u0,v0,u0,v1,u1,v1,u1,v0)
    this.indices.push(first,first+1,first+2,first,first+2,first+3)
  }

  addTo(f:Fabric) {
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position',new T.Float32BufferAttribute(this.positions,3))
    geometry.setAttribute('color',new T.Float32BufferAttribute(this.colors,3))
    geometry.setAttribute('uv',new T.Float32BufferAttribute(this.uvs,2))
    geometry.setIndex(this.indices)
    geometry.computeVertexNormals()
    geometry.computeBoundingSphere()
    f.solids?.terrainGeometry(geometry,new T.Matrix4(),false)

    // CC0 photograph by Charvex, dated 2012-04-12. Two material-only crops,
    // converted to grayscale and contrast-limited before atlas packing.
    const map = new T.TextureLoader().load(`${import.meta.env.BASE_URL}world-detail/crystal-bridges-materials.webp`)
    map.colorSpace = T.SRGBColorSpace
    const material = new T.MeshLambertMaterial({map,vertexColors:true,side:T.DoubleSide})
    const mesh = new T.Mesh(geometry,material)
    mesh.name = 'Crystal Bridges / copper roofs and concrete abutments'
    mesh.receiveShadow = true
    f.scene.add(mesh)
  }
}

function bridge(f:Fabric, surfaces:PavilionSurfaces, plan:Plan, software:boolean) {
  const {x,z,width:span,depth:width,yaw} = plan
  const box = (u:number,y:number,v:number,w:number,h:number,d:number,color:number,surface:Parameters<Fabric['box']>[7]='paint') => {
    const [px,py,pz] = place(plan,u,y,v)
    f.box(px,py,pz,w,h,d,color,surface,yaw)
  }
  const eave = (u:number) => 8.55 + 2.0*u*u
  const rim = (u:number) => width/2*(1-.14*u*u)
  const height = (u:number,v:number) => eave(u) + (6.2-3.8*u*u)*(1-v*v)
  const roofAt = (u:number,v:number,lift=0) => place(plan,u*span/2,height(u,v)+lift,v*rim(u)*1.04)
  const segments = software ? 8 : 12
  const panels = software ? 20 : 26
  const warmCopper = [0x897a6d,0x907e70,0x85776b,0x927e6d,0x8b7d71]

  for (let i=0;i<panels;i++) {
    const u0 = 2*i/panels-1, u1 = 2*(i+1)/panels-1
    const [a,b,c,d] = copperTile
    const color = warmCopper[(i*3+(x===305?1:0))%warmCopper.length]
    for (let j=0;j<segments;j++) {
      const v0 = 2*j/segments-1, v1 = 2*(j+1)/segments-1
      const uv:UV = [a,b+(d-b)*j/segments,c,b+(d-b)*(j+1)/segments]
      surfaces.quad([roofAt(u0,v0),roofAt(u0,v1),roofAt(u1,v1),roofAt(u1,v0)],color,uv)
      if (i>0) {
        const seam = .0019
        surfaces.quad([roofAt(u0-seam,v0,.075),roofAt(u0-seam,v1,.075),roofAt(u0+seam,v1,.075),roofAt(u0+seam,v0,.075)],0x4d4a45,uv)
      }
    }
    for (const side of [-1,1]) {
      const a0 = roofAt(u0,side), a1 = roofAt(u1,side)
      f.bar(...a0,...a1,.28,0x696356,'paint','box',.24)
    }
  }

  box(0,2.81,0,span+1.2,.76,width*.91,concrete)
  box(0,2.37,0,span+.4,.23,width*.90,0x75796f)
  for (const u of [-.39,-.24,-.08,.08,.24,.39]) {
    for (const side of [-1,1]) box(u*span,1.29,side*width*.28,2.2,2.23,2.4,pier)
  }
  const deck = 3.18
  for (const side of [-1,1]) {
    for (let i=0;i<panels;i++) {
      const t = 2*(i+.5)/panels-1, wallTop = eave(t)-.20
      const end = 2*i/panels-1, mullionTop = eave(end)-.12
      const bottom = side*width*.414, top = side*rim(t)*1.01
      const [px,py,pz] = place(plan,t*span/2,(deck+wallTop)/2,(bottom+top)/2)
      const pitch = Math.atan2(top-bottom,wallTop-deck)
      const wallHeight = Math.hypot(wallTop-deck,top-bottom)
      f.shape('box',px,py,pz,span/panels+.08,wallHeight,.18,glazing[i%glazing.length],'glass',yaw,0,pitch)
      const foot = place(plan,end*span/2,deck,side*(width*.414+.12))
      const crown = place(plan,end*span/2,mullionTop,side*(rim(end)*1.01+.16))
      f.bar(...foot,...crown,i%4===0?.30:.14,frame,'paint','box',.19)
      box(t*span/2,deck+.052,side*(width*.414+.12),span/panels+.05,.14,.24,0x787f74)
      if (i%3===0) box(t*span/2,deck+.36,side*(width*.419+.15),span/panels-.22,.11,.12,0xb6b2a4)
    }
  }

  for (const end of [-1,1]) {
    const inner = end*(span/2-8.4), shoulder = end*(span/2-2.7), outer = end*(span/2+2.7)
    const v = width*.48
    const faceY = eave(.96)+.72
    const a = place(plan,inner,.21,-v), b = place(plan,inner,.21,v)
    const c = place(plan,shoulder,faceY,-v), d = place(plan,shoulder,faceY,v)
    const e = place(plan,outer,.21,-v), g = place(plan,outer,.21,v)
    const h = place(plan,outer,faceY,-v), j = place(plan,outer,faceY,v)
    surfaces.quad([a,c,d,b],concrete,concreteTile)
    surfaces.quad([c,h,j,d],0xd2cdbf,concreteTile)
    surfaces.quad([a,e,h,c],0xc3beac,concreteTile)
    surfaces.quad([b,d,j,g],0xc3beac,concreteTile)
    surfaces.quad([e,g,j,h],0xb1afa1,concreteTile)
    // Field joints on the exposed side of the poured abutment.
    for (const side of [-1,1]) {
      for (const level of [3.15,6.25]) {
        const start = T.MathUtils.lerp(inner,shoulder,level/faceY)
        box((start+outer)/2,level,side*(v+.015),Math.abs(start-outer),.062,.051,0xa19b88)
      }
    }
  }
  // The legacy bounds are still used by route planning and scenery placement.
  return {x,z,w:Math.abs(span*Math.cos(yaw))+Math.abs(width*Math.sin(yaw)),d:Math.abs(span*Math.sin(yaw))+Math.abs(width*Math.cos(yaw))}
}

/** Place a horizontal-length wall band along a curved elevation's chord. */
function chord(f:Fabric, plan:Plan, u0:number, u1:number,v0:number,v1:number,y:number,h:number,d:number,color:number,surface:Parameters<Fabric['box']>[7]='paint') {
  const [x,py,z] = place(plan,(u0+u1)/2,y,(v0+v1)/2)
  f.box(x,py,z,Math.hypot(u1-u0,v1-v0)+.06,h,d,color,surface,plan.yaw-Math.atan2(v1-v0,u1-u0))
}

function watersideGallery(f:Fabric, plan:Plan) {
  const {width,depth,yaw} = plan
  const bays = Math.round(width/4.2)
  const front = (u:number) => -depth/2 + 2.25*(2*u/width)**2
  const box = (u:number,y:number,v:number,w:number,h:number,d:number,color:number,surface:Parameters<Fabric['box']>[7]='paint') => {
    const [x,py,z] = place(plan,u,y,v)
    f.box(x,py,z,w,h,d,color,surface,yaw)
  }
  box(0,3.8,1.25,width,7.20,depth-2.50,0xb6b09b)
  box(0,7.48,1.16,width+.28,.21,depth-2.04,0x726d63)
  box(0,7.78,2.02,width-3.8,.42,depth-7.1,0x818276)
  for (let i=0;i<bays;i++) {
    const u0 = width*(i/bays-.5), u1 = width*((i+1)/bays-.5)
    const v0 = front(u0), v1 = front(u1)
    const band = (y:number,h:number,d:number,color:number,surface?:Parameters<Fabric['box']>[7]) => chord(f,plan,u0,u1,v0,v1,y,h,d,color,surface)
    band(.67,1.03,.68,0xb6b19e)
    band(1.29,.21,.80,0x9a9b8d)
    band(4.06,5.32,.23,glazing[(i+2)%glazing.length],'glass')
    band(6.77,.40,.54,0xa7a08b)
    band(7.12,.30,.79,0x7d6e58)
    band(7.37,.18,1.12,0x706c62)
    box(u0,4.08,v0-.14,.47,5.86,.55,concrete)
    for (const y of [2.12,3.08,4.04,5.01,5.97]) {
      chord(f,plan,u0+.25,u1-.19,v0-.158,v1-.158,y,.075,.14,0xb1b9ae)
    }
  }
  box(width/2,4.08,front(width/2)-.15,.45,5.86,.55,concrete)
}

function arrivalGallery(f:Fabric) {
  const plan:Plan = {x:429,z:-670,width:38,depth:34,yaw:0}
  const wall = (u:number) => 16.88-2.1*(u/19)**2
  f.box(429,2.93,-671.4,38,5.49,31.2,0xb1ad9d)
  f.box(429,6.14,-670.9,38,.28,32.22,0x857d6d)
  f.box(429,6.06,-674.3,36.8,.29,24.4,0x77736b)
  // Curved, pale arrival colonnade and recessed screened gallery doors.
  for (let i=0;i<10;i++) {
    const u0 = (i-5)*3.8, u1 = (i-4)*3.8
    const v0 = wall(u0), v1 = wall(u1)
    chord(f,plan,u0,u1,v0-.77,v1-.77,3.19,4.48,.20,glazing[i%glazing.length],'glass')
    chord(f,plan,u0,u1,v0,v1,5.83,.95,.49,0xc2bdad)
    chord(f,plan,u0,u1,v0,v1,6.29,.14,.85,0xa6a392)
    chord(f,plan,u0,u1,v0-.61,v1-.61,.61,.22,.30,0x908b7c)
    for (const y of [2.31,3.82,4.96]) chord(f,plan,u0,u1,v0-.61,v1-.61,y,.065,.095,0xb6c0b7)
    if (i!==5) f.box(429+u0,2.73,-670+v0,.49,5.22,.58,concrete)
  }
  f.box(448,2.73,-670+wall(19),.49,5.22,.58,concrete)
  for (const u of [-1.50,1.50]) f.box(429+u,2.73,-670+wall(u),.46,5.22,.59,concrete)
  f.box(429,5.79,-652.97,10.5,.65,.34,0xc2bdad)
  f.plaque(429,5.79,-652.785,10.3,.48,0,'CRYSTAL BRIDGES','#aaa494','#333e3d',false)
  f.plaque(429,3.18,-652.77,4.7,.32,0,'GALLERY 02  /  THE WATERLINE','#536662','#ece5cf',false)
  for (const side of [-1,1]) {
    f.box(429+side*18.92,3.11,-671.1,.25,5.7,31.0,0xb9b3a2)
    for (let i=0;i<5;i++) {
      const z = -683.5+i*5.25
      f.box(429+side*19.08,3.45,z,.18,3.86,4.7,glazing[i%glazing.length],'glass')
      f.box(429+side*19.21,3.45,z-2.35,.28,4.32,.33,concrete)
      f.box(429+side*19.26,4.58,z,.19,.082,4.7,0xb7b6a6)
    }
  }
}

export function buildCrystalBridgesDetail(f: Fabric, software: boolean) {
  const surfaces = new PavilionSurfaces()
  const obstacles = [
    bridge(f,surfaces,{x:305,z:-762,width:117,depth:26,yaw:.12},software),
    bridge(f,surfaces,{x:358,z:-703,width:120,depth:24,yaw:-.26},software),
  ]
  surfaces.addTo(f)
  watersideGallery(f,{x:234,z:-756,width:30,depth:34,yaw:-Math.PI/2})
  watersideGallery(f,{x:364,z:-788,width:45,depth:30,yaw:Math.PI})
  watersideGallery(f,{x:290,z:-716,width:30,depth:29,yaw:0})
  watersideGallery(f,{x:409,z:-691,width:26,depth:31,yaw:Math.PI/2})
  arrivalGallery(f)
  return obstacles
}
