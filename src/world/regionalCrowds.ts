import {Frustum,Matrix4,Sphere,type Camera} from 'three';
import type {Models} from '../entities/models';
import {Ped,jackets,skins} from '../entities/ped';
import {drawFace} from '../entities/faces';
import {pedestrianCycle} from '../entities/pedestrianMotion';
import {drawStreetHair} from '../entities/refinedPedestrian';
import {nearbySidewalkRoutes,sidewalkWalkerPose,type ReplicaWalkerSource,type SidewalkWalkerPose} from './replicaSidewalkWalkers';

type Action = 'walk'|'chat'|'guide'|'stretch';
type Point = {x:number;z:number};
type CrowdPose = Point & {y:number;yaw:number;stride:number;pace:number;key?:string};
type StreetPose = CrowdPose & {authoredWalkSpeed?:number;conversation?:number};
type Visitor = Point & {action:Action;angle:number;phase:number;variant:number;path?:'gardens'|'coler'|'market';destination?:Point;
  speaker?:0|1};
type Location = Point & {name:string;opens:number;closes:number;visitors:readonly Visitor[]};

export const crowdLocations:readonly Location[]=[
  {name:'Compton Gardens',x:102,z:-316,opens:7.2,closes:19.7,visitors:[
    {action:'walk',path:'gardens',x:102,z:-316,angle:0,phase:.45,variant:1},
    {action:'walk',path:'gardens',x:102,z:-316,angle:0,phase:.88,variant:3},
    {action:'guide',x:117.4,z:-339.7,angle:-1.15,phase:2,variant:4},
    {action:'chat',x:115.6,z:-338.7,angle:2.12,phase:1.8,variant:5},
    {action:'chat',x:96.2,z:-286.5,angle:1.05,phase:0,variant:0},
    {action:'chat',x:97.6,z:-285.85,angle:-2.02,phase:2.1,variant:6},
  ]},
  {name:'Coler trailhead',x:-968,z:978,opens:6.7,closes:18.5,visitors:[
    {action:'walk',path:'coler',x:-989,z:972.4,angle:-1.29,phase:.6,variant:0},
    {action:'walk',path:'coler',x:-989,z:973.55,angle:-1.29,phase:1.9,variant:4},
    {action:'guide',x:-939.4,z:974,angle:-.18,phase:1.9,variant:6},
    {action:'stretch',x:-946.5,z:976.7,angle:.76,phase:.8,variant:2},
    {action:'chat',x:-945.1,z:978.3,angle:-2.48,phase:3.1,variant:5},
  ]},
  {name:'8th Street Market',x:434,z:533,opens:9,closes:21.2,visitors:[
    {action:'walk',path:'market',x:432,z:531.4,angle:1.57,phase:.65,variant:3},
    {action:'walk',path:'market',x:432,z:533.2,angle:1.57,phase:2.13,variant:4},
    {action:'chat',x:447.5,z:531.5,angle:2.5,phase:.5,variant:2},
    {action:'chat',x:448.7,z:530.2,angle:-.77,phase:2.9,variant:5},
    {action:'guide',x:412.3,z:531.1,angle:1.05,phase:1.6,variant:6},
  ]},
];

/**
 * Round three (Package D): extra visitors on Medium-and-up presets, added in this
 * order as the budget's crowd count rises above the seven of the base set
 * (High +3, Ultra +7). Low never calls setCrowdBudget, so it keeps the base set.
 */
export const extraCrowdLocations:readonly Location[]=[
  {name:'Momentary lawn',x:401,z:478,opens:9,closes:21.5,visitors:[
    {action:'chat',x:402.2,z:476.4,angle:.62,phase:.3,variant:1},
    {action:'chat',x:403.3,z:477.9,angle:-2.5,phase:2.4,variant:6},
    {action:'walk',path:'market',x:398,z:479,angle:.04,phase:1.1,variant:2},
    {action:'stretch',x:404.6,z:492.8,angle:2.2,phase:.4,variant:0},
  ]},
  {name:'Compton Gardens east',x:126,z:-300,opens:7.2,closes:19.7,visitors:[
    {action:'chat',x:126.4,z:-301.2,angle:-1.9,phase:1.2,variant:2},
    {action:'chat',x:125.1,z:-302.3,angle:1.25,phase:.2,variant:3},
  ]},
  {name:'Coler kiosk',x:-952,z:982,opens:6.7,closes:18.5,visitors:[
    {action:'guide',x:-951.8,z:982.6,angle:2.7,phase:.9,variant:1},
  ]},
];
const extraVisitorOrder=extraCrowdLocations.flatMap((location,place)=>location.visitors.map((_,index)=>({place,index})));
/** Base visitors the budget counts against (the budget table's Medium value). */
const baseCrowd=7;
let extraVisitors=0;
/** Package D: the crowd budget (0 leaves the base crowd). Extra visitors are max(0, total - 7). */
export function setCrowdBudget(total:number){
  extraVisitors=Math.max(0,Math.min(extraVisitorOrder.length,Math.floor(total)-baseCrowd));
}
export const crowdExtraCount=()=>extraVisitors;

