import * as T from 'three'

export const facadeCell={
  display:0,entry:1,cafe:2,goods:3,
  arch:4,lintel:5,pediment:6,paired:7,
  service:8,warehouse:9,brick:10,alley:11,
  roof:12,office:13,workshop:14,house:15,
} as const

const columns=4,cellSize=256,gutter=8

export function blockFacadeMaterial(software:boolean){
  const canvas=document.createElement('canvas')
  const size=software?128:256
  canvas.width=canvas.height=columns*size
  const g=canvas.getContext('2d')!
  const mask=document.createElement('canvas')
  mask.width=mask.height=canvas.width
  const m=mask.getContext('2d')!

  for(let cell=0;cell<16;cell++){
    g.save();m.save()
    const offsetX=cell%columns*size,offsetY=Math.floor(cell/columns)*size
    for(const ctx of [g,m]){
      ctx.translate(offsetX,offsetY);ctx.scale(size/cellSize,size/cellSize)
      ctx.beginPath();ctx.rect(0,0,cellSize,cellSize);ctx.clip()
    }
    let seed=2171+17*cell
    const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
    const rect=(color:string,x:number,y:number,w:number,h:number,exposed=false)=>{
      g.fillStyle=color;g.fillRect(x,y,w,h)
      if(exposed){m.fillStyle='#404040';m.fillRect(x,y,w,h)}
    }
    const line=(color:string,x:number,y:number,w:number,h:number)=>rect(color,x,y,w,h,true)
    m.fillStyle='#ffffff';m.fillRect(0,0,cellSize,cellSize)
    rect('#cec1b1',0,0,cellSize,cellSize)
    for(let row=0;row<37;row++)for(let x=-15;x<cellSize;x+=15){
      const shade=Math.floor(226+rand()*22),u=x+(row%2)*7.5,y=row*7
      const firing=Math.floor(rand()*9)
      rect(`rgb(${shade},${shade-4-firing},${shade-8-firing})`,u,y,14.18,6.13)
      rect('rgba(253,243,220,.20)',u+.35,y+.25,13.3,.74)
      rect('rgba(90,64,52,.17)',u+.5,y+5.48,13.28,.55)
      if(!software&&rand()>.73)rect('rgba(106,76,57,.20)',u+1+rand()*8,y+1.5+rand()*3,1.6,.7)
    }
    // Slightly darker mortar below cornices and where the wall meets the sidewalk.
    const age=g.createLinearGradient(0,0,0,cellSize)
    age.addColorStop(0,'rgba(49,32,24,.13)');age.addColorStop(.15,'rgba(93,55,35,0)')
    age.addColorStop(.78,'rgba(93,55,35,0)');age.addColorStop(1,'rgba(65,50,29,.13)')
    g.fillStyle=age;g.fillRect(0,0,cellSize,cellSize)

    const pane=(x:number,y:number,w:number,h:number,warm=false)=>{
      const glass=g.createLinearGradient(x,y,x+w*.54,y+h)
      glass.addColorStop(0,warm?'#b0a38b':'#9caeb7');glass.addColorStop(.32,warm?'#777d76':'#788f98')
      glass.addColorStop(.48,warm?'#776c5b':'#546b73');glass.addColorStop(1,warm?'#3d4542':'#304750')
      g.fillStyle=glass;g.fillRect(x,y,w,h)
      m.fillStyle=warm?'#202020':'#404040';m.fillRect(x,y,w,h)
      g.save();g.beginPath();g.rect(x,y,w,h);g.clip()
      // A softly lit room and fragments of the street show through the same pane.
      g.fillStyle=warm?'rgba(221,179,112,.24)':'rgba(185,203,196,.11)'
      g.fillRect(x+w*.68,y+h*.42,w*.18,h*.46)
      g.fillStyle='rgba(40,52,48,.27)';g.fillRect(x+w*.10,y+h*.73,w*.78,h*.11)
      g.fillStyle='rgba(230,238,232,.18)';g.beginPath();g.moveTo(x,y+h*.05);g.lineTo(x+w*.83,y);g.lineTo(x+w*.24,y+h*.41);g.lineTo(x,y+h*.48);g.fill()
      g.fillStyle='rgba(224,235,229,.10)';g.beginPath();g.moveTo(x+w*.23,y+h*.43);g.lineTo(x+w*.98,y+h*.09);g.lineTo(x+w*.98,y+h*.18);g.lineTo(x+w*.46,y+h*.47);g.fill()
      g.restore()
      line('rgba(22,32,32,.45)',x,y,w,Math.min(2.6,h*.08))
      line('rgba(226,228,211,.22)',x+.7,y+h-Math.min(2,h*.08),w-1.4,1)
    }
    const sash=(x:number,y:number,w:number,h:number,kind:number,warm=false)=>{
      if(kind===0){
        for(const ctx of [g,m]){
          ctx.beginPath();ctx.moveTo(x-6,y+30);ctx.ellipse(x+w/2,y+30,w/2+6,34,0,Math.PI,0)
          ctx.lineTo(x+w+6,y+h+3);ctx.lineTo(x-6,y+h+3);ctx.closePath()
          ctx.fillStyle=ctx===g?'#d7c8af':'#404040';ctx.fill()
        }
      }else if(kind===1){
        line('#ede0c6',x-7,y-6,w+14,10);line('#b1a48c',x-4,y+4,w+8,4)
      }else{
        g.beginPath();g.moveTo(x-10,y+3);g.lineTo(x+w/2,y-23);g.lineTo(x+w+10,y+3);g.closePath()
        g.fillStyle='#e7dbc1';g.fill()
        m.beginPath();m.moveTo(x-10,y+3);m.lineTo(x+w/2,y-23);m.lineTo(x+w+10,y+3);m.closePath()
        m.fillStyle='#404040';m.fill()
      }
      line('#afa28b',x-5,y+16,w+11,h-16)
      line('#454740',x,y+25,w,h-24)
      pane(x+3,y+29,w-6,h-36,warm)
      line('#d3c9b1',x+w/2-1.2,y+27,2.4,h-26)
      line('#ccbea8',x+1,y+(.61*h),w-2,3.4)
      line('#e6d7bc',x-9,y+h,w+18,7)
      line('#776a58',x-6,y+h+7,w+16,3)
    }
    const cornice=(y:number)=>{
      line('#daceba',0,y,cellSize,5);line('#9f927e',0,y+5,cellSize,3)
      for(let x=0;x<cellSize;x+=20)line('#c8bda9',x,y+7,9,6)
    }

    if(cell<=facadeCell.goods){
      const x=22,y=53,w=212,h=174,coffee=cell===facadeCell.cafe,entry=cell===facadeCell.entry
      const wood=coffee?'#41655c':cell===facadeCell.goods?'#744d3b':'#455653'
      line('#c2b59d',x-9,y-12,w+18,h+20)
      line('#3d3d34',x-4,y-3,w+9,h+8)
      line(wood,x,y,w,h)
      const columns=entry?4:coffee?2:3,span=(w-12)/columns
      for(let i=0;i<columns;i++){
        const px=x+6+i*span,door=entry&&(i===1||i===2)
        line('#303b36',px-1,y+5,span-2,27)
        line('#303b36',px-1,y+36,span-2,door?124:106)
        pane(px,y+6,span-4,25,coffee||entry)
        pane(px,y+37,span-4,door?122:104,coffee||i===0)
        if(door){
          line('#9d8256',px+span*.68,y+123,5,15)
          line('#dcc08a',px+span*.69,y+123,2,14)
          line('#222c29',px,y+159,span-4,7)
        }
        else{
          line('#dad0b6',px+8,y+109,span*.37,3)
          line(i%2?'#a88d62':'#aaa883',px+10,y+99,span*.24,9)
          line(wood,px,y+141,span-4,27)
          line('rgba(231,213,177,.24)',px+2,y+144,span-8,2)
          line('rgba(32,37,31,.37)',px+4,y+148,span-12,16)
          line('rgba(230,217,180,.11)',px+5,y+149,span-14,13)
          for(let grain=0;grain<3;grain++)line('rgba(224,194,146,.12)',px+7+rand()*3,y+152+grain*3,span-20-rand()*4,.7)
        }
      }
      cornice(26);line('#b6aa94',0,228,cellSize,8);line('#a09685',0,236,cellSize,12)
    }else if(cell<=facadeCell.paired){
      if(cell===facadeCell.paired){
        sash(57,47,53,127,0);sash(144,47,53,127,0,true)
      }else sash(85,40,86,140,cell-facadeCell.arch,cell===facadeCell.lintel)
      line('#aea08a',0,212,cellSize,3)
      if(cell===facadeCell.pediment)cornice(15)
    }else if(cell===facadeCell.service||cell===facadeCell.alley){
      if(cell===facadeCell.service){
        line('#c6ba9f',77,51,104,189);line('#46534f',84,57,90,183)
        line('#5c6459',90,64,77,174);pane(99,76,58,54);line('#b3ad93',151,154,7,5)
        line('#868171',73,236,111,12)
      }else sash(86,60,84,122,1)
    }else if(cell===facadeCell.warehouse||cell===facadeCell.workshop){
      line('#aca992',31,47,194,199);line('#484f4b',38,54,180,191)
      line(cell===facadeCell.warehouse?'#888b82':'#717c7a',44,60,168,182)
      for(let y=62;y<240;y+=12){line('#5a6461',44,y,168,2.5);line('#afb0a0',44,y+3,168,1.5)}
      if(cell===facadeCell.workshop)for(let x=52;x<210;x+=37)pane(x,109,32,24)
    }else if(cell===facadeCell.office){
      line('#c5bca8',12,23,232,196);line('#586867',20,31,216,179)
      for(let x=24;x<230;x+=52)pane(x,34,49,172)
    }else if(cell===facadeCell.house){
      for(let y=0;y<256;y+=16){rect('#f4f0e8',0,y,256,13);rect('#c8c6ba',0,y+13,256,3)}
      sash(81,71,94,112,1)
    }else if(cell===facadeCell.roof){
      rect('#e8e6df',0,0,cellSize,cellSize)
      for(let x=0;x<cellSize;x+=28){
        const tone=Math.floor(216+rand()*17)
        rect(`rgb(${tone},${tone},${tone-6})`,x,0,28,cellSize)
        rect('#c8c8bf',x+.25,0,1.4,cellSize)
        rect('#ecece5',x+1.7,0,1.2,cellSize)
      }
      rect('rgba(114,114,103,.11)',47,35,53,37)
      rect('rgba(130,130,121,.12)',151,150,62,44)
      for(let i=0;i<280;i++){
        const x=rand()*256,y=rand()*256
        rect('rgba(90,95,93,.14)',x,y,rand()*5+1,1.2)
      }
      for(const [x,y,w,h] of [[25,39,21,31],[172,166,34,20],[124,196,19,21]]){
        line('#8e9188',x+2,y+3,w+6,h+5);line('#bac0b7',x,y,w,h);line('#777d77',x+3,y+3,w-6,4)
      }
    }
    g.restore();m.restore()
  }

  const pixels=g.getImageData(0,0,canvas.width,canvas.height),tint=m.getImageData(0,0,canvas.width,canvas.height).data
  for(let i=0;i<pixels.data.length;i+=4)pixels.data[i+3]=tint[i]
  g.putImageData(pixels,0,0)
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=software?1:4
  const material=new T.MeshLambertMaterial({map,emissive:0xffd4a1,emissiveIntensity:0})
  const pad=gutter/cellSize
  material.onBeforeCompile=shader=>{
    shader.vertexShader='attribute float plaqueCell;\n'+shader.vertexShader.replace('#include <uv_vertex>',`#include <uv_vertex>
      vMapUv=(vec2(mod(plaqueCell,4.),3.-floor(plaqueCell/4.))+${pad}+${1-pad*2}*uv)/4.;`)
    // The same alpha carries masonry tint and marks selected panes for night lighting.
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
      vec4 facadeTexel=texture2D(map,vMapUv);
      diffuseColor.rgb*=facadeTexel.rgb*mix(vec3(1.),vColor,clamp((facadeTexel.a-.251)/.749,0.,1.));`)
      .replace('#include <color_fragment>','')
      .replace('#include <emissivemap_fragment>','totalEmissiveRadiance *= clamp((.25-facadeTexel.a)*7.5,0.,1.);')
  }
  return material
}
