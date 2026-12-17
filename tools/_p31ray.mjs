import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import fs from 'node:fs';
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder});
const [ex,ey,ez,ax,ay,az,px,py]=process.argv.slice(2,10).map(Number);const base=process.argv[10]||'public/replica/v1';
const eye=[ex,ey,ez],aim=[ax,ay,az];
const sub=(a,b)=>a.map((v,i)=>v-b[i]),nrm=a=>{const l=Math.hypot(...a);return a.map(v=>v/l)};
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const f=nrm(sub(aim,eye)),r=nrm(cross(f,[0,1,0])),u=cross(r,f),th=Math.tan(59*Math.PI/360);
const x=(2*px/1280-1)*th*1280/720,y=(1-2*py/720)*th;const d=nrm(f.map((v,i)=>v+r[i]*x+u[i]*y));
// intersection with ground estimated at y=aim y
const t0=(ey-ay)/-d[1]; const hit=eye.map((v,i)=>v+d[i]*t0);
console.log('hit approx',hit.map(v=>v.toFixed(1)).join(','));
for(const sub of ['tiles','architecture','parcels']){
 const dir=base+'/'+sub,H=new Map();
 for(const f of fs.readdirSync(dir).filter(f=>/^-?\d+_-?\d+\.glb$/.test(f))){
  const doc=await io.read(dir+'/'+f);
  for(const nd of doc.getRoot().listNodes()){const m=nd.getMesh();if(!m)continue;const t=nd.getTranslation(),s=nd.getScale();
   for(const p of m.listPrimitives()){const pos=p.getAttribute('POSITION'),c=p.getAttribute('COLOR_0');const q=[0,0,0],e=[0,0,0,0];
    for(let i=0;i<pos.getCount();i++){pos.getElement(i,q);const w=[q[0]*s[0]+t[0],q[1]*s[1]+t[1],q[2]*s[2]+t[2]];
     if(Math.hypot(w[0]-hit[0],w[2]-hit[2])>14)continue;
     const k=f+'|'+(p.getMaterial()?.getName()??'').slice(0,26)+'|y'+Math.round(w[1]);const o=H.get(k)??[0,0,0,0];if(c)c.getElement(i,e);o[0]+=e[0]*255;o[1]+=e[1]*255;o[2]+=e[2]*255;o[3]++;H.set(k,o);}}}}
 console.log(sub,[...H].map(([k,o])=>`${k}:${o[3]}:${[o[0],o[1],o[2]].map(v=>Math.round(v/o[3])).join(',')}`).join('\n   '));
}
