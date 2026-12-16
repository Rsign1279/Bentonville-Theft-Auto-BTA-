#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Document, NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization, KHRTextureTransform } from '@gltf-transform/extensions';
import { quantize, reorder, weld } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { architectureUvRange, buildArchitectureGeometry, buildingRandom, indexBuildingSurvey } from './replica-architecture.mjs';
import { bakeArchivedRooftops, loadRoofBake } from './bake-replica-rooftops.mjs';

const replicaId='bta6-1c53c2cf925054341eb0';
const registryHash='6d954b4ce7d004c4411dbf2cabe02a1ce9593a96f86c903b757a2da6917c81d9';
const replicaDirectory=new URL('../public/replica/v1/',import.meta.url);
const details={
  flat:['Milled stone, trim and painted steel',.80,.04],
  brick:['Fired masonry and lime mortar',.86,.01],
  siding:['Weathered siding and sheet cladding',.76,.07],
  glass:['Daylit glass and room depth',.195,.39],
  'display-glass':['Clear coated market display glass',.24,.17],
  'far-glass':['Distance glazing',.35,.18],
  'far-roof':['Distance roof finishes',.82,.07],
  'flat-roof':['Gravel and weathered rubber membrane',.85,.03],
  'metal-roof':['Seamed metal roof sheets',.62,.35],
  shingle:['Rough sawn and composition shingles',.82,.025],
  'window-wall':['Aperture-pattern wall finish',.78,.08],
  'roof-plant':['Surveyed roof coping, service rooms and solar racks',.78,.12],
};
const components={SCALAR:1,VEC2:2,VEC3:3,VEC4:4};
const arrays={5120:Int8Array,5121:Uint8Array,5122:Int16Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array};
const normalize={5120:127,5121:255,5122:32767,5123:65535};
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');

async function replaceAsset(file,bytes) {
  const temporary=file+'.'+process.pid+'.tmp';
  try{
    await writeFile(temporary,bytes,{flag:'wx'});
    await rename(temporary,file);
  }finally{
    await unlink(temporary).catch(error=>{if(error.code!=='ENOENT')throw error;});
  }
}

export function readArchiveModel(bytes) {
  const length=bytes.readUInt32LE(12),dataStart=28+length;
  const document=JSON.parse(bytes.toString('utf8',20,20+length));
  function accessor(index) {
    const a=document.accessors[index],view=document.bufferViews[a.bufferView];
    const Type=arrays[a.componentType],stride=components[a.type];
    assert.equal(view.buffer,0);
    assert.ok(Type&&stride);
    assert.ok(!a.sparse&&(!view.byteStride||view.byteStride===stride*Type.BYTES_PER_ELEMENT));
    const offset=bytes.byteOffset+dataStart+(view.byteOffset??0)+(a.byteOffset??0);
    const data=new Type(bytes.buffer,offset,a.count*stride);
    if(a.normalized&&normalize[a.componentType]){
      const scale=normalize[a.componentType];
      return Float32Array.from(data,value=>Math.max(-1,value/scale));
    }
    return data;
  }
  return {document,accessor};
}

