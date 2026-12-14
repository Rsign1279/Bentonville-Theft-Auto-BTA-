import type { Lane, Navigation, XZ } from './BentonvilleStream'
import type { TransitStop } from './regionalPlaces'

type Point = { x: number; z: number }
export type TransitPoint = Point & { stop?: number }

// Directed lane IDs from the pinned Square navigation tile. Each member must
// still explicitly list the next lane, including the return to North Main.
const circuit = [25866, 25868, 25870, 25872, 25874, 25882, 25884, 25886, 25888, 25890, 25892,
  25894, 25881, 25879, 25877, 25865, 25863, 25861, 25859, 25857, 25855, 25853]

const boarding = [
  {id:'square-north',name:'Square North',lane:25870,walk:12383,along:.068},
  {id:'second-street',name:'Second Street',lane:25888,walk:12441,along:.771},
  {id:'a-street',name:'A Street',lane:25879,walk:4839,along:.511},
  {id:'west-central',name:'West Central',lane:25857,walk:12289,along:.411},
]

const between = ([ax,az]:XZ,[bx,bz]:XZ,fraction:number):Point => ({x:ax+(bx-ax)*fraction,z:az+(bz-az)*fraction})

/** Resolve a small route from the live archive, retaining no copy of its navigation table. */
export function replicaTransit(navigation:Navigation){
  const byId=new Map(navigation.lanes.map(lane=>[lane.id,lane]))
  const found=circuit.map(id=>byId.get(id))
  if(found.some((lane,index)=>!lane?.next.includes(circuit[(index+1)%circuit.length])))return
  const lanes=found as Lane[]
  const stops:TransitStop[]=[]
  const points:TransitPoint[]=[]
  const stopOnLane=new Map(boarding.map((stop,index)=>[stop.lane,{...stop,index}]))
  for(const lane of lanes){
    points.push(between(lane.a,lane.b,0))
    const stop=stopOnLane.get(lane.id)
    if(stop){
      const sidewalk=navigation.sidewalks.find(item=>item.id===stop.walk&&item.kind==='sidewalk')
      if(!sidewalk)return
      const p=between(sidewalk.a,sidewalk.b,stop.along)
      const dx=lane.b[0]-lane.a[0],dz=lane.b[1]-lane.a[1]
      const fraction=((p.x-lane.a[0])*dx+(p.z-lane.a[1])*dz)/(dx*dx+dz*dz)
      const bus=between(lane.a,lane.b,fraction)
      if(fraction<=0||fraction>=1||Math.hypot(bus.x-p.x,bus.z-p.z)>10)return
      points.push({...bus,stop:stop.index})
      stops.push({id:stop.id,name:stop.name,...p})
    }
    points.push(between(lane.a,lane.b,1))
  }
  // Start the clock at the first boarding stop rather than at the preceding turn.
  const first=points.findIndex(point=>point.stop===0)
  return {stops,points:[...points.slice(first),...points.slice(0,first)]}
}
