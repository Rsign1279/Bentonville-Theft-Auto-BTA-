import * as T from 'three'

export const facadeCell={
  display:0,entry:1,cafe:2,goods:3,
  arch:4,lintel:5,pediment:6,paired:7,
  service:8,warehouse:9,brick:10,alley:11,
  roof:12,office:13,workshop:14,house:15,
} as const

const columns=4,cellSize=256,gutter=8

/**
 * Round three, Package B: lit windows that read as rooms, not white cards. Shared
 * state for the hardware facade shaders; the night-lights module sets the share of
 * lit windows by hour (35-60 %). Software (Low) materials never use it.
 */
export const facadeWindows={lit:{value:.5},time:{value:0}}
export function setFacadeWindowLight(hour:number,time:number){
  // 35 % in the small hours, about 39 % by day and dawn, 60 % at the evening peak (20:00-22:30).
  const h=((hour%24)+24)%24
  const evening=Math.max(0,Math.min(1,(h-17.5)/2.5))*(1-Math.max(0,Math.min(1,(h-22.5)/2.5)))
  const small=h>=1&&h<5?1:0
  facadeWindows.lit.value=.35+.25*evening+.04*(1-small)*(1-evening)
  facadeWindows.time.value=time%3600
}
/**
 * GLSL: the light behind one window bay. `bay` is a world-space position on the
 * facade, `pane` a 0..1 coordinate inside the facade texture cell. Returns a
 * colour multiplier (0 = an unlit room). Kinds: warm lamp room, blinds, drawn
 * curtains, shop shelving, a cool screen glow; each with a soft falloff so no
 * pane is a flat white rectangle.
 */
export const windowGlowChunk=/* glsl */`
  uniform float facadeLit, facadeTime;
  float facadeHash(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
  vec3 facadeRoom(vec3 bay,vec2 pane){
    vec3 cell=floor(vec3(bay.x/2.6,bay.y/3.1,bay.z/2.6));
    float pick=facadeHash(cell+vec3(.37,1.9,4.1));
    if(pick>facadeLit)return vec3(0.);
    float kind=facadeHash(cell+vec3(7.3,2.1,.6));
    float across=fract((bay.x+bay.z)/2.6),up=fract(bay.y/3.1);
    // A ceiling lamp: brighter up the middle of the room, darker in the corners.
    float room=.55+.45*exp(-pow(abs(across-.5)*2.4,2.))*(.7+.3*up);
    vec3 warm=mix(vec3(1.,.70,.42),vec3(1.,.82,.58),facadeHash(cell+3.3));
    if(kind<.38)return warm*room;
    if(kind<.62){
      // Venetian blinds: bright slats with dark gaps.
      float slat=.62+.38*smoothstep(.2,.55,fract(pane.y*58.));
      return mix(warm,vec3(.96,.88,.74),.4)*room*slat*.85;
    }
    if(kind<.80){
      // Drawn curtains: deep warm cloth, folds, a lit gap in the middle.
      float folds=.78+.22*sin(across*44.+kind*30.);
      float gap=smoothstep(.06,.0,abs(across-.5));
      return vec3(.92,.48,.26)*(.42*folds+.55*gap);
    }
    if(kind<.92){
      // Shelving or a bookcase seen through the glass.
      float shelf=.55+.45*step(.18,fract(pane.y*14.));
      float books=.75+.25*step(.5,fract(pane.x*31.+floor(pane.y*14.)*.37));
      return warm*room*shelf*books*.8;
    }
    // A screen in a dark room: cool and slowly changing.
    float flicker=.78+.22*sin(facadeTime*1.7+kind*40.)*sin(facadeTime*.63+kind*11.);
    return vec3(.42,.58,.92)*flicker*(.5+.5*room);
  }
`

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
    // Baked contact shadow: a soft dark band that fades downward from a ledge.
    // Drawn on the colour canvas only, so the night-window mask stays as it was.
    const ledgeShadow=(x:number,y:number,w:number,h:number,strength:number)=>{
      const fade=g.createLinearGradient(0,y,0,y+h)
      fade.addColorStop(0,`rgba(26,20,16,${strength})`);fade.addColorStop(1,'rgba(26,20,16,0)')
      g.fillStyle=fade;g.fillRect(x,y,w,h)
    }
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
    age.addColorStop(.82,'rgba(93,55,35,0)');age.addColorStop(1,'rgba(45,34,22,.30)')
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
      ledgeShadow(x-7,y+h+10,w+14,9,.22)
      ledgeShadow(x,y+25,w,9,.30)
    }
    const cornice=(y:number)=>{
      line('#daceba',0,y,cellSize,5);line('#9f927e',0,y+5,cellSize,3)
      for(let x=0;x<cellSize;x+=20)line('#c8bda9',x,y+7,9,6)
      ledgeShadow(0,y+13,cellSize,10,.24)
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
      .replace('#include <emissivemap_fragment>',software?'totalEmissiveRadiance *= clamp((.25-facadeTexel.a)*7.5,0.,1.);':
        'totalEmissiveRadiance *= clamp((.25-facadeTexel.a)*7.5,0.,1.)*facadeRoom(vFacadeBay,fract(vMapUv*4.));')
    if(software)return
    shader.uniforms.facadeLit=facadeWindows.lit
    shader.uniforms.facadeTime=facadeWindows.time
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vFacadeBay;')
      .replace('#include <worldpos_vertex>',`#include <worldpos_vertex>
      #ifdef USE_INSTANCING
        vFacadeBay=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
      #else
        vFacadeBay=(modelMatrix*vec4(transformed,1.)).xyz;
      #endif`)
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vFacadeBay;\n'+windowGlowChunk)
  }
  material.customProgramCacheKey=()=>software?'bta-block-facade-sw':'bta-block-facade-rooms'
  return material
}