function wrapped(value) {return value-Math.floor(value);}
const seam=(value,width)=>Math.min(1,Math.min(wrapped(value),1-wrapped(value))/width);
function materialTexel(kind,x,y) {
  const tx=x/128,ty=y/128;
  const grit=buildingRandom((x&127)+128*(y&127),7)-.5;
  const mottled=.5*Math.sin(tx*4*Math.PI+ty*2*Math.PI)+.5*Math.cos(tx*6*Math.PI-ty*4*Math.PI);
  if(kind==='brick') {
    const row=Math.floor(ty*8),along=tx*8+(row%2)*.5;
    const block=(Math.floor(along)+37*row)%8;
    const color=buildingRandom(block+row*43,19)-.5;
    const mortar=1-Math.min(seam(ty*8,.10),seam(along,.05));
    return [.84+.25*color+.12*grit+.045*mottled-.20*mortar,.47+.36*(1-mortar)+grit*.06];
  }
  if(kind==='siding') {
    const course=wrapped(ty*8),lap=Math.min(1,course*11);
    return [.83+.1*lap+.07*grit+.035*mottled,.38+.41*lap-.23*course];
  }
  if(kind==='shingle') {
    const course=Math.floor(ty*9),along=tx*8+(course%2)*.5;
    const tile=buildingRandom(((Math.floor(along)+course*43)%8)+course*29,69);
    const edge=Math.min(seam(along,.108),seam(ty*9,.105));
    return [.76+.17*tile+.13*grit+.06*mottled-.22*(1-edge),.47+.38*edge+.10*grit];
  }
  if(kind==='metal-roof') {
    const seamShadow=1-seam(tx*4,.10);
    return [.88-.24*seamShadow+.07*mottled+.07*grit,.55+.33*seamShadow];
  }
  if(kind==='flat-roof') {
    const joint=1-seam(ty*3,.033);
    const fading=.5+.5*Math.sin(tx*2*Math.PI+ty*4*Math.PI);
    return [.89+.11*grit+.08*mottled-.19*joint-.14*fading,.56+.21*grit-.19*joint];
  }
  if(kind==='window-wall') {
    const xWindow=Math.abs(tx-.5),yWindow=Math.abs(ty-.51);
    const jamb=xWindow<.285&&yWindow<.272;
    const glass=xWindow<.245&&yWindow<.220;
    const mullion=xWindow<.016||Math.abs(ty-.44)<.017;
    const sill=xWindow<.326&&Math.abs(ty-.235)<.023;
    const brick=seam(ty*9,.084)*seam(tx*5+Math.floor(ty*9)*.5,.055);
    if(sill)return [.72+.11*grit,.72];
    if(glass&&!mullion)return [.15+.19*ty+.031*mottled,.42];
    if(jamb)return [.32+.10*grit,.65];
    return [.86+.10*brick+.065*grit+.055*mottled,.69+.085*brick];
  }
  if(kind==='far-roof') {
    const seamShadow=1-seam(tx*4,.050);
    return [.87+.092*mottled+.08*grit-.16*seamShadow,.53+.17*seamShadow];
  }
  return [.95+.07*grit+.034*mottled,.54+grit*.08];
}

async function surfaceTextures() {
  const size=128,images=new Map();
  for(const kind of ['flat','brick','siding','shingle','metal-roof','flat-roof','window-wall','far-roof']) {
    const color=Buffer.alloc(size*size*3),normal=Buffer.alloc(size*size*3);
    const srgb=value=>Math.round(255*(value<.0031308?value*12.92:1.055*value**(1/2.4)-.055));
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const [tone]=materialTexel(kind,x,y),at=(x+y*size)*3;
      const dx=(materialTexel(kind,x+1,y)[1]-materialTexel(kind,x-1,y)[1])*.56;
      const dy=(materialTexel(kind,x,y+1)[1]-materialTexel(kind,x,y-1)[1])*.56;
      const length=Math.hypot(dx,dy,1);
      color[at]=srgb(Math.max(.08,Math.min(1,tone)));
      color[at+1]=Math.round(color[at]*.99);
      color[at+2]=Math.round(color[at]*.976);
      normal[at]=Math.round(127.5-127.5*dx/length);
      normal[at+1]=Math.round(127.5+127.5*dy/length);
      normal[at+2]=Math.round(127.5+127.5/length);
    }
    const pack=bytes=>sharp(bytes,{raw:{width:size,height:size,channels:3}}).png({
      compressionLevel:9,palette:true,colours:kind==='flat'?16:48,dither:0,
    }).toBuffer();
    images.set(kind,await Promise.all([pack(color),pack(normal)]));
  }
  return images;
}