const maxRange=79;
const groupRange=maxRange+37;
const detailRange=25;
const trailRadian=Math.atan2(-67,19);
const plantedPants=0x41494c;
const shoes=0x333438;

const storefrontWalk:Location={name:'Downtown storefront sidewalk',x:557.5,z:-953,opens:8.3,closes:20.7,visitors:[
  {action:'walk',x:557.22,z:-943.5,destination:{x:557.57,z:-962},angle:3.1,phase:.64,variant:4},
  {action:'walk',x:557.76,z:-972,destination:{x:557.61,z:-964},angle:0,phase:.87,variant:6},
]};
const storefrontSurveyLink='survey-walk:0_-1:4829';

// Nearby people follow the sidewalk spans of the replica dressing. These
// visitors are visual activity only, like the park groups above.
const replicaStreetLocations:readonly Location[]=[
  {name:'8th Street sidewalk',x:1375,z:-14,opens:8,closes:20,visitors:[
    // Keep the nearer walker on the continuous 11158/11157 sidewalk.
    {action:'walk',x:1358.9,z:-14.63,destination:{x:1366.4,z:-14.30},angle:1.53,phase:.64,variant:5},
    {action:'walk',x:1367.7,z:-14.02,destination:{x:1382.5,z:-13.36},angle:1.53,phase:.60,variant:1},
    {action:'chat',x:1385.0,z:-13.15,angle:1.69,phase:1.4,variant:4,speaker:0},
    {action:'chat',x:1386.1,z:-13.30,angle:-1.46,phase:2.5,variant:6,speaker:1},
  ]},
  {name:'Northwest J sidewalks',x:-805,z:-1215,opens:8,closes:20.5,visitors:[
    // The paved strip provided by the public realm is centred 4.94 m from
    // surveyed road 5823. Separate the walking spans to leave the driveways,
    // curb pullouts and existing approach to the intersection visible.
    {action:'walk',x:-810.44,z:-1182,destination:{x:-810.17,z:-1197},angle:3.1,phase:.47,variant:3},
    {action:'walk',x:-809.87,z:-1213,destination:{x:-809.40,z:-1239},angle:3.1,phase:1.32,variant:2},
    {action:'walk',x:-800.20,z:-1202,destination:{x:-799.81,z:-1223},angle:3.1,phase:1.63,variant:1},
    // This resident walks the paved approach from the sidewalk to the porch
    // foot at surveyed entrance 1265. The short route ends before the steps.
    {action:'walk',x:-799.68,z:-1230.28,destination:{x:-794.34,z:-1230.71},angle:1.65,phase:.77,variant:6},
  ]},
  storefrontWalk,
  {name:'Terry Block corner',x:573,z:-940,opens:9.5,closes:19.5,visitors:[
    // Two visitors pause beside the corner of the Square on archive sidewalk 12353.
    {action:'chat',x:573.0951,z:-939.6533,angle:-2.85,phase:.56,variant:2,speaker:0},
    {action:'chat',x:572.6498,z:-941.1234,angle:.29,phase:2.7,variant:6,speaker:1},
  ]},
  {name:'Museum garden path',x:1041,z:-2139,opens:10,closes:18.6,visitors:[
    // The signed garden path follows archive walk 15484 between the bed and the pond.
    {action:'walk',x:1038.19,z:-2141.34,destination:{x:1044.51,z:-2137.09},angle:.98,phase:1.4,variant:5},
  ]},
];

