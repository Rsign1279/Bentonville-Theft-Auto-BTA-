import { campuses, type Campus, type CampusId } from './campuses';
import type { BentonvilleStream, Door } from './BentonvilleStream';

const campusEntries:readonly {id:CampusId;door:number;halfX:number;halfZ:number}[]=[
  {id:'commons',door:17339,halfX:167,halfZ:124},
  {id:'tigers',door:10,halfX:230,halfZ:224},
  {id:'wolverines',door:17412,halfX:255,halfZ:224},
  {id:'library',door:2,halfX:58,halfZ:55},
  {id:'amazeum',door:6113,halfX:96,halfZ:92},
];
// Radii cover each landmark's building and immediate plaza. Square museum and
// courthouse values stay inside the surrounding streets so parked cars remain usable.
const publicPlaces=new Map<number,number>([
  [1,14],[3,30],[5,42],[6,61],[7,65],[11,75],[12,95],[13,64],
  [16,230],[19367,180],[342,108],[5685,35],
]);
const protectsRoom=(door:Door)=>door.rooms.some(([template])=>/school|classroom|public_library|community|school_/.test(template))
  || /school|schoolhouse|community cent(?:er|re)|public library/i.test(door.name??'');

export class ReplicaSafeAreas {
  private readonly campuses:readonly {campus:Campus;x:number;z:number;halfX:number;halfZ:number;door:number}[];
  private readonly publicPlaces:readonly {x:number;z:number;radius:number;name:string}[];

  constructor(private readonly stream:BentonvilleStream){
    const sites=new Map(stream.manifest.landmarks.map(place=>[place.id,place]));
    this.campuses=campusEntries.flatMap(entry=>{
      const site=sites.get(entry.door);
      return site?[{...entry,campus:campuses[entry.id],x:site.point[0],z:site.point[2]}]:[];
    });
    this.publicPlaces=[...publicPlaces].flatMap(([id,radius])=>{
      const site=sites.get(id);
      return site?[{x:site.point[0],z:site.point[2],radius,name:site.name}]:[];
    });
  }

  campusAt(x:number,z:number,door?:Door|null):Campus|null{
    if(door){
      const campus=this.campuses.find(site=>site.door===door.id)?.campus;
      return campus??(protectsRoom(door)?campuses.tigers:null);
    }
    return this.campuses.find(site=>Math.abs(x-site.x)<=site.halfX&&Math.abs(z-site.z)<=site.halfZ)?.campus??null;
  }

  placeAt(x:number,z:number){
    return this.publicPlaces.find(site=>(x-site.x)**2+(z-site.z)**2<site.radius**2)??null;
  }

  streetAllowed(x:number,z:number){
    return !this.campusAt(x,z)&&!this.placeAt(x,z)&&
      !this.stream.waterAt(x,z);
  }
}