export const envelopeCell = {
  clapboard: 0, cedar: 1, brick: 2, foundation: 3,
  shingles: 4, standingSeam: 5, linenGlass: 6, openGlass: 7,
  darkDoor: 8, garage: 9, commercialGlass: 10, limestone: 11,
  towerGlass: 12, boardBatten: 13, stone: 14, screened: 15,
} as const

/** Original house and commercial finishes. Alpha is a mask for lit panes. */
export function refinedFacadeMaterial() {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = columns * size
  const ctx = canvas.getContext('2d')!
  const mask = document.createElement('canvas')
  mask.width = mask.height = canvas.width
  const light = mask.getContext('2d')!
  for (let cell = 0; cell < 16; cell++) {
    ctx.save()
    light.save()
    const ox = (cell % columns) * size, oy = Math.floor(cell / columns) * size
    for (const layer of [ctx, light]) {
      layer.translate(ox, oy)
      layer.beginPath()
      layer.rect(0, 0, size, size)
      layer.clip()
    }
    let seed = (cell + 1) * 21437
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
    const fill = (color: string, x = 0, y = 0, w = size, h = size) => {
      ctx.fillStyle = color
      ctx.fillRect(x, y, w, h)
    }
    const gradient = (from: string, to: string, x: number, y: number, vertical = true) => {
      const paint = ctx.createLinearGradient(0, 0, vertical ? 0 : x, vertical ? y : 0)
      paint.addColorStop(0, from)
      paint.addColorStop(1, to)
      ctx.fillStyle = paint
      ctx.fillRect(0, 0, x, y)
    }
    fill('#ffffff')
    light.fillStyle = '#ffffff'
    light.fillRect(0, 0, size, size)
    if ([envelopeCell.linenGlass, envelopeCell.openGlass, envelopeCell.commercialGlass, envelopeCell.towerGlass, envelopeCell.screened].some(value => value === cell)) {
      const sheer = cell === envelopeCell.linenGlass
      const shop = cell === envelopeCell.commercialGlass
      gradient('#a1b2b3', sheer ? '#606b69' : '#394e56', size, size)
      fill(sheer ? '#9c978e' : '#525955', 0, 146, size, 110)
      if (sheer) {
        for (let x = -18; x < size; x += 16) {
          fill('rgba(210,201,185,.25)', x, 18, 8, 238)
          fill('rgba(41,53,52,.13)', x + 8, 20, 4, 236)
        }
      } else {
        fill('rgba(47,57,54,.58)', 0, 180, size, 76)
        fill('rgba(23,36,40,.62)', 14, 159, 81, 28)
        fill('rgba(179,167,145,.50)', 129, 158, 101, 13)
        if (shop) for (let x = 15; x < size; x += 36) {
          const height = 35 + 48 * random()
          fill('rgba(188,173,138,.44)', x, 181 - height, 14 + 13 * random(), height)
        }
      }
      const reflectedSky = ctx.createLinearGradient(0, 0, 0, size)
      reflectedSky.addColorStop(0, 'rgba(211,222,227,.57)')
      reflectedSky.addColorStop(.42, 'rgba(159,183,186,.23)')
      reflectedSky.addColorStop(.55, 'rgba(105,130,121,.11)')
      reflectedSky.addColorStop(1, 'rgba(106,130,124,.06)')
      ctx.fillStyle = reflectedSky
      ctx.fillRect(0, 0, size, size)
      fill('rgba(24,38,42,.34)', 0, 0, size, 14)
      fill('rgba(224,227,216,.12)', 18, 237, 223, 6)
      if (cell === envelopeCell.screened) for (let x = 7; x < size; x += 4) fill('rgba(42,48,42,.32)', x, 0, 1.2, size)
      if (sheer || shop || cell === envelopeCell.towerGlass) {
        light.fillStyle = sheer ? '#3e3e3e' : shop ? '#5e5e5e' : '#777777'
        light.fillRect(0, 0, size, size)
      }
    } else if (cell === envelopeCell.clapboard || cell === envelopeCell.cedar || cell === envelopeCell.boardBatten) {
      const vertical = cell === envelopeCell.boardBatten
      if (vertical) {
        ctx.translate(size, 0)
        ctx.rotate(Math.PI / 2)
      }
      const step = vertical ? 16 : cell === envelopeCell.cedar ? 13 : 12
      for (let y = -4; y < size; y += step) {
        const tone = 232 + Math.floor(random() * 16)
        fill(`rgb(${tone},${tone - 2},${tone - 6})`, 0, y, size, step)
        fill('rgba(94,85,72,.28)', 0, y + step - 2.3, size, 2.3)
        fill('rgba(255,252,237,.46)', 0, y + 1.1, size, 1.3)
        if (cell === envelopeCell.cedar) for (let x = -9 + random() * 14; x < size; x += 16 + random() * 16) {
          fill('rgba(98,80,60,.17)', x, y + 1, 1.2, step - 3)
          fill('rgba(120,106,88,.09)', x + 4, y + 2, 8, step - 4)
        }
      }
      for (let i = 0; i < 480; i++) fill('rgba(153,135,107,.09)', random() * 256, random() * 256, 5 + random() * 18, .7)
    } else if (cell === envelopeCell.darkDoor || cell === envelopeCell.garage) {
      gradient('#f5efe5', '#b9ae9e', size, size)
      const garage = cell === envelopeCell.garage
      const rows = garage ? 6 : 3, bayCount = garage ? 4 : 2
      for (let row = 0; row < rows; row++) for (let col = 0; col < bayCount; col++) {
        const x = 14 + col * (228 / bayCount), y = 14 + row * (228 / rows), w = 228 / bayCount - 10, h = 228 / rows - 6
        fill('rgba(77,66,62,.27)', x, y, w, h)
        fill('#cfc8bd', x + 3, y + 3, w - 5, h - 6)
        fill('rgba(255,254,245,.46)', x + 3, y + h - 3, w - 5, 2)
      }
      if (garage) for (let col = 0; col < bayCount; col++) fill('#626f70', 19 + col * 57, 21, 37, 22)
      else {
        fill('#8e9a95', 17, 17, 48, 48)
        fill('#8e9a95', 131, 17, 48, 48)
        fill('#d5c18b', 196, 118, 17, 5)
      }
    } else if (cell === envelopeCell.shingles || cell === envelopeCell.standingSeam) {
      const shingled = cell === envelopeCell.shingles
      fill(shingled ? '#e3e0d9' : '#e4e3dd')
      if (shingled) for (let y = -3, row = 0; y < size; y += 12, row++) {
        for (let x = -27 + row % 2 * 13; x < size; x += 27) {
          const tone = 191 + Math.floor(random() * 49)
          fill(`rgb(${tone},${tone - 2},${tone - 6})`, x, y, 26, 11)
          fill('rgba(101,94,79,.27)', x, y + 9, 26, 2)
          fill('rgba(249,245,233,.32)', x + 2, y + 1, 23, .9)
        }
      }
      else for (let x = 0; x < size; x += 26) {
        const tone = 215 + Math.floor(random() * 22)
        fill(`rgb(${tone},${tone},${tone - 2})`, x, 0, 25, size)
        fill('rgba(101,105,103,.22)', x, 0, 2, size)
        fill('rgba(255,255,251,.48)', x + 2, 0, 1.5, size)
      }
      for (let i = 0; i < 1200; i++) fill('rgba(111,100,86,.13)', random() * size, random() * size, 1 + random() * 2, .8)
    } else {
      const brick = cell === envelopeCell.brick
      const coarse = cell === envelopeCell.stone
      const limestone = cell === envelopeCell.limestone
      const step = brick ? 8 : coarse ? 20 : limestone ? 36 : 17
      const span = brick ? 27 : limestone ? 107 : coarse ? 49 : 65
      fill(brick ? '#d0c5b6' : '#bcb9ad')
      for (let y = -1, row = 0; y < size; y += step, row++) for (let x = -span + row % 2 * span * .46; x < size; x += span) {
        const tone = 198 + Math.floor(random() * 40)
        fill(`rgb(${tone},${tone - 3},${tone - 8})`, x, y, span - 1.5, step - 1.3)
        fill('rgba(255,251,237,.23)', x + 1, y + .5, span - 3.7, 1)
        fill('rgba(97,86,78,.15)', x + 1, y + step - 2.6, span - 3, .9)
      }
      for (let i = 0; i < 960; i++) fill('rgba(102,91,81,.09)', random() * size, random() * size, 1 + random() * 2.5, .9)
    }
    ctx.restore()
    light.restore()
  }
  const color = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const lighting = light.getImageData(0, 0, canvas.width, canvas.height).data
  for (let i = 0; i < color.data.length; i += 4) color.data[i + 3] = lighting[i]
  ctx.putImageData(color, 0, 0)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const material = new T.MeshLambertMaterial({map, emissive: 0xffc58d, emissiveIntensity: 0})
  const pad = (gutter / size).toFixed(4)
  const extent = (1 - 2 * gutter / size).toFixed(4)
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute float plaqueCell;\n' + shader.vertexShader.replace('#include <uv_vertex>',
      `#include <uv_vertex>
      vMapUv = (vec2(mod(plaqueCell,4.),3.-floor(plaqueCell/4.)) + ${pad} + ${extent} * uv) / 4.;`)
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>',
      'vec4 architecturalFinish = texture2D(map,vMapUv); diffuseColor.rgb *= architecturalFinish.rgb;')
      .replace('#include <emissivemap_fragment>',
        'totalEmissiveRadiance *= clamp((1.0 - architecturalFinish.a) * .8, 0., 1.) * (.45 + .55 * architecturalFinish.rgb) * facadeRoom(vFacadeBay, fract(vMapUv * 4.));')
      .replace('#include <common>', '#include <common>\nvarying vec3 vFacadeBay;\n' + windowGlowChunk)
    shader.uniforms.facadeLit = facadeWindows.lit
    shader.uniforms.facadeTime = facadeWindows.time
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFacadeBay;')
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
      #ifdef USE_INSTANCING
        vFacadeBay = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz;
      #else
        vFacadeBay = (modelMatrix * vec4(transformed, 1.)).xyz;
      #endif`)
  }
  material.customProgramCacheKey = () => 'bta-refined-facade-rooms'
  return material
}