/** Fixed regional visits use absolute time so culling never resets a walk or gesture. */
function placeVisitor(visit:Visitor,time:number,pose:StreetPose,street=false){
  pose.x=visit.x;pose.z=visit.z;pose.yaw=visit.angle;
  pose.stride=time*4.5+visit.phase;
  pose.pace=0;
  if(visit.action!=='walk')return;
  if(visit.destination){
    const dx=visit.destination.x-visit.x,dz=visit.destination.z-visit.z;
    const length=Math.hypot(dx,dz),cycle=time*2.25/length+visit.phase;
    const along=.5-.5*Math.cos(cycle);
    const direction=Math.sin(cycle);
    pose.x+=dx*along;pose.z+=dz*along;
    const turn=Math.max(0,Math.min(1,(.14-direction)/.28));
    pose.yaw=Math.atan2(dx,dz)+Math.PI*turn*turn*(3-2*turn);
    pose.pace=.47*Math.abs(direction);
    if(street){
      const loops=Math.floor(cycle/(2*Math.PI));
      const distance=length*(loops*2+(direction>=0?along:2-along));
      pose.authoredWalkSpeed=1.125;
      pose.stride=(distance/pedestrianCycle(1.125)+visit.variant*.13)*2*Math.PI;
    }
    return;
  }
  if(visit.path==='gardens'){
    const cycle=time*.034+visit.phase;
    pose.x+=Math.cos(cycle)*32;pose.z+=Math.sin(cycle)*34;
    pose.yaw=Math.atan2(-Math.sin(cycle)*32,Math.cos(cycle)*34);
    pose.pace=.47;
    return;
  }
  const cycle=time*.069+visit.phase;
  const axis=visit.path==='coler'?trailRadian:visit.angle;
  const span=visit.path==='coler'?19:18;
  const along=Math.sin(cycle)*span;
  const forward=Math.cos(cycle)*span;
  const side=Math.cos(cycle)*.57;
  const across=-Math.sin(cycle)*.57;
  pose.x+=Math.sin(axis)*along+Math.cos(axis)*side;
  pose.z+=Math.cos(axis)*along-Math.sin(axis)*side;
  pose.yaw=Math.atan2(Math.sin(axis)*forward+Math.cos(axis)*across,Math.cos(axis)*forward-Math.sin(axis)*across);
  pose.pace=Math.min(.54,Math.abs(forward)*.031);
}

/** Conversation is quiet and untimed to camera entry, so the pair never restart in unison. */
function streetConversation(visit:Visitor,location:Location,time:number,pose:StreetPose){
  if(visit.speaker===undefined)return;
  const turns=time/6.3+location.x*.003;
  const turn=turns-Math.floor(turns);
  const beat=(turn-visit.speaker*.5-.061)/.35;
  const amount=beat>0&&beat<1?.84*Math.sin(beat*Math.PI)**2:0;
  pose.conversation=(visit.speaker===0?1:-1)*amount;
}

function casualVisitor(models:Models,visit:Visitor,pose:CrowdPose,time:number,detail:boolean,wet:number){
  const shirt=jackets[visit.variant],skin=skins[visit.variant%skins.length];
  const shaped=detail&&models.streetPedestrianGeometry&&models.claimStreetPedestrian(pose.x,pose.y,pose.z);
  const phase=time*.87+visit.phase;
  const stretch=visit.action==='stretch'?.15*(1+Math.sin(phase))*.5:0;
  const guide=visit.action==='guide';
  const pulse=Math.max(0,Math.sin(phase));
  const headTurn=guide?Math.sin(phase*.4)*.10:Math.sin(phase*.53)*.15;
  const headNod=guide?.13:.04*pulse;
  const stature=.955+visit.variant*.013;
  models.at(pose.x,pose.y,pose.z,pose.yaw,-stretch*.28,stretch*.7);
  if(shaped)models.part('round',0,.922*stature,0,.163,.102,.115,plantedPants);
  else models.part('box',0,.90*stature,0,.36,.22,.245,plantedPants);
  models.part(shaped?'pedTorso':'box',0,1.236*stature,.006,.427,.465,.29,shirt);
  for(let side=-1;side<=1;side+=2){
    const hip=side*.108;
    if(shaped){
      const ankle=hip+side*.024;
      models.segment('pedLimb',hip,.93*stature,0,hip,.50*stature,.025,.171,.169,plantedPants);
      models.segment('pedLimb',hip,.51*stature,.025,ankle,.089,0,.146,.148,plantedPants);
      models.part('pedShoe',ankle,.054,.058,.136,.108,.234,shoes,0,side*.103);
    }else{
      models.part('box',hip,.447*stature,0,.165,.82*stature,.186,plantedPants);
      models.part('box',hip,.066,.047,.177,.129,.275,shoes);
    }
  }
  const headY=1.64*stature;
  const hair=wet>.64?0x303e45:0x493a2e;
  if(shaped){
    const width=.187+visit.variant%3*.007;
    models.part('pedHead',0,headY,.025,width,.236,.196,skin,headNod,headTurn);
    drawStreetHair(models,0,headY,.025,width,.236,visit.variant,hair,headTurn,0,0);
    models.part('round',0,headY-.123,.020,.052,.072,.047,skin);
  }else{
    models.part('round',0,headY,.025,.147,.174,.132,skin,headNod,headTurn);
    models.part('box',0,headY+.13,.004,.269,.091,.226,hair,0,headTurn);
  }
  if(detail&&!shaped){
    models.part('box',0,1.46*stature,.022,.131,.101,.128,skin);
    models.part('box',headTurn*.08,headY+.01,.15,.047,.054,.044,skin,headNod);
    drawFace(models,headTurn*.08,headY+.025,.153,.97,visit.variant+visit.phase*7|0,time+visit.phase,headNod,headTurn);
    models.part('box',0,1.222*stature,.154,.026,.34,.015,0x34424a);
  }
  for(let side=-1;side<=1;side+=2){
    const express=side===1&&visit.action==='chat'?pulse*.68:0;
    const shoulderX=side*.268,shoulderY=1.421*stature;
    const elbowX=shoulderX+side*(.005+stretch*.30);
    const elbowY=shoulderY-(guide?.205:.25)+express*.10+stretch*.40;
    const elbowZ=.03+express*.07+(guide?.09:0);
    const handX=guide?side*.135:elbowX+side*(express*.09+stretch*.51);
    const handY=guide?1.2+Math.sin(phase*.65)*.023:elbowY-.20+express*.381+stretch*.60;
    const handZ=guide?.26:elbowZ+.101+express*.16;
    if(detail){
      const limb=shaped?'pedLimb':'box';
      models.segment(limb,shoulderX,shoulderY,0,elbowX,elbowY,elbowZ,.133,.145,shirt);
      models.segment(limb,elbowX,elbowY,elbowZ,handX,handY,handZ,.111,.12,shirt);
      if(shaped)models.part('round',handX,handY,handZ,.034,.045,.032,skin);
      else models.part('box',handX,handY,handZ,.081,.085,.081,skin);
    }else models.segment('box',shoulderX,shoulderY,0,handX,handY,handZ,.128,.132,shirt);
  }
  if(guide)models.part('box',0,1.212+Math.sin(phase*.65)*.023,.273,.322,.019,.251,0xe1d4aa,.29);
}

