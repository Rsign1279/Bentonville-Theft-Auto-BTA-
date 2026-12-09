import type {Fabric} from './props'
import {envelopeCell,facadeCell} from './blockFacades'
import {rand,type Footprint} from './mapData'

const trims = [0xd9d3c2,0xc7c4b9,0xd8cebc,0xc5c7bc,0xbfc7c8]
const entryColors = [0x425950,0x66493d,0x43575d,0x5b6850,0x754e48]
const foundationColors = [0xb0a28c,0xb5aba1,0x9e9e92]
const masonryColors = [0xc3a28b,0xa77d6b,0xa39b88]
const hedgeColors = [0x687c47,0x6e8650,0x74854d,0x667951]

type Finish = Parameters<Fabric['box']>[7]
type Clearance = (x:number,z:number,radius:number)=>boolean

function wallCoordinates(f:Fabric,x:number,z:number,yaw:number,depth:number){
  const c = Math.cos(yaw), s = Math.sin(yaw)
  const point = (u:number,v:number) => [x+u*c+v*s,z-u*s+v*c] as const
  const box = (u:number,y:number,v:number,w:number,h:number,d:number,color:number,finish:Finish='paint') => {
    const [px,pz]=point(u,depth+v)
    f.box(px,y,pz,w,h,d,color,finish,yaw)
  }
  const panel = (u:number,y:number,v:number,w:number,h:number,cell:number,color:number) => {
    const [px,pz]=point(u,depth+v)
    f.refinedFacade(px,y,pz,w,h,yaw,cell,color)
  }
  return {point,box,panel}
}

