import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, SRGBColorSpace } from 'three';

export const treeSpecies = ['white oak', 'red maple', 'flowering dogwood', 'eastern red cedar', 'shortleaf pine'] as const;
const size=96, pixelWidth=size*8, pixelHeight=size*4;
const palettes=[
  [[55,74,40],[86,111,55],[133,152,80]],
  [[48,72,35],[81,113,49],[137,156,83]],
  [[67,83,43],[100,129,61],[156,167,97]],
  [[38,62,44],[58,91,59],[94,121,77]],
  [[42,62,41],[60,93,55],[101,126,79]],
] as const;
const tau=Math.PI*2;

class WoodlandAtlas extends DataTexture {
  private users=0;

  retain(){
    this.users++;
    return this;
  }

  override dispose(){
    // The streamer visits each unique texture once per tile on eviction.
    if(this.users>0&&--this.users===0)super.dispose();
  }
}

let atlas:WoodlandAtlas|undefined;

export function treeRandom(seed:number) {
  let n=seed>>>0;
  return ()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296};
}

function foliageBytes() {
  const bytes=new Uint8Array(pixelWidth*pixelHeight*4);
  let originX=0,originY=0;
  const setCell=(column:number,row:number)=>{originX=size*column;originY=size*row};
  const paint=(x:number,y:number,r:number,g:number,b:number,coverage=1)=>{
    if(x<3||y<3||x>=size-3||y>=size-3||coverage<=0)return;
    const i=4*((originY+y)*pixelWidth+originX+x);
    if(coverage*255>=bytes[i+3]*.7){bytes[i]=r;bytes[i+1]=g;bytes[i+2]=b;}
    bytes[i+3]=Math.max(bytes[i+3],Math.round(Math.min(1,coverage)*255));
  };
  const line=(ax:number,ay:number,bx:number,by:number,width:number,color:readonly number[])=>{
    const n=Math.ceil(Math.hypot(bx-ax,by-ay)*1.5);
    for(let i=0;i<=n;i++){
      const f=i/Math.max(1,n),x=Math.round(ax+(bx-ax)*f), y=Math.round(ay+(by-ay)*f);
      paint(x,y,color[0],color[1],color[2]);
      if(width>1){paint(x+1,y,color[0],color[1],color[2]);paint(x,y+1,color[0],color[1],color[2]);}
    }
  };
  const leaf=(x:number,y:number,length:number,width:number,angle:number,species:number,light:number,rng:()=>number)=>{
    const forwardX=Math.cos(angle),forwardY=Math.sin(angle);
    const max=Math.ceil(Math.max(length,width));
    const colors=palettes[species], ink=colors[light>.65?2:light>.29?1:0];
    const baseY=Math.round(y),baseX=Math.round(x),vein=1/(width*2);
    for(let iy=Math.max(3,baseY-max);iy<=Math.min(size-4,baseY+max);iy++)for(let ix=Math.max(3,baseX-max);ix<=Math.min(size-4,baseX+max);ix++){
      const dx=ix-x,dy=iy-y;
      const a=(dx*forwardX+dy*forwardY)/length;
      const t=(-dx*forwardY+dy*forwardX)/width;
      if(Math.abs(a)>1||Math.abs(t)>1)continue;
      const edge=Math.sqrt(Math.max(0,1-a*a))*(species===0?.80+.18*Math.sin((a+1)*10.5):species===1?.86+.14*Math.sin((a+1)*7.85):1);
      const alpha=(edge-Math.abs(t))*width+.5;
      if(alpha<=0)continue;
      const lamina=(1- Math.abs(t)*.13 +a*.05)*(Math.abs(t)<vein?1.15:1)*(.91+rng()*.18);
      paint(ix,iy,ink[0]*lamina,ink[1]*lamina,ink[2]*lamina,alpha);
    }
  };
  for(let species=0;species<treeSpecies.length;species++){
    const rng=treeRandom(348163+species*3571), evergreen=species>=3;
    setCell(species,0);
    for(let twig=0;twig<5;twig++){
      const direction=tau*twig/5+(rng()-.5)*.22, extent=26+rng()*13;
      const sx=Math.cos(direction),sy=Math.sin(direction);
      line(45,46,45+sx*extent,46+sy*extent,1,[74,66,46]);
      const leaves=evergreen?56:36;
      for(let i=0;i<leaves;i++){
        const t=(i+.6)/leaves;
        const spread=Math.sin(t*Math.PI)*(.27+rng()*.24)*extent;
        const side=(i%2===0?-1:1),lx=45+sx*extent*t-sy*spread*side,ly=46+sy*extent*t+sx*spread*side;
        const length=evergreen?3.6+rng()*4:3.7+rng()*4.1;
        const width=evergreen?1.1+rng()*1.5:length*(species===2?.61:.50);
        leaf(lx,ly,length,width,direction+side*(.30+rng()*.85),species,rng(),rng);
      }
    }
    // Silhouette and separated boughs are composited in the canopy atlas,
    // so distant trees still have visible holes and individual silhouettes.
    for(let overhead=0;overhead<2;overhead++){
      setCell(species,overhead+1);
      if(!overhead)line(47,5,47,evergreen?86:67,2,[84,72,51]);
      const sprays=overhead?31:evergreen?30:29;
      for(let group=0;group<sprays;group++){
        const t=(group+.5)/sprays, angle=group*2.39996323+rng()*.5;
        const radius=(overhead?Math.sqrt(t)*.81:Math.sin(t*Math.PI)*.77)*(.72+rng()*.28);
        const x=overhead?47+Math.cos(angle)*radius*43:evergreen?47+Math.sin(angle)*(1-t)*(24+rng()*12):47+Math.cos(angle)*radius*43;
        const y=overhead?47+Math.sin(angle)*radius*43:evergreen?17+t*68:35+t*48+(rng()-.5)*7;
        const cluster=evergreen?(1-t)*9+3:8+rng()*5;
        if(!overhead)line(47,Math.max(5,y-12),x,y,1,[73,61,44]);
        for(let i=0;i<(evergreen?31:26);i++){
          const a=rng()*tau, r=Math.sqrt(rng())*cluster;
          const lx=x+Math.cos(a)*r,ly=y+Math.sin(a)*r*(evergreen?.55:.75);
          leaf(lx,ly,1.3+rng()*(evergreen?3.2:2.9),.8+rng()*1.43,a,species,rng(),rng);
        }
      }
    }
  }
  // A tuft sheet shares the understory draw with the low dogwood cards.
  // Curves and seed heads break up repeated silhouettes against light pavement.
  setCell(5,1);
  const grass=treeRandom(594164);
  for(let i=0;i<48;i++){
    const root=25+grass()*46, height=18+grass()*61, direction=(grass()-.5)*54;
    const ink=palettes[i%9===0?2:0][i%3];
    for(let y=8;y<8+height;y++){
      const t=(y-8)/height, x=root+direction*t*t+Math.sin(t*2.1+i)*1.3;
      const blade=(1-t)*1.9+.45;
      for(let p=Math.ceil(x-blade);p<=Math.floor(x+blade);p++){
        paint(p,y,ink[0],ink[1],ink[2],Math.min(1,blade+.4-Math.abs(p-x)));
      }
    }
    if(i%7===0)line(Math.round(root+direction),Math.round(8+height),
      Math.round(root+direction*1.12),Math.round(14+height),1,[147,127,71]);
  }
  setCell(0,3);
  for(let y=3;y<size-3;y++)for(let x=3;x<size-3;x++){
    const grain=Math.sin(x*.61+Math.sin(y*.175)*.95)
      +.36*Math.sin(x*1.22+y*.06)+.27*Math.sin(x*.30-y*.29);
    const f=.84+grain*.09;
    paint(x,y,95*f,77*f,58*f);
  }
  return bytes;
}

/** One immutable GPU atlas for every resident woodland tile. */
export function replicaTreeAtlas() {
  if(!atlas){
    atlas=new WoodlandAtlas(foliageBytes(),pixelWidth,pixelHeight,RGBAFormat);
    atlas.colorSpace=SRGBColorSpace;
    atlas.magFilter=LinearFilter;
    atlas.minFilter=LinearMipmapLinearFilter;
    atlas.generateMipmaps=true;
    atlas.anisotropy=2;
    atlas.needsUpdate=true;
  }
  return atlas.retain();
}
