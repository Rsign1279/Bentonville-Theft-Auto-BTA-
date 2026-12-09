import assert from 'node:assert/strict'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'

const {outputFiles:[bundle]}=await build({
  entryPoints:[fileURLToPath(new URL('../src/world/refinedResidential.ts',import.meta.url))],
  bundle:true,platform:'node',format:'esm',write:false,
})
const {drawRefinedResidence,drawRefinedCommercialBay}=await import(
  `data:text/javascript;base64,${Buffer.from(bundle.contents).toString('base64')}`)

function recorder(){
  const parts=[]
  return {
    parts,
    box(x,y,z,w,h,d,color,finish,yaw){parts.push({kind:'box',x,y,z,w,h,d,color,finish,yaw})},
    refinedFacade(x,y,z,w,h,yaw,cell,color){parts.push({kind:'wall',x,y,z,w,h,yaw,color,cell})},
    refinedRoof(x,y,z,w,h,d,yaw,cell,color){parts.push({kind:'roof',x,y,z,w,h,d,yaw,color,cell})},
    shape(kind,x,y,z,w,h,d,color,finish,yaw){parts.push({kind,x,y,z,w,h,d,color,finish,yaw})},
  }
}

test('the detailed Ultra shell keeps authored roof, wall and canopy collision dimensions',()=>{
  for(const [w,d,yaw] of [[10,14,0],[14,10,Math.PI/2],[12,9,Math.PI]]){
    const house={x:588,z:279,h:4.35,w,d}
    const width=Math.abs(Math.cos(yaw))>.5?w:d
    const depth=width===w?d:w
    const f=recorder()
    drawRefinedResidence(f,house,0xa9a99e,0x535e5c,yaw,width,depth,()=>false)
    const roof=f.parts.find(part=>part.kind==='roof')
    assert.deepEqual([roof.x,roof.y,roof.z,roof.w,roof.h,roof.d,roof.yaw],
      [house.x,house.h+.99,house.z,Math.min(w,d)+1.1,2.7,Math.max(w,d)+1, w>d?Math.PI/2:0])
    assert.ok(f.parts.some(part=>part.kind==='box'&&part.x===house.x&&part.z===house.z&&part.w===w&&part.h===house.h&&part.d===d))
    const porch=f.parts.find(part=>part.kind==='box'&&part.w===2.44&&part.h===.15&&part.d===1.03)
    assert.deepEqual([porch.x,porch.y,porch.z],
      [house.x+(depth/2+.58)*Math.sin(yaw),2.70,house.z+(depth/2+.58)*Math.cos(yaw)])
    for(const part of f.parts)assert.ok(part.w>0&&part.h>0&&Number.isFinite(part.x+part.y+part.z))
  }
})

test('lot seeds vary finishes and the optional planting stays outside a rejected yard',()=>{
  const finishPairs=new Set()
  for(let i=0;i<25;i++){
    const f=recorder()
    drawRefinedResidence(f,{x:500+17*i,z:280-11*i,h:4.35,w:12,d:9},0xa9a99e,0x535e5c,0,12,9,()=>false)
    const wall=f.parts.find(part=>part.kind==='wall')
    const roof=f.parts.find(part=>part.kind==='roof')
    finishPairs.add(`${wall.cell}:${roof.cell}`)
    assert.ok(f.parts.every(part=>part.kind!=='ball'))
  }
  assert.equal(finishPairs.size,5)
})

test('upper shop detail uses shallow surrounds, an actual inset pane and upper-floor only geometry',()=>{
  const f=recorder()
  drawRefinedCommercialBay(f,10,7.7,13,4.5,3.12,0,0xc8c2af,7,true)
  const glass=f.parts.find(part=>part.kind==='wall')
  assert.ok(glass.z>13&&glass.z<13.2)
  assert.ok(glass.h<3.12*.75&&glass.w<4.5*.65)
  for(const part of f.parts)assert.ok(part.y-part.h*.5>5.8)
})
