#!/usr/bin/env node
// Round seven, step 5: offline KTX2 encode of the Medium+ file textures (character
// atlases, the character normal map, the two foliage atlases). Build tool only.
//
// Encoder: basisu (Basis Universal, Apache-2.0) built from source at the pinned tag by
// tools/textures/build-basisu.sh; pass its path with --basisu or BASISU, otherwise the
// script looks in ~/.cache/basisu. Every candidate is decoded again with three's own
// basis_transcoder (the copy the game serves from public/basis/) and judged against the
// shipped WebP/PNG. A texture ships only if one candidate meets every rule:
//   GPU bytes (BC7/ASTC 4x4 level 0) <= 1/4 of RGBA8, file <= 1.25x the current file,
//   PSNR >= 38 dB for UASTC, >= 36 dB for ETC1S, a full mip chain.
// UASTC is tried first (higher quality), then ETC1S. A texture with no passing candidate
// keeps its WebP/PNG and any stale .ktx2 is deleted.
//
//   node tools/textures/encode-ktx2.mjs [--only id,id] [--basisu path] [--dry]
//
// Writes public/**/*.ktx2, the optional ktx2 entries in public/characters/manifest.json,
// and tools/textures/ktx2-report.json (sizes, PSNR, rules, commands).
import {execFileSync} from 'node:child_process';
import {existsSync,mkdtempSync,readFileSync,rmSync,statSync,writeFileSync} from 'node:fs';
import {homedir,tmpdir} from 'node:os';
import {join} from 'node:path';
import sharp from 'sharp';
import {decodeKtx2,ktx2Header,psnr,TranscoderFormat} from './basis-node.mjs';

const root=new URL('../..',import.meta.url).pathname;
export const BASISU_TAG='v1_60';
export const BASISU_COMMIT='323239a6a5ffa57d6570cfc403be99156e33a8b0';
export const RULES=Object.freeze({gpuRatio:.25,fileRatio:1.25,psnr:{uastc:38,etc1s:36}});

/**
 * flipY: the runtime texture this replaces is uploaded with flipY true (a CanvasTexture
 * whose image is swapped in place), and compressed textures are never flipped, so the
 * file is stored bottom row first. Character atlases are glTF-style (flipY false).
 */
export const TARGETS=Object.freeze([
  {id:'atlas1k',source:'public/characters/atlas-1k.webp',output:'public/characters/atlas-1k.ktx2',colour:'srgb',flipY:false,manifest:'atlas1k'},
  {id:'atlas2k',source:'public/characters/atlas-2k.webp',output:'public/characters/atlas-2k.ktx2',colour:'srgb',flipY:false,manifest:'atlas2k'},
  {id:'normal1k',source:'public/characters/normal-1k.webp',output:'public/characters/normal-1k.ktx2',colour:'linear',normal:true,flipY:false,manifest:'normal1k'},
  {id:'canopy',source:'public/textures/foliage/canopy-atlas.png',output:'public/textures/foliage/canopy-atlas.ktx2',colour:'srgb',flipY:true},
  {id:'roadside',source:'public/textures/foliage/roadside-atlas.png',output:'public/textures/foliage/roadside-atlas.ktx2',colour:'srgb',flipY:true},
]);

/** Candidate encodes, best quality first. Common flags: full mip chain, clamped box filter (atlases), KTX2. */
const CANDIDATES=[
  {mode:'uastc',label:'UASTC level 2, RDO lambda 1, zstd 19',args:['-uastc','-uastc_level','2','-uastc_rdo_l','1','-uastc_rdo_m','-ktx2_zstandard_level','19']},
  {mode:'uastc',label:'UASTC level 2, RDO lambda 3, zstd 19',args:['-uastc','-uastc_level','2','-uastc_rdo_l','3','-uastc_rdo_m','-ktx2_zstandard_level','19']},
  {mode:'etc1s',label:'ETC1S q 255, comp level 5',args:['-q','255','-comp_level','5']},
];
const COMMON=['-ktx2','-mipmap','-mip_clamp','-mip_filter','box'];

function basisuPath(arg){
  const candidates=[arg,process.env.BASISU,join(homedir(),'.cache/basisu/src/bin/basisu')].filter(Boolean);
  const found=candidates.find(p=>existsSync(p));
  if(!found)throw new Error(`basisu not found (tried ${candidates.join(', ')}); build it with tools/textures/build-basisu.sh`);
  return found;
}

/** Decoded RGBA8 of the shipped file, flipped like the runtime upload when flipY. */
export async function reference(target){
  let image=sharp(join(root,target.source)).ensureAlpha();
  if(target.flipY)image=image.flip();
  const {data,info}=await image.raw().toBuffer({resolveWithObject:true});
  const meta=await sharp(join(root,target.source)).metadata();
  return {data,width:info.width,height:info.height,hasAlpha:!!meta.hasAlpha};
}

