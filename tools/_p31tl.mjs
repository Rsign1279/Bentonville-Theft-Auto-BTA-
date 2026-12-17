import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder});
const [sub,x0,x1,z0,z1,...tiles]=process.argv.slice(2);
for(const tile of tiles){
const doc=await io.read(`public/replica/v1/${sub}/${tile}.glb`);
for(const nd of doc.getRoot().listNodes()){const m=nd.getMesh();if(!m)continue;const t=nd.getTranslation(),s=nd.getScale();
 for(const p of m.listPrimitives()){const mn=(p.getMaterial()?.getName()??'').slice(0,28);const pos=p.getAttribute('POSITION'),c=p.getAttribute('COLOR_0'),q=[0,0,0],e=[0,0,0,0];
  const H=new Map();
  for(let i=0;i<pos.getCount();i++){pos.getElement(i,q);const x=q[0]*s[0]+t[0],z=q[2]*s[2]+t[2];if(x<x0||x>x1||z<z0||z>z1)continue;if(c)c.getElement(i,e);else e.fill(1);const k=Math.round(x/30)+','+Math.round(z/30);const o=H.get(k)||{n:0,r:0,g:0,b:0,x:0,z:0,y:0};o.n++;o.r+=e[0]*255;o.g+=e[1]*255;o.b+=e[2]*255;o.x+=x;o.z+=z;o.y+=q[1]*s[1]+t[1];H.set(k,o);}
  for(const [k,o] of H){const r=o.r/o.n,g=o.g/o.n;if(o.n>=40&&g>=r*1.2&&(r+g)/2<90)console.log(tile,mn,'@',Math.round(o.x/o.n),Math.round(o.z/o.n),'y',Math.round(o.y/o.n),'n',o.n,'rgb',Math.round(r),Math.round(g),Math.round(o.b/o.n));}}}}