async function writeTile(io,images,root,report,destination) {
  const {batch,sourceNodes,sourceCuts}=report,doc=new Document();
  const extras={architectureVersion:1,sourceNodes};
  if(Object.keys(sourceCuts).length)extras.sourceCuts=sourceCuts;
  const scene=doc.createScene('Rebuilt surveyed architecture').setExtras(extras);
  const buffer=doc.createBuffer(),materials=new Map();
  const textureTransform=doc.createExtension(KHRTextureTransform).setRequired(true);
  const textured=style=>images.has(style)&&(!batch.far||style==='far-roof'||style==='window-wall');
  const materialFor=style=>{
    if(materials.has(style))return materials.get(style);
    const [label,roughness,metalness]=details[style];
    const material=doc.createMaterial(label).setRoughnessFactor(roughness).setMetallicFactor(metalness);
    if(style==='display-glass')material.setAlphaMode('BLEND').setBaseColorFactor([1,1,1,.28]);
    if(textured(style)) {
      const [color,normal]=images.get(style);
      material.setBaseColorTexture(doc.createTexture(style+' albedo').setImage(color).setMimeType('image/png'));
      if(!batch.far) {
        material.setNormalTexture(doc.createTexture(style+' relief').setImage(normal).setMimeType('image/png'));
        material.setNormalScale(style==='flat'?.22:style==='shingle'?.88:.74);
      }
      for(const info of [material.getBaseColorTextureInfo(),material.getNormalTextureInfo()].filter(Boolean)) {
        info.setExtension(KHRTextureTransform.EXTENSION_NAME,textureTransform.createTransform().setScale([architectureUvRange,architectureUvRange]));
      }
    }
    materials.set(style,material);
    return material;
  };
  const access=(data,type)=>doc.createAccessor().setType(type).setArray(data).setBuffer(buffer);
  for(const {origin,surfaces} of batch.cells.values()) {
    const node=doc.createNode('Surveyed building block').setTranslation(origin).setExtras({group:'replica_architecture'});
    const mesh=doc.createMesh('Building envelopes');
    for(const [style,entry] of surfaces) {
      if(!entry.index.length)continue;
      const indices=entry.position.length/3>65535?new Uint32Array(entry.index):new Uint16Array(entry.index);
      const primitive=doc.createPrimitive().setIndices(access(indices,'SCALAR')).setMaterial(materialFor(style))
        .setAttribute('POSITION',access(new Float32Array(entry.position),'VEC3'))
        .setAttribute('NORMAL',access(new Float32Array(entry.normal),'VEC3'))
        .setAttribute('COLOR_0',access(new Uint8Array(entry.color),'VEC3').setNormalized(true));
      if(textured(style)) {
        const coordinates=Int16Array.from(entry.uv,value=>{
          if(Math.abs(value)>architectureUvRange)throw Error('Architectural UV is outside the packed interval');
          return Math.round(value*32767/architectureUvRange);
        });
        primitive.setAttribute('TEXCOORD_0',access(coordinates,'VEC2').setNormalized(true));
      }
      mesh.addPrimitive(primitive);
    }
    if(mesh.listPrimitives().length)scene.addChild(node.setMesh(mesh));
  }
  await doc.transform(
    weld(),
    reorder({encoder:MeshoptEncoder,target:'size'}),
    quantize({pattern:/^(POSITION|NORMAL|COLOR_0)$/,quantizePosition:15,quantizeNormal:9,quantizeColor:8,quantizationVolume:'mesh'}),
  );
  doc.createExtension(EXTMeshoptCompression).setRequired(true)
    .setEncoderOptions({method:EXTMeshoptCompression.EncoderMethod.FILTER});
  const bytes=await io.writeBinary(doc);
  await replaceAsset(resolve(root,destination),bytes);
  return {bytes:bytes.length,sha256:digest(bytes)};
}

