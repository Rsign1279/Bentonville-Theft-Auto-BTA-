import { crystalArchitectureKits } from './replica-crystal-kits.mjs';
import { eighthStreetArchitectureKits } from './replica-eighth-street-kits.mjs';
import { downtownArchitectureKits } from './replica-downtown-kits.mjs';
import { downtownExtensionKits, eighthStreetExtensionKits } from './replica-downtown-extension-kits.mjs';
import { squareBlockKits } from './replica-square-block-kits.mjs';
import { marketBlockKits } from './replica-market-block.mjs';
import { promenadeKit } from './replica-promenade-block.mjs';
import { commercialBlockKit, commercialBlockKits } from './replica-commercial-blocks.mjs';
import { westMainKits } from './replica-west-main-block.mjs';
import { neighborhoodKits } from './replica-neighborhood-kits.mjs';

/** Per-volume designs fitted to the pinned Bentonville survey. These are
 * original finish and envelope designs for otherwise anonymous volumes.
 * The actual file still supplies each corner, eave, facet and door anchor. */
const kits = [
  {id:6209,key:'w1287526111',region:'Crystal fringe',style:'arcade',body:'stone',bodyColor:0xb3a185,
    trim:0xc8b79b,frames:0x444843,glassTone:0x445a60,roof:'membrane',roofColor:0x87897c,
    floor:3.42,bay:3.18,width:.70,glass:.57,plinth:.39,lintel:.27,coping:.40,inset:.21,
    roofTreatment:'long lights',primaryFaces:4650,primaryMinZ:-1715},
  {id:6214,key:'w1287526121',region:'Crystal fringe',style:'ribbon',body:'stone',bodyColor:0xa6a497,
    trim:0xc3b9a1,frames:0x3d4c4a,glassTone:0x3c5356,roof:'membrane',roofColor:0x777f7c,
    floor:3.37,bay:4.28,width:.83,glass:.46,plinth:.50,lintel:.26,coping:.37,inset:.22,
    roofTreatment:'service deck',primaryFaces:3150},
  {id:5679,key:'w1085482150',region:'8th Street',style:'clerestory',body:'steel',bodyColor:0x909488,
    trim:0xb9b5a4,frames:0x525451,glassTone:0x596d72,roof:'standing',roofColor:0x808177,
    floor:5.40,bay:3.52,width:.66,glass:.41,plinth:.52,lintel:.26,coping:.33,inset:.16},
  {id:1238,key:'w1276542132',region:'Northwest J',style:'sash',body:'brick',bodyColor:0x976650,
    trim:0xb7b6a5,frames:0x4d524a,glassTone:0x587784,roof:'shingle',roofColor:0x4e5454,
    floor:2.78,bay:2.98,width:.54,glass:.53,plinth:.42,lintel:.14,coping:.23,inset:.16},
  {id:1264,key:'w1278303749',region:'Northwest J',style:'sash',body:'siding',bodyColor:0x9eaaa0,
    trim:0xccc6ad,frames:0x465a54,glassTone:0x587683,roof:'shingle',roofColor:0x515a5a,
    floor:3.16,bay:2.80,width:.54,glass:.58,plinth:.46,lintel:.16,coping:.23,inset:.16},
  {id:1265,key:'w1278303750',region:'Northwest J',style:'sash',body:'brick',bodyColor:0xa27860,
    trim:0xc1b8a5,frames:0x4c584d,glassTone:0x58727c,roof:'shingle',roofColor:0x575954,
    floor:2.68,bay:2.83,width:.56,glass:.54,plinth:.47,lintel:.16,coping:.21,inset:.17},
  {id:1266,key:'w1278303751',region:'Northwest J',style:'sash',body:'siding',bodyColor:0xb9aa8e,
    trim:0xc9c2a9,frames:0x655a4a,glassTone:0x56717c,roof:'shingle',roofColor:0x686251,
    floor:2.77,bay:2.75,width:.56,glass:.53,plinth:.41,lintel:.16,coping:.22,inset:.15},
  {id:1267,key:'w1278303752',region:'Northwest J',style:'sash',body:'siding',bodyColor:0x879b99,
    trim:0xb4bcac,frames:0x465c58,glassTone:0x5b7680,roof:'shingle',roofColor:0x535d63,
    floor:2.83,bay:2.84,width:.53,glass:.53,plinth:.45,lintel:.14,coping:.23,inset:.17},
  {id:1280,key:'w1278304480',region:'Northwest J',style:'clerestory',body:'brick',bodyColor:0x9d6753,
    trim:0xc8ad92,frames:0x4b5046,glassTone:0x587787,roof:'membrane',roofColor:0x7e7d6b,
    floor:3.16,bay:3.10,width:.65,glass:.49,plinth:.41,lintel:.18,coping:.24,inset:.16},
  {id:1281,key:'w1278304481',region:'Northwest J',style:'sash',body:'siding',bodyColor:0xb7b5a2,
    trim:0xccb9a2,frames:0x5d655a,glassTone:0x5c7781,roof:'shingle',roofColor:0x696558,
    floor:2.72,bay:2.78,width:.58,glass:.54,plinth:.46,lintel:.16,coping:.21,inset:.17},
];

