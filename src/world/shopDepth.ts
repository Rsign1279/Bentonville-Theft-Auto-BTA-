import type {Footprint} from './mapData';
export const shopStyles=new Set(['shop','cafe','dime','hotel','mercantile']);
export const showroomDepth=(b:Footprint)=>shopStyles.has(b.style)&&Math.abs(b.x)<87&&Math.abs(b.z)<87?3.35:0;

const centeredEntrances=new Set(['OZARK COFFEE','OZARK HOTEL','FLOURISH','HWY 71 DINER','BENTONVILLE POLICE']);
export function storefrontBays(b:Footprint,count:number){
  return b.label&&centeredEntrances.has(b.label)&&count%2===0?count-1:count;
}
