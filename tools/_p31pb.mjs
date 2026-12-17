import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder});
const [tile,x0,x1,z0,z1]=process.argv.slice(2).map((v,i)=>i?+v:v);
const doc=await io.read(`public/replica/v1/parcels/${tile}.glb`);
const g=new Map();
for(const nd of doc.getRoot().listNodes()){const m=nd.getMesh();if(!m)continue;const t=nd.getTranslation(),s=nd.getScale();
 for(const p of m.listPrimitives()){const pos=p.getAttribute('POSITION'),c=p.getAttribute('COLOR_0'),q=[0,0,0],e=[0,0,0,0];
  for(let i=0;i<pos.getCount();i++){pos.getElement(i,q);const x=q[0]*s[0]+t[0],z=q[2]*s[2]+t[2];if(x<x0||x>x1||z<z0||z>z1)continue;c.getElement(i,e);
   const k=Math.floor(x/10)*10+','+Math.floor(z/10)*10;const o=g.get(k)||{n:0,r:0,gg:0,b:0};o.n++;o.r+=e[0]*255;o.gg+=e[1]*255;o.b+=e[2]*255;g.set(k,o);}}}
const rows=[...g].map(([k,o])=>[k,o.n,Math.round(o.r/o.n),Math.round(o.gg/o.n),Math.round(o.b/o.n)]);
for(const r of rows.sort((a,b)=>a[0].localeCompare(b[0],undefined,{numeric:true})))console.log(r.join(' '));
