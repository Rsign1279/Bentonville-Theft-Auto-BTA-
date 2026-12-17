import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder});
const [base,sub,tile,x0,x1,z0,z1]=process.argv.slice(2);
const doc=await io.read(`${base}/${sub}/${tile}.glb`);
for(const nd of doc.getRoot().listNodes()){const m=nd.getMesh();if(!m)continue;const t=nd.getTranslation(),s=nd.getScale();
 for(const p of m.listPrimitives()){const mn=(p.getMaterial()?.getName()??'');if(!/Site/.test(mn))continue;const pos=p.getAttribute('POSITION'),c=p.getAttribute('COLOR_0'),q=[0,0,0],e=[0,0,0,0];
  const idx=p.getIndices();console.log('prim verts',pos.getCount(),'idx',idx?.getCount());
  for(let i=0;i<pos.getCount();i++){pos.getElement(i,q);const x=q[0]*s[0]+t[0],z=q[2]*s[2]+t[2];if(x<x0||x>x1||z<z0||z>z1)continue;c.getElement(i,e);console.log(i,x.toFixed(1),(q[1]*s[1]+t[1]).toFixed(2),z.toFixed(1),e.slice(0,3).map(v=>Math.round(v*255)).join(','));}}}