const districtKits=[...eighthStreetArchitectureKits,...crystalArchitectureKits];
export const architectureKits = new Map([
  ...kits,
  ...districtKits.map(kit=>({...kit,authoredBlock:true})),
  ...downtownArchitectureKits,
  ...downtownExtensionKits,
  ...eighthStreetExtensionKits,
  ...squareBlockKits,
  ...marketBlockKits,
  ...commercialBlockKits,
  ...westMainKits,
  ...neighborhoodKits,
].map(kit=>[kit.id,commercialBlockKit(promenadeKit(kit))]));

export function ordinarySurveyHotel(site) {
  const kit=architectureKits.get(site.id);
  return site.layer==='buildings'&&kit?.style==='hotel'&&site.key===kit.key&&
    site.kind===kit.kind&&site.type===kit.type;
}

export function fittedArchitectureKit(site) {
  if(site?.protected||site?.layer!=='buildings')return;
  const kit=architectureKits.get(site.id);
  return kit?.key===site.key?kit:undefined;
}

const regionalProfiles={
  craftsman:{style:'sash',plinth:.42,lintel:.14,coping:.21},
  colonial:{style:'sash',plinth:.45,lintel:.17,coping:.25},
  ranch:{style:'sash',plinth:.36,lintel:.11,coping:.19},
  store:{style:'display',plinth:.37,lintel:.22,coping:.32},
  offices:{style:'ribbon',plinth:.42,lintel:.19,coping:.28},
  masonry:{style:'arcade',plinth:.43,lintel:.20,coping:.29},
  warehouse:{style:'clerestory',plinth:.48,lintel:.19,coping:.27},
  workshop:{style:'clerestory',plinth:.53,lintel:.18,coping:.24},
};

export function ordinaryArchitectureProfile(site,form) {
  if(site?.protected||site?.layer!=='buildings'||!site.key||site.area<97)return;
  return regionalProfiles[form];
}

/** Repeat the floor datum around faceted and stepped geometry. A chart may
 * expose only the part of a floor above its footing or below the next roof. */
export function kitWallFloors(low,top,plane,storey,groundHeight=storey) {
  if(groundHeight!==storey) {
    const next=plane+groundHeight;
    const basement=low<plane?kitWallFloors(low,Math.min(top,plane),plane,storey):[];
    if(top<=plane)return basement;
    const ground=low<next?[{level:0,y:plane,cap:next}]:[];
    if(top<=next)return [...basement,...ground];
    const upper=kitWallFloors(Math.max(low,next),top,next,storey);
    return [...basement,...ground,...upper.map(span=>({...span,level:span.level+1}))];
  }
  const first=Math.floor((low-plane)/storey);
  const past=Math.ceil((top-plane)/storey);
  return Array.from({length:past-first},(_,i)=>{
    const level=first+i,y=plane+level*storey;
    return {level,y,cap:y+storey};
  });
}
