import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder});
const [base,sub,tile,x0,x1,z0,z1]=process.argv.slice(2);
const doc=await io.read(`${base}/${sub}/${tile}${process.env.FAR?".far":""}.glb`);
const H=new Map();
for(const nd of doc.getRoot().listNodes()){const m=nd.getMesh();if(!m)continue;const t=nd.getTranslation(),s=nd.getScale();
 for(const p of m.listPrimitives()){const mn=(p.getMaterial()?.getName()??'').slice(0,40);const pos=p.getAttribute('POSITION'),q=[0,0,0];
  for(let i=0;i<pos.getCount();i++){pos.getElement(i,q);const x=q[0]*s[0]+t[0],z=q[2]*s[2]+t[2];if(x<x0||x>x1||z<z0||z>z1)continue;H.set(mn,(H.get(mn)||0)+1);}}}
console.log(sub,tile,[...H].sort((a,b)=>b[1]-a[1]).map(x=>x.join(':')).join(' ; '));
