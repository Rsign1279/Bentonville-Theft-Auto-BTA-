import {BufferGeometry, Color, Float32BufferAttribute, Mesh, MeshStandardMaterial} from 'three';
import type {Navigation} from './BentonvilleStream';

// The mapped sidewalk links set the center and direction of each pavement run.
// Widths are original frontage art limited by the measured opening around each run.
const mainStreetAprons = new Map([
  [4829, {left:4.15, right:2.18}],
  [12257, {left:4.17, right:1.15}],
  [12258, {left:4.17, right:1.15}],
]);
const stone = new Color(0xbab5a6);
const sampleDistance = 1.26;

function pathDistance(x:number,z:number,path:Navigation['sidewalks'][number]){
  const [ax,az]=path.a, dx=path.b[0]-ax, dz=path.b[1]-az;
  const u=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz||1)));
  return Math.hypot(x-ax-u*dx,z-az-u*dz);
}

/** Extend the three narrow downtown links with ground-conforming original pavement. */
export function replicaApronGeometry(nav:Navigation,groundAt:(x:number,z:number)=>number,
  isClear:(x:number,z:number)=>boolean){
  const positions:number[]=[], colors:number[]=[], uv:number[]=[], index:number[]=[];
  for(const path of nav.sidewalks){
    const verge=mainStreetAprons.get(path.id);
    if(!verge||path.kind!=='sidewalk')continue;
    const [x,z]=path.a, dx=path.b[0]-x,dz=path.b[1]-z;
    const length=Math.hypot(dx,dz);
    if(length<8||length>70)continue;
    const rx=-dz/length,rz=dx/length;
    const nearby=(link:typeof path)=>pathDistance(x,z,link)<length+10;
    const roads=nav.roads.filter(nearby), crosses=nav.sidewalks.filter(link=>link.kind==='crossing'&&nearby(link));
    const steps=Math.ceil((length-2.8)/sampleDistance);
    for(const side of [-1,1]){
      const width=side<0?verge.left:verge.right, inner=path.width*.5-.12;
      const columns=Math.ceil((width-inner)/.55);
      const step=(width-inner)/columns;
      const flat=(along:number,distance:number)=>({
        x:x+dx*along/length+rx*distance*side,
        z:z+dz*along/length+rz*distance*side,
      });
      const point=(along:number,distance:number)=>{
        const {x,z}=flat(along,distance);
        const ground=groundAt(x,z);
        const rise=Math.max(.031,.138-Math.max(0,distance-inner-.1)*.092);
        return {x,y:ground+rise,z,along,across:distance*side};
      };
      const outsideRoad=({x,z}:{x:number;z:number})=>
        roads.every(road=>pathDistance(x,z,road)>road.width*.5+.16);
      const clipped=(along:number,begin:number,end:number)=>{
        if(outsideRoad(flat(along,end)))return end;
        let from=begin,to=end;
        for(let i=0;i<6;i++){
          const guess=(from+to)*.5;
          if(outsideRoad(flat(along,guess)))from=guess;
          else to=guess;
        }
        return from;
      };
      for(let row=0;row<steps;row++){
        const near=1.4+(length-2.8)*row/steps, far=1.4+(length-2.8)*(row+1)/steps;
        for(let col=0;col<columns;col++){
          const begin=inner+col*step,end=begin+step;
          const nearLimit=clipped(near,begin,end),farLimit=clipped(far,begin,end);
          if(Math.min(nearLimit,farLimit)-begin<.03)continue;
          const corners=[point(near,begin),point(far,begin),point(far,farLimit),point(near,nearLimit)];
          const middle=(far+near)*.5, center=point(middle,(begin+Math.min(nearLimit,farLimit))*.5);
          const inBounds=[...corners,center].every(({x,y,z})=>Number.isFinite(y)&&
            outsideRoad({x,z})&&
            crosses.every(cross=>pathDistance(x,z,cross)>cross.width*.5+.35));
          // The capsule can touch the original raised sidewalk curb. Sample just
          // beyond the join to validate the visual continuation in that case.
          const join=flat(middle,end+.16);
          const clear=isClear(center.x,center.z)||(col===0&&outsideRoad(join)&&isClear(join.x,join.z));
          if(!inBounds||!clear||
            Math.max(...corners.map(p=>p.y))-Math.min(...corners.map(p=>p.y))>.35)continue;
          const tint=.93+.095*(.5+.5*Math.sin(row*2.1+path.id*1.38+Math.floor(col/2)*.55));
          const offset=positions.length/3;
          for(const corner of corners){
            positions.push(corner.x,corner.y,corner.z);
            colors.push(stone.r*tint,stone.g*tint,stone.b*tint);
            uv.push(corner.along,corner.across);
          }
          if(side<0)index.push(offset,offset+1,offset+2,offset,offset+2,offset+3);
          else index.push(offset,offset+2,offset+1,offset,offset+3,offset+2);
        }
      }
    }
  }
  if(!index.length)return;
  const geometry=new BufferGeometry();
  geometry.setIndex(index);
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
  geometry.setAttribute('uv',new Float32BufferAttribute(uv,2));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

export function replicaStreetAprons(geometry:BufferGeometry){
  const material=new MeshStandardMaterial({vertexColors:true,roughness:.91});
  material.customProgramCacheKey=()=> 'replica-street-apron-v2';
  material.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vApron;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvApron = uv;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vApron;')
      .replace('#include <color_fragment>',`#include <color_fragment>
        vec2 apronGrid = vec2(vApron.x/.95,(vApron.y+.24)/.68);
        apronGrid.x += mod(floor(apronGrid.y),2.0)*.5;
        vec2 apronCell = floor(apronGrid);
        vec2 apronLip = min(fract(apronGrid), 1.0-fract(apronGrid));
        float apronJoint = min(apronLip.x*.95,apronLip.y*.68);
        float apronAa = min(.035,fwidth(apronJoint));
        float apronGrain = fract(52.9829189*fract(dot(floor(vApron*143.0),vec2(.06711056,.00583715))));
        float apronAggregate = fract(52.9829189*fract(dot(floor(vApron*37.0),vec2(.06711056,.00583715))));
        float apronSlab = fract(52.9829189*fract(dot(apronCell,vec2(.06711056,.00583715))));
        float apronWear = .035*sin(vApron.x*1.64+2.0*sin(vApron.y*2.2+vApron.x*.8));
        float apronGrit = .19*(apronGrain-.5)+.08*(apronAggregate-.5);
        float apronFlush = 1.0-smoothstep(.48,1.25,abs(vApron.y));
        float apronChamfer = smoothstep(.010,.027+apronAa,apronJoint)-smoothstep(.035,.051+apronAa,apronJoint);
        diffuseColor.rgb *= (.69 + .31*smoothstep(.005,.017+apronAa,apronJoint)) *
          (1.02 + apronGrit + .12*(apronSlab-.5) + apronWear + apronChamfer*.12 + apronFlush*.12);
      `);
  };
  const mesh=new Mesh(geometry,material);
  mesh.name='Downtown sidewalk aprons';
  mesh.receiveShadow=true;
  return mesh;
}