/** Every rule for one encoded file; returns the measurements and the verdict. */
export async function judge(target,bytes,mode,ref){
  const header=ktx2Header(bytes);
  const decoded=await decodeKtx2(bytes);
  const channels=ref.hasAlpha?[0,1,2,3]:[0,1,2];
  const quality=psnr(ref.data,decoded.data,channels);
  const rgba=ref.width*ref.height*4;
  const bc7=(await decodeKtx2(bytes,{format:TranscoderFormat.BC7_M5})).data.byteLength;
  const astc=(await decodeKtx2(bytes,{format:TranscoderFormat.ASTC_4x4})).data.byteLength;
  const sourceBytes=statSync(join(root,target.source)).size;
  const fullChain=Math.floor(Math.log2(Math.max(ref.width,ref.height)))+1;
  const checks={
    container:header.valid&&header.vkFormat===0&&header.supercompression===(mode==='uastc'?2:1),
    size:header.width===ref.width&&header.height===ref.height,
    mips:header.levels===fullChain,
    colour:header.srgb===(target.colour==='srgb'),
    gpu:Math.max(bc7,astc)/rgba<=RULES.gpuRatio,
    file:bytes.byteLength/sourceBytes<=RULES.fileRatio,
    psnr:quality>=RULES.psnr[mode],
  };
  return {mode,bytes:bytes.byteLength,sourceBytes,fileRatio:bytes.byteLength/sourceBytes,psnr:quality,channels:channels.length,
    levels:header.levels,srgb:header.srgb,gpuBytesLevel0:{rgba8:rgba,bc7,astc4x4:astc},
    gpuBytesWithMips:{rgba8:Math.round(rgba*4/3),compressed:Math.round(Math.max(bc7,astc)*4/3)},checks,pass:Object.values(checks).every(Boolean)};
}

async function encodeTarget(target,basisu,work,log){
  const ref=await reference(target);
  // basisu reads PNG, not WebP: hand it the decoded pixels losslessly.
  const input=join(work,`${target.id}.png`);
  await sharp(join(root,target.source)).png({compressionLevel:1}).toFile(input);
  const tried=[];
  let skipUastc=false;
  for(const candidate of CANDIDATES){
    if(candidate.mode==='uastc'&&skipUastc){tried.push({label:candidate.label,skipped:'an earlier UASTC encode was over twice the size rule'});continue}
    const output=join(work,`${target.id}-${tried.length}.ktx2`);
    const args=[...candidate.args,...COMMON,...(target.colour==='linear'?['-linear']:[]),...(target.normal?['-normal_map']:[]),
      ...(target.flipY?['-y_flip']:[]),'-file',input,'-output_file',output];
    const started=performance.now();
    execFileSync(basisu,args,{stdio:'ignore'});
    const result=await judge(target,readFileSync(output),candidate.mode,ref);
    const entry={label:candidate.label,command:`basisu ${args.join(' ').replace(input,`<${target.source} as PNG>`).replace(output,target.output)}`,
      encodeMs:Math.round(performance.now()-started),...result};
    tried.push(entry);
    const failed=Object.entries(entry.checks).filter(([,ok])=>!ok).map(([k])=>k);
    log(`${target.id}: ${candidate.label}: ${entry.bytes} B (${entry.fileRatio.toFixed(2)}x), ${entry.psnr.toFixed(2)} dB, ${entry.pass?'PASS':'fail '+failed.join(',')}`);
    if(entry.pass)return {target,chosen:entry,file:output,tried};
    // RDO cannot shrink a UASTC file by half without falling under the PSNR floor.
    if(candidate.mode==='uastc'&&entry.fileRatio>RULES.fileRatio*2)skipUastc=true;
  }
  return {target,chosen:null,tried};
}

async function main(){
  const argv=process.argv.slice(2);
  const opt=name=>{const i=argv.indexOf(name);return i>=0?argv[i+1]:undefined};
  const only=opt('--only')?.split(',');
  const dry=argv.includes('--dry');
  const basisu=basisuPath(opt('--basisu'));
  const version=execFileSync(basisu,['-version'],{encoding:'utf8'}).split('\n').find(l=>/v\d/.test(l))?.trim();
  const work=mkdtempSync(join(tmpdir(),'bta-ktx2-'));
  const reportPath=join(root,'tools/textures/ktx2-report.json');
  const previous=existsSync(reportPath)?JSON.parse(readFileSync(reportPath,'utf8')):{textures:{}};
  const textures={...previous.textures};
  try{
    for(const target of TARGETS){
      if(only&&!only.includes(target.id))continue;
      const result=await encodeTarget(target,basisu,work,console.log);
      const out=join(root,target.output);
      if(!dry){
        if(result.chosen)writeFileSync(out,readFileSync(result.file));
        else if(existsSync(out))rmSync(out);
      }
      textures[target.id]={source:target.source,output:target.output,colour:target.colour,flipY:target.flipY,
        shipped:!!result.chosen,chosen:result.chosen?.label??null,
        reason:result.chosen?null:'no candidate met every rule; the current file stays',tried:result.tried};
    }
  }finally{rmSync(work,{recursive:true,force:true})}
  if(dry)return;
  // Manifest: optional ktx2 entries next to the WebP files they replace.
  const manifestPath=join(root,'public/characters/manifest.json');
  const raw=readFileSync(manifestPath,'utf8');
  const manifest=JSON.parse(raw);
  for(const target of TARGETS.filter(t=>t.manifest)){
    const entry=manifest.files[target.manifest],t=textures[target.id];
    if(!entry||!t)continue;
    const chosen=t.tried?.find(x=>x.label===t.chosen);
    if(t.shipped&&chosen)entry.ktx2={file:target.output.split('/').pop(),bytes:chosen.bytes,mode:chosen.mode,psnr:Math.round(chosen.psnr*100)/100};
    else delete entry.ktx2;
  }
  const indent=raw.match(/\n( +)"/)?.[1]??' ';
  writeFileSync(manifestPath,JSON.stringify(manifest,null,indent)+(raw.endsWith('\n')?'\n':''));
  writeFileSync(reportPath,JSON.stringify({generated:'node tools/textures/encode-ktx2.mjs',encoder:{tool:'basisu',version,tag:BASISU_TAG,commit:BASISU_COMMIT,licence:'Apache-2.0'},
    transcoder:'three/examples/jsm/libs/basis (served from public/basis/)',rules:RULES,textures},null,1)+'\n');
}

if(import.meta.url===`file://${process.argv[1]}`)await main();
