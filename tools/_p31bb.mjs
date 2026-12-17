import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder});
const [tile,rx,rz,rr]=process.argv.slice(2);
const doc=await io.read(`public/replica/v1/architecture/${tile}.glb`);
for(const nd of doc.getRoot().listNodes()){const m=nd.getMesh();if(!m)continue;const t=nd.getTranslation(),s=nd.getScale();
 for(const p of m.listPrimitives()){const mn=p.getMaterial()?.getName()??'';if(!/^Seamed/.test(mn))continue;
  const pos=p.getAttribute('POSITION'),c=p.getAttribute('COLOR_0'),q=[0,0,0],e=[0,0,0,0];
  // cluster by 40m cells
  const H=new Map();
  for(let i=0;i<pos.getCount();i++){pos.getElement(i,q);c.getElement(i,e);const x=q[0]*s[0]+t[0],z=q[2]*s[2]+t[2];const k=Math.round(x/40)+','+Math.round(z/40);const o=H.get(k)??{n:0,r:0,g:0,b:0,x:0,z:0,y:0};o.n++;o.r+=e[0]*255;o.g+=e[1]*255;o.b+=e[2]*255;o.x+=x;o.z+=z;o.y+=q[1]*s[1]+t[1];H.set(k,o);}
  for(const [k,o] of H){const g=o.g/o.n,r=o.r/o.n;if(o.n>=24&&true)console.log(tile,'cell',Math.round(o.x/o.n),Math.round(o.z/o.n),'y',Math.round(o.y/o.n),'n',o.n,'rgb',Math.round(r),Math.round(g),Math.round(o.b/o.n));}}}
