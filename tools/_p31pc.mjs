import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder});
const [tile,x0,x1,z0,z1]=process.argv.slice(2);
for(const [lab,base] of [['ours','public/replica/v1'],['main','/workspace/bta-p24-main/dist/replica/v1']]){
const doc=await io.read(`${base}/parcels/${tile}.glb`);
const H=new Map();
for(const nd of doc.getRoot().listNodes()){const m=nd.getMesh();if(!m)continue;const t=nd.getTranslation(),s=nd.getScale();
 for(const p of m.listPrimitives()){const mn=(p.getMaterial()?.getName()??'').slice(0,16);const pos=p.getAttribute('POSITION'),c=p.getAttribute('COLOR_0'),q=[0,0,0],e=[0,0,0,0];
  for(let i=0;i<pos.getCount();i++){pos.getElement(i,q);const x=q[0]*s[0]+t[0],z=q[2]*s[2]+t[2];if(x<x0||x>x1||z<z0||z>z1)continue;c.getElement(i,e);const k=mn+'|'+[e[0],e[1],e[2]].map(v=>Math.round(v*255/32)*32).join(',');H.set(k,(H.get(k)||0)+1);}}}
console.log(lab,[...H].sort((a,b)=>b[1]-a[1]).slice(0,8).map(x=>x.join(':')).join(' ; '));}