const allLocations=[...crowdLocations,...extraCrowdLocations];
const extraShown=(place:number,index:number)=>{
  for(let i=0;i<extraVisitors;i++){const o=extraVisitorOrder[i];if(o.place===place&&o.index===index)return true}
  return false;
};

export class RegionalCrowds {
  private readonly walkers = jackets.map((_,variant)=>new Ped(variant));
  private surveyWalkers?:Ped[];
  private readonly pose:CrowdPose={x:0,y:0,z:0,yaw:0,stride:0,pace:0};
  private readonly streetPose:StreetPose={x:0,y:0,z:0,yaw:0,stride:0,pace:0};
  /** One stable key per visitor, so skinned rigs follow people rather than the shared Ped instances. */
  private readonly keys=[...crowdLocations,...extraCrowdLocations].map(location=>location.visitors.map((_,i)=>`crowd:${location.name}:${i}`));
  private readonly projection=new Matrix4();
  private readonly frustum=new Frustum();
  private readonly bound=new Sphere(undefined,1.45);
  private readonly surveyBounds=new Sphere(undefined,7);
  readonly stats={visible:0,detailed:0};

  constructor(private readonly ground:(x:number,z:number)=>number,private readonly replica=false,
    private readonly survey?:ReplicaWalkerSource){}

  private drawSurvey(models:Models,eye:Point&{y:number},time:number,hour:number){
    const source=this.survey;
    if(!source)return;
    const walkers=this.surveyWalkers??=jackets.map((_,variant)=>new Ped(variant));
    const reach=73,nearby:{pose:SidewalkWalkerPose;y:number;variant:number;distance:number;preferred:boolean}[]=[];
    const storefrontOpen=hour>=storefrontWalk.opens&&hour<storefrontWalk.closes;
    for(const route of nearbySidewalkRoutes(source.tiles(),eye,reach)){
      // The two storefront walks occupy the same narrow surveyed link along their full spans.
      if(storefrontOpen&&route.key===storefrontSurveyLink)continue;
      const pose=sidewalkWalkerPose(route,time),distance=(pose.x-eye.x)**2+(pose.z-eye.z)**2;
      if(distance<7.5**2||distance>reach**2)continue;
      this.surveyBounds.center.set(pose.x,eye.y+.9,pose.z);
      if(!this.frustum.intersectsSphere(this.surveyBounds))continue;
      if(replicaStreetLocations.some(site=>site.visitors.some(visitor=>(pose.x-visitor.x)**2+(pose.z-visitor.z)**2<6**2)))continue;
      const ground=source.dryGround(pose.x,pose.z);
      if(ground===undefined||Math.abs(ground-eye.y)>6)continue;
      const y=source.pavement?.(pose.x,pose.z,ground)??ground;
      this.bound.center.set(pose.x,y+.89,pose.z);
      if(this.frustum.intersectsSphere(this.bound))nearby.push({pose,y,distance,variant:route.variant,preferred:route.preferred});
    }
    nearby.sort((a,b)=>Number(b.preferred)-Number(a.preferred)||a.distance-b.distance);
    const picked:Point[]=[];
    for(const {pose,y,variant,distance} of nearby){
      if(picked.length>=10)break;
      if(picked.some(p=>(pose.x-p.x)**2+(pose.z-p.z)**2<4.8**2))continue;
      const walker=walkers[variant];
      walker.life=time+variant*.73;
      walker.draw(models,{...pose,y,alpha:1});
      picked.push(pose);
      this.stats.visible++;
      if(distance<detailRange**2)this.stats.detailed++;
    }
  }