/** The close Ultra model keeps the authored footprint and roof clearance. */
export function drawRefinedResidence(f:Fabric,b:Footprint,siding:number,roof:number,yaw:number,width:number,depth:number,clear:Clearance){
  const {x,z,h}=b
  const random = rand((Math.imul(Math.round(x*40),16697)^Math.imul(Math.round(z*40),7187)) | 0)
  const pattern = Math.floor(random()*5)
  const trim = trims[pattern], entry = entryColors[pattern], stone=foundationColors[pattern%foundationColors.length]
  const front = wallCoordinates(f,x,z,yaw,depth/2)
  const roofYaw = b.w>b.d?Math.PI/2:0
  const roofSpan = Math.min(b.w,b.d)+1.1, roofLength=Math.max(b.w,b.d)+1
  const roofFinish = pattern===3?envelopeCell.standingSeam:envelopeCell.shingles
  const roofTint=pattern===3?0x89928d:pattern===1?0x64716e:roof
  const sidingFinish = [envelopeCell.clapboard,envelopeCell.brick,envelopeCell.cedar,envelopeCell.clapboard,envelopeCell.boardBatten][pattern]
  const wallTint = pattern===1?masonryColors[Math.floor(random()*masonryColors.length)]:siding

  f.tier='mid'
  f.box(x,h/2,z,b.w,h,b.d,wallTint)
  f.refinedRoof(x,h+.99,z,roofSpan,2.7,roofLength,roofYaw,roofFinish,roofTint)
  // Fascia thickness sits just below the original eaves; the roof surface follows its existing solid.
  const roofC=Math.cos(roofYaw),roofS=Math.sin(roofYaw)
  for (const side of [-1,1]){
    const edge=side*(roofSpan*.5-.026)
    f.box(x+edge*roofC,h-.34,z-edge*roofS,.112,.17,roofLength-.03,trim,'paint',roofYaw)
    f.box(x+edge*roofC,h-.40,z-edge*roofS,.146,.055,roofLength-.065,0x696b61,'paint',roofYaw)
  }
  if(pattern!==4){
    const [cx,cz]=front.point(-width*.23,-.4)
    f.box(cx,h+.97,cz,.94,1.65,1.03,pattern===1?0xa57e6c:0xa48f80,'brick',yaw)
    f.box(cx,h+1.76,cz,1.05,.12,1.14,stone,'paint',yaw)
    f.box(cx,h+1.87,cz,.42,.13,.48,0x554d41,'paint',yaw)
  }

  for(let side=0;side<4;side++){
    const wallYaw=yaw+side*Math.PI/2
    const span=side%2===0?width:depth
    const out=(side%2===0?depth:width)/2
    const wall = wallCoordinates(f,x,z,wallYaw,out)
    const faceTint=side===2&&pattern===1?0xb6a592:wallTint
    wall.panel(0,(h+.59)/2,.022,span-.026,h-.59,sidingFinish,faceTint)
    wall.panel(0,.30,.042,span-.038,.60,envelopeCell.foundation,stone)
    wall.box(0,.61,.085,span-.04,.075,.105,trim)
    if(side<2)for(const edge of [-1,1])wall.box(edge*(span/2-.052),(h+.63)/2,.057,.12,h-.66,.105,trim)
    if(pattern===1)wall.box(0,h-.24,.075,span-.054,.12,.13,trim)

    const frontSide=side===0
    const windowSill = pattern===1 ? 1.28 : 1.01
    const tall = h >= 5.58
    const lowerHeight=Math.min(tall?1.68:1.48,Math.max(.92,h-windowSill-.43))
    const window = (u:number,y:number,w:number,height:number,blinds:boolean,paired:boolean) => {
      const mullion = pattern===3?0x52605c:trim
      wall.box(u,y,.084,w+.19,height+.17,.164,pattern===1?0xcdbeaa:trim)
      wall.panel(u,y,.169,w-.07,height-.035,blinds?envelopeCell.linenGlass:envelopeCell.openGlass,0xccd7d7)
      if(paired)wall.box(u,y,.177,.048,height,.050,mullion)
      if(frontSide||pattern===0)wall.box(u,y-height*.05,.177,w-.04,.047,.048,mullion)
      wall.box(u,y-height/2-.065,.116,w+.25,.078,.22,pattern===1?stone:trim)
      if(pattern===1)wall.box(u,y+height/2+.076,.113,w+.29,.125,.165,stone)
    }
    if(frontSide){
      const sidePosition=span*(pattern===3?.275:.272)
      const leftWidth=Math.min(pattern===3?2.68:2.34,span*.25),rightWidth=Math.min(pattern===3?1.47:1.91,span*.216)
      window(-sidePosition,windowSill+lowerHeight/2,leftWidth,lowerHeight,pattern%2===0,leftWidth>1.74)
      window(sidePosition,windowSill+lowerHeight/2+.09,rightWidth,lowerHeight-.12,pattern%2!==0,rightWidth>1.64)
      if(pattern===2&&span>10.5)for(const u of [-sidePosition-leftWidth*.6,-sidePosition+leftWidth*.6]){
        wall.panel(u,windowSill+lowerHeight/2,.095,.25,lowerHeight+.11,envelopeCell.boardBatten,entry)
      }
    }else{
      const count=side===2&&span>11.5?3:2
      for(let i=0;i<count;i++){
        const u=span*((i+.5)/count-.5)
        const variation=Math.floor(random()*3)
        const windowWidth=Math.min(variation===0?1.83:variation===1?1.35:.97,span/count*.50)
        const height=lowerHeight*(variation===2?.78:1)
        window(u,windowSill+height*.5+variation*.10,windowWidth,height,(side+i+pattern)%3===0,windowWidth>=1.52)
      }
    }
    if(tall){
      const upperCount=span>14.2?3:2,width=Math.min(1.66,span/upperCount*.46),height=Math.min(1.36,h-4.02)
      for(let i=0;i<upperCount;i++) window(span*((i+.5)/upperCount-.5),h-.52-height*.5,width,height,(i+pattern)%2===0,true)
      if(frontSide&&pattern!==0)wall.box(0,h*.57,.061,span-.11,.10,.12,trim)
    }
  }

  // Rebuild the landing and canopy on the same footprint as the colliding originals.
  f.tier='detail'
  const porchRoof=Math.min(2.70,h-.45)
  front.box(0,1.06,.10,1.12,2.1,.12,entry)
  front.box(0,.12,.49,2.28,.19,.89,0xafa790)
  front.box(0,porchRoof,.58,2.44,.15,1.03,roof)
  const columnHeight = porchRoof-.27
  for (const side of [-1,1]){
    const u=side*.97
    front.box(u,.21+columnHeight/2,.86,.10,columnHeight,.10,trim)
    front.box(u,.35,.86,.157,.22,.158,trim)
    front.box(u,porchRoof-.143,.86,.15,.112,.154,trim)
  }
  front.box(0,.05,.93,1.73,.16,.39,0xb8ac99)
  front.box(0,1.11,.107,1.30,2.20,.106,trim)
  front.panel(0,1.08,.163,1.03,2.02,envelopeCell.darkDoor,entry)
  front.box(0,porchRoof-.07,1.103,2.45,.129,.07,trim)
  front.box(0,.272,.99,2.20,.064,.059,stone)

  // Compact planting beds flank the entry, clear of paths and driveways.
  for (const side of [-1,1]){
    const u=side*Math.min(width*.31,4.6)
    const [px,pz]=front.point(u,depth/2+1.86)
    if(!clear(px,pz,1.08))continue
    front.box(u,-.046,1.82,1.90,.049,.90,0x756656)
    f.shape('ball',px,.33,pz,1.54,.69,.87,hedgeColors[(pattern+side+4)%4],'paint',yaw)
  }
}

/** Upper floor window replacement for generic shops; ground-floor doors and signs are separate. */
export function drawRefinedCommercialBay(f:Fabric,x:number,y:number,z:number,bay:number,story:number,yaw:number,
  trim:number,style:number,lit:boolean){
  const double=style===facadeCell.paired||bay>5.6
  const width=Math.min(bay*.65,double?2.46:1.87)
  const height=Math.min(story*.73,style===facadeCell.arch?1.82:2.08)
  const wall=wallCoordinates(f,x,z,yaw,0)
  const finish=lit?envelopeCell.towerGlass:envelopeCell.openGlass
  // The pane sits on the wall face and the surround stands proud of it, so the
  // opening reads as a reveal with a shadow-catching sill instead of a decal.
  wall.panel(0,y,.012,width-.10,height-.16,finish,0xc5d2d2)
  wall.box(0,y+height*.50+.10,.11,width+.36,.18,.28,trim)
  wall.box(0,y-height*.50-.10,.12,width+.36,.17,.32,trim)
  for(const side of [-1,1])wall.box(side*(width/2+.11),y,.10,.17,height+.20,.24,trim)
  if(double)wall.box(0,y,.055,.073,height-.15,.30,trim)
  wall.box(0,y-height*.10,.06,width-.079,.043,.30,trim)
  if(style===facadeCell.pediment){
    wall.box(0,y+height*.50+.20,.13,width+.42,.14,.30,trim)
    wall.box(0,y+height*.50+.29,.12,width*.52,.09,.24,trim)
  }
}
