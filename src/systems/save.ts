export type RegionalSave={story?:unknown,recreation?:unknown,weather?:unknown,fleet?:unknown,planning?:unknown,reactions?:unknown,training?:unknown,outdoors?:unknown,landmarks?:unknown,wardrobe?:unknown,outfitter?:unknown,regionalPursuit?:boolean,activePursuit?:boolean,pursuitReports?:unknown,pursuit?:unknown,paintBayWatched?:boolean,detour?:unknown,street?:unknown,streetJobs?:unknown};
export type SavedRide={kind:string;color:number;damage:number;odometer:number;aircraftId?:number;scooter?:true;streetJobId?:string;stolen?:true};
export type SaveData={version:1,x:number,z:number,yaw:number,floor?:number,cash:number,health:number,armor?:number,hour:number,stars:number,activities:unknown,vehicle:null|SavedRide,regional?:RegionalSave};
const key='ozark-after-hours.slot.1';
const slot=(map?:string)=>map?`${key}.replica.${map}`:key;
export const saveGame=(s:SaveData,map?:string)=>{try{localStorage.setItem(slot(map),JSON.stringify(s));return true}catch{return false}};
const vehicleKinds=new Set(['Courier','Wagon','Sprint','GT','Patrol','Bike']);
export function readSave(map?:string):SaveData|null {
  try{
    const s=JSON.parse(localStorage.getItem(slot(map))||'null');
    if(s?.version!==1||![s.x,s.z,s.yaw,s.cash,s.health,s.hour,s.stars].every(Number.isFinite))return null;
    const bound=map?12_000:10_000;
    if(Math.abs(s.x)>bound||Math.abs(s.z)>bound)return null;
    const v=s.vehicle,vehicle:SavedRide|null=v&&(vehicleKinds.has(v.kind)||(map&&['Plane','Pickup','Bus'].includes(v.kind)))&&[v.color,v.damage,v.odometer].every(Number.isFinite)
      ?{kind:v.kind,color:v.color,damage:Math.max(0,Math.min(100,v.damage)),odometer:Math.max(0,v.odometer),
        ...(map&&v.kind==='Plane'&&Number.isInteger(v.aircraftId)&&v.aircraftId>=2000&&v.aircraftId<=2012?{aircraftId:v.aircraftId}:{}),
        ...(map&&v.stolen===true?{stolen:true}:{}),
        ...(v.kind==='Bike'&&v.scooter===true?{scooter:true}:{}),
        ...(typeof v.streetJobId==='string'&&/^[a-z][a-z0-9-]{0,47}$/.test(v.streetJobId)?{streetJobId:v.streetJobId}:{})}:null;
    const regional=s.regional&&typeof s.regional==='object'&&!Array.isArray(s.regional)?s.regional:undefined;
    const armor=Number.isFinite(s.armor)?Math.max(0,Math.min(100,s.armor)):undefined;
    return {version:1,x:s.x,z:s.z,yaw:s.yaw,...(map&&Number.isFinite(s.floor)&&Math.abs(s.floor)<500?{floor:s.floor}:{}),cash:Math.max(0,s.cash),health:Math.max(1,Math.min(100,s.health)),hour:s.hour,stars:Math.trunc(Math.max(0,Math.min(regional?.regionalPursuit===true||regional?.activePursuit===true?6:3,s.stars))),activities:s.activities,vehicle,...(armor===undefined?{}:{armor}),...(regional?{regional}:{})};
  }catch{return null}
}