  /** Submits existing actor shapes only, with no standalone mesh, light or shadow pass. */
  draw(models:Models,camera:Camera,time:number,hour:number,wet:number,outdoor:boolean){
    this.stats.visible=this.stats.detailed=0;
    if(!outdoor)return;
    const eye=camera.position;
    let needsFrustum=true;
    const locations=extraVisitors?allLocations:crowdLocations;
    for(const [place,location] of locations.entries()){
      if(hour<location.opens||hour>=location.closes||
        (eye.x-location.x)**2+(eye.z-location.z)**2>groupRange**2)continue;
      if(needsFrustum){
        this.frustum.setFromProjectionMatrix(this.projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
        needsFrustum=false;
      }
      for(const [index,visitor] of location.visitors.entries()){
        if(place>=crowdLocations.length&&!extraShown(place-crowdLocations.length,index))continue;
        const pose=this.pose;
        pose.key=this.keys[place][index];
        placeVisitor(visitor,time,pose);
        const rangeSq=(eye.x-pose.x)**2+(eye.z-pose.z)**2;
        if(rangeSq>maxRange**2)continue;
        pose.y=this.ground(pose.x,pose.z);
        if(visitor.path==='gardens')pose.y=Math.max(.205,pose.y);
        this.bound.center.set(pose.x,pose.y+.89,pose.z);
        if(!this.frustum.intersectsSphere(this.bound))continue;
        this.stats.visible++;
        const detail=rangeSq<detailRange**2;
        if(detail)this.stats.detailed++;
        if(visitor.action==='walk')this.walkers[visitor.variant].draw(models,pose);
        // Standing visitors take a rig when one is free (an idle, not the scripted gesture).
        else if(!models.skinned?.drawPed(this.walkers[visitor.variant],pose))casualVisitor(models,visitor,pose,time,detail,wet);
      }
    }
    if(this.replica&&models.replicaActorDetail&&models.skinned){
      if(needsFrustum)this.frustum.setFromProjectionMatrix(this.projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
      for(const location of replicaStreetLocations){
        if(hour<location.opens||hour>=location.closes||(eye.x-location.x)**2+(eye.z-location.z)**2>groupRange**2)continue;
        for(const [index,visitor] of location.visitors.entries()){
          const pose=this.streetPose;
          pose.key=`replica-crowd:${location.name}:${index}`;
          pose.authoredWalkSpeed=pose.conversation=undefined;
          placeVisitor(visitor,time,pose,true);
          const rangeSq=(eye.x-pose.x)**2+(eye.z-pose.z)**2;
          if(rangeSq>50**2)continue;
          const ground=this.survey?this.survey.dryGround(pose.x,pose.z):this.ground(pose.x,pose.z);
          if(ground===undefined)continue;
          pose.y=this.survey?.pavement?.(pose.x,pose.z,ground)??ground;
          this.bound.center.set(pose.x,pose.y+.89,pose.z);
          if(!this.frustum.intersectsSphere(this.bound))continue;
          this.stats.visible++;
          if(rangeSq<detailRange**2)streetConversation(visitor,location,time,pose);
          // Keep the authored sidewalk route visible when every skinned slot is in use.
          const walker=this.walkers[visitor.variant];
          walker.life=time+visitor.phase;
          walker.draw(models,pose);
          if(rangeSq<detailRange**2)this.stats.detailed++;
        }
      }
      if(hour>=7.5&&hour<20.5)this.drawSurvey(models,eye,time,hour);
    }
  }
}