export async function buildReplicaArchitecture(sourceDir,only=[],destination) {
  const registry=await readFile(resolve(sourceDir,'reports/volume6.json'));
  assert.equal(digest(registry),registryHash,'Use the pinned replica source volume registry');
  const {buildings}=JSON.parse(registry);
  assert.equal(buildings.length,19367,'Use the replica source volume registry');
  const survey=indexBuildingSurvey(buildings);
  const root=destination??fileURLToPath(new URL('architecture/',replicaDirectory));
  await mkdir(root,{recursive:true});
  const manifest=JSON.parse(await readFile(new URL('manifest.json',replicaDirectory)));
  assert.equal(manifest.id,replicaId);
  const images=await surfaceTextures();
  const roofs=await loadRoofBake();
  await MeshoptEncoder.ready;
  const io=new NodeIO().registerExtensions([EXTMeshoptCompression,KHRMeshQuantization,KHRTextureTransform])
    .registerDependencies({'meshopt.encoder':MeshoptEncoder});
  const materials=new Map();
  const index={version:1,tiles:{}};
  const selected=new Set(only);
  if(only.length) {
    try{Object.assign(index.tiles,JSON.parse(await readFile(resolve(root,'index.json'),'utf8')).tiles);}
    catch(error){if(error.code!=='ENOENT')throw error;}
  }
  const summary=()=>({tiles:0,sites:new Set(),kitSites:new Set(),kitWallSites:new Set(),profileSites:new Set(),
    sourceFaces:0,faces:0,windows:0,roofWells:0,
    rooftopFaces:0,solarBanks:0,bytes:0,protectedFaces:0,retainedFaces:0,peakBytes:0});
  const coverage={registrySha256:registryHash,near:summary(),far:summary()};
  for(const tile of manifest.tiles) {
    if(selected.size&&!selected.has(tile.id))continue;
    const entries={};
    for(const lod of ['near','far']) {
      const bytes=await readFile(new URL(tile[lod],replicaDirectory));
      assert.equal(digest(bytes),tile.sha256[lod],`Incorrect surveyed archive in ${tile.id} ${lod}`);
      const {document,accessor}=readArchiveModel(bytes);
      const far=lod==='far';
      const report=buildArchitectureGeometry(document,accessor,survey,far);
      const {batch,sourceNodes}=report;
      if(!sourceNodes.length)continue;
      const summary=coverage[lod];
      if(!far) {
        const {doors}=JSON.parse(await readFile(new URL(tile.data,replicaDirectory)));
        const {fixtures,panels}=bakeArchivedRooftops(report,document,accessor,doors,roofs);
        summary.rooftopFaces+=fixtures;
        summary.solarBanks+=panels;
      }
      const file=tile.id+(far?'.far':'')+'.glb';
      entries[lod]=await writeTile(io,images,root,report,file);
      summary.tiles++;
      summary.sourceFaces+=batch.sourceFaces;summary.faces+=batch.faces;summary.windows+=batch.glazed;
      summary.roofWells+=batch.roofWells.size;
      summary.retainedFaces+=batch.retainedFaces;
      summary.bytes+=entries[lod].bytes;summary.protectedFaces+=batch.protectedFaces;
      summary.peakBytes=Math.max(summary.peakBytes,entries[lod].bytes);
      batch.sites.forEach(site=>summary.sites.add(site));
      batch.kitSites.forEach(site=>summary.kitSites.add(site));
      batch.kitWallSites.forEach(site=>summary.kitWallSites.add(site));
      batch.profileSites.forEach(site=>summary.profileSites.add(site));
      for(const [family,faces] of batch.families)materials.set(family,(materials.get(family)??0)+faces);
      console.log(file,sourceNodes.length+' source nodes',batch.glazed+' glazed bays',
        batch.faces+' triangles',entries[lod].bytes+' bytes');
    }
    if(Object.keys(entries).length)index.tiles[tile.id]=entries;
  }
  assert.ok(!selected.size||[...selected].every(id=>manifest.tiles.some(tile=>tile.id===id)));
  if(selected.size===0||Object.keys(index.tiles).length)await replaceAsset(resolve(root,'index.json'),JSON.stringify(index)+'\n');
  for(const lod of ['near','far']){
    coverage[lod].sites=coverage[lod].sites.size;
    coverage[lod].profileSites=coverage[lod].profileSites.size;
    coverage[lod].kitSites=Array.from(coverage[lod].kitSites).sort((a,b)=>a-b);
    coverage[lod].kitWallSites=Array.from(coverage[lod].kitWallSites).sort((a,b)=>a-b);
  }
  console.log(JSON.stringify({...coverage,families:Object.fromEntries(materials)},null,2));
  return index;
}

if(process.argv[1]===fileURLToPath(import.meta.url)) {
  const [sourceDir,...tiles]=process.argv.slice(2);
  if(!sourceDir)throw Error('Pass the pinned Bentonville-3d checkout and optional tile IDs');
  await buildReplicaArchitecture(sourceDir,tiles,process.env.BTA_REPLICA_ARCHITECTURE_OUTPUT);
}
