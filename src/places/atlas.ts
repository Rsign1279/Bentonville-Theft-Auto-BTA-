// Round three, Package C: the run-time canvas atlas for every place sign,
// menu board, wayfinding blade, banner and mural. All art is drawn here in code
// (original names and original abstract art only, plan section 2.3). The layout
// is defined at 2048 px and scaled for the 1024 px Medium atlas.
import * as T from 'three';

export type AtlasCell=Readonly<{u0:number;v0:number;u1:number;v1:number;w:number;h:number}>;
type Draw=(g:CanvasRenderingContext2D,w:number,h:number)=>void;
type Spec=Readonly<{id:string;w:number;h:number;draw:Draw}>;

const SANS='"Helvetica Neue", Arial, "Liberation Sans", sans-serif';
const SERIF='Georgia, "Times New Roman", "Liberation Serif", serif';

/** Fits one line of text inside maxW at up to `size` px. */
function fit(g:CanvasRenderingContext2D,text:string,size:number,maxW:number,weight='700',family=SANS,spacing=0){
  let s=size;
  for(;s>8;s-=2){
    g.font=`${weight} ${s}px ${family}`;
    if(g.measureText(text).width+spacing*text.length<=maxW)break;
  }
  return s;
}
function spaced(g:CanvasRenderingContext2D,text:string,x:number,y:number,spacing:number,align:'center'|'left'='center'){
  if(!spacing){g.textAlign=align;g.fillText(text,x,y);return}
  const width=g.measureText(text).width+spacing*(text.length-1);
  let cx=align==='center'?x-width/2:x;
  g.textAlign='left';
  for(const ch of text){g.fillText(ch,cx,y);cx+=g.measureText(ch).width+spacing}
}
function rounded(g:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,r:number){
  g.beginPath();g.moveTo(x+r,y);g.arcTo(x+w,y,x+w,y+h,r);g.arcTo(x+w,y+h,x,y+h,r);g.arcTo(x,y+h,x,y,r);g.arcTo(x,y,x+w,y,r);g.closePath();
}
/** Light weathering so painted faces do not read as flat vector fills. */
function grain(g:CanvasRenderingContext2D,w:number,h:number,amount=.06,seed=7){
  let s=seed>>>0;const r=()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296};
  for(let i=0;i<w*h/90;i++){
    g.fillStyle=r()<.5?`rgba(0,0,0,${amount*r()})`:`rgba(255,255,255,${amount*.7*r()})`;
    g.fillRect(r()*w,r()*h,1+r()*3,1+r()*2);
  }
}

type SignStyle={bg:string;fg:string;font?:string;weight?:string;border?:string;spacing?:number;sub?:string;subFg?:string;radius?:number;rule?:string};
function sign(id:string,w:number,h:number,text:string,st:SignStyle):Spec{
  return {id,w,h,draw:(g,W,H)=>{
    g.fillStyle=st.bg;rounded(g,0,0,W,H,(st.radius??.06)*H);g.fill();
    if(st.border){g.strokeStyle=st.border;g.lineWidth=H*.05;rounded(g,H*.07,H*.07,W-H*.14,H-H*.14,(st.radius??.06)*H*.7);g.stroke()}
    grain(g,W,H,.05,id.length*31);
    g.fillStyle=st.fg;g.textBaseline='middle';
    const main=st.sub?H*.42:H*.56,sp=(st.spacing??0)*main;
    const s=fit(g,text,main,W*.86,st.weight??'700',st.font??SANS,sp);
    g.font=`${st.weight??'700'} ${s}px ${st.font??SANS}`;
    spaced(g,text,W/2,st.sub?H*.40:H*.53,(st.spacing??0)*s);
    if(st.rule){g.fillStyle=st.rule;g.fillRect(W*.2,H*.64,W*.6,H*.025)}
    if(st.sub){
      g.fillStyle=st.subFg??st.fg;
      const s2=fit(g,st.sub,H*.17,W*.82,'600',st.font??SANS);
      g.font=`600 ${s2}px ${st.font??SANS}`;spaced(g,st.sub,W/2,H*.78,s2*.08);
    }
  }};
}

/** Menu board: a chalk-black board with a header and price lines (food only). */
function menu(id:string,title:string,items:readonly (readonly [string,string])[],accent:string):Spec{
  return {id,w:256,h:320,draw:(g,W,H)=>{
    g.fillStyle='#1d2220';g.fillRect(0,0,W,H);
    g.strokeStyle='#8a6a43';g.lineWidth=W*.05;g.strokeRect(W*.025,W*.025,W*.95,H-W*.05);
    grain(g,W,H,.10,id.length*17);
    g.fillStyle=accent;g.textBaseline='middle';
    const s=fit(g,title,H*.11,W*.84,'800',SANS);g.font=`800 ${s}px ${SANS}`;spaced(g,title,W/2,H*.12,0);
    g.fillStyle='#ece6d6';
    items.forEach(([name,price],i)=>{
      const y=H*(.29+i*.135);
      g.font=`600 ${H*.062}px ${SANS}`;g.textAlign='left';g.fillText(name,W*.10,y);
      g.textAlign='right';g.fillText(price,W*.90,y);
      g.fillStyle='rgba(236,230,214,.25)';g.fillRect(W*.1,y+H*.04,W*.8,1.5);g.fillStyle='#ece6d6';
    });
  }};
}

/** Brown trail wayfinding blade: arrows and distances (Greenway, Coler). */
function blade(id:string,head:string,lines:readonly (readonly [string,string,string])[]):Spec{
  return {id,w:224,h:416,draw:(g,W,H)=>{
    g.fillStyle='#5b3f2a';rounded(g,0,0,W,H,W*.08);g.fill();
    g.strokeStyle='#e9dcc0';g.lineWidth=W*.022;rounded(g,W*.05,W*.05,W*.9,H-W*.1,W*.05);g.stroke();
    grain(g,W,H,.07,id.length*13);
    g.fillStyle='#e9dcc0';g.textBaseline='middle';
    const s=fit(g,head,H*.075,W*.8,'800',SANS);g.font=`800 ${s}px ${SANS}`;spaced(g,head,W/2,H*.1,s*.08);
    g.fillRect(W*.14,H*.17,W*.72,H*.008);
    lines.forEach(([arrow,place,dist],i)=>{
      const y=H*(.29+i*.19);
      g.font=`800 ${H*.085}px ${SANS}`;g.textAlign='left';g.fillText(arrow,W*.1,y);
      const s2=fit(g,place,H*.052,W*.56,'700',SANS);g.font=`700 ${s2}px ${SANS}`;g.fillText(place,W*.32,y-H*.025);
      g.font=`600 ${H*.042}px ${SANS}`;g.fillText(dist,W*.32,y+H*.04);
    });
  }};
}

/** Original abstract mural: Ozark ridges, a creek and a low sun, in flat bands. */
const muralHills:Spec={id:'mural-hills',w:1024,h:384,draw:(g,W,H)=>{
  const sky=g.createLinearGradient(0,0,0,H);sky.addColorStop(0,'#f2b25c');sky.addColorStop(.55,'#f6d8a0');sky.addColorStop(1,'#e9c48a');
  g.fillStyle=sky;g.fillRect(0,0,W,H);
  g.fillStyle='#fff1c9';g.beginPath();g.arc(W*.68,H*.42,H*.17,0,Math.PI*2);g.fill();
  const ridge=(base:number,amp:number,freq:number,phase:number,color:string)=>{
    g.fillStyle=color;g.beginPath();g.moveTo(0,H);
    for(let x=0;x<=W;x+=8)g.lineTo(x,H*base-Math.sin(x/W*freq+phase)*H*amp-Math.sin(x/W*freq*2.7+phase*1.3)*H*amp*.35);
    g.lineTo(W,H);g.closePath();g.fill();
  };
  ridge(.52,.08,5,1,'#c7795a');ridge(.62,.07,7,2.1,'#8e5a54');ridge(.72,.06,4,.4,'#4f6a5a');ridge(.84,.05,9,3,'#2f4a45');
  g.strokeStyle='#8fd0d6';g.lineWidth=H*.05;g.lineCap='round';g.beginPath();
  for(let x=0;x<=W;x+=10){const y=H*.93-Math.sin(x/W*6)*H*.03;x===0?g.moveTo(x,y):g.lineTo(x,y)}g.stroke();
  // a dogwood branch across the top left
  g.strokeStyle='#3a2b26';g.lineWidth=H*.02;g.beginPath();g.moveTo(0,H*.18);g.quadraticCurveTo(W*.18,H*.1,W*.36,H*.22);g.stroke();
  for(const [x,y] of [[.08,.15],[.17,.12],[.25,.15],[.33,.2]] as const){
    for(let k=0;k<4;k++){
      const a=k*Math.PI/2+.4;g.fillStyle='#fdf6ea';g.beginPath();
      g.ellipse(W*x+Math.cos(a)*H*.035,H*y+Math.sin(a)*H*.035,H*.032,H*.02,a,0,Math.PI*2);g.fill();
    }
    g.fillStyle='#9a7a3a';g.beginPath();g.arc(W*x,H*y,H*.012,0,Math.PI*2);g.fill();
  }
  grain(g,W,H,.08,5);
}};

/** Second mural: a bold geometric bicycle wheel and leaf pattern. */
const muralWheels:Spec={id:'mural-wheels',w:1024,h:384,draw:(g,W,H)=>{
  g.fillStyle='#1f5f63';g.fillRect(0,0,W,H);
  const cols=['#f2c14e','#f78154','#4d9078','#b4436c','#5fad56','#f6efe0'];
  for(let i=0;i<14;i++){g.fillStyle=cols[i%cols.length];g.globalAlpha=.9;g.fillRect(i*W/14,0,W/28,H);}
  g.globalAlpha=1;
  const wheel=(cx:number,cy:number,r:number,c:string)=>{
    g.strokeStyle=c;g.lineWidth=r*.12;g.beginPath();g.arc(cx,cy,r,0,Math.PI*2);g.stroke();
    g.lineWidth=r*.03;for(let k=0;k<16;k++){const a=k*Math.PI/8;g.beginPath();g.moveTo(cx,cy);g.lineTo(cx+Math.cos(a)*r,cy+Math.sin(a)*r);g.stroke()}
    g.fillStyle=c;g.beginPath();g.arc(cx,cy,r*.1,0,Math.PI*2);g.fill();
  };
  g.fillStyle='#173f44';g.fillRect(0,H*.2,W,H*.6);
  wheel(W*.22,H*.5,H*.26,'#f6efe0');wheel(W*.5,H*.5,H*.26,'#f2c14e');wheel(W*.78,H*.5,H*.26,'#f78154');
  for(let i=0;i<9;i++){
    const x=W*(.06+i*.11),y=i%2?H*.12:H*.88;g.fillStyle=cols[(i+2)%cols.length];
    g.beginPath();g.ellipse(x,y,H*.06,H*.03,i,0,Math.PI*2);g.fill();
  }
  grain(g,W,H,.08,11);
}};

/** Coler trail map board: an original stylised loop map with a legend. */
const colerMap:Spec={id:'coler-map',w:512,h:384,draw:(g,W,H)=>{
  g.fillStyle='#efe6cf';g.fillRect(0,0,W,H);
  g.fillStyle='#2f4a3a';g.fillRect(0,0,W,H*.16);
  g.fillStyle='#f3ead2';g.textBaseline='middle';g.font=`800 ${H*.09}px ${SANS}`;spaced(g,'COLER PRESERVE  TRAIL MAP',W/2,H*.08,2);
  g.fillStyle='#b9cfa0';g.beginPath();g.ellipse(W*.42,H*.58,W*.34,H*.34,.2,0,Math.PI*2);g.fill();
  g.strokeStyle='#5d9bb2';g.lineWidth=H*.025;g.beginPath();g.moveTo(W*.05,H*.95);g.bezierCurveTo(W*.3,H*.7,W*.5,H*.9,W*.85,H*.35);g.stroke();
  const loop=[[.75,.32],[.62,.36],[.48,.4],[.36,.52],[.22,.46],[.14,.6],[.2,.78],[.34,.86],[.48,.78],[.4,.68],[.54,.64],[.66,.66],[.75,.32]];
  g.strokeStyle='#8a5a32';g.lineWidth=H*.02;g.setLineDash([H*.03,H*.015]);g.beginPath();
  loop.forEach(([x,y],i)=>i?g.lineTo(W*x,H*y):g.moveTo(W*x,H*y));g.stroke();g.setLineDash([]);
  g.fillStyle='#c8442f';g.beginPath();g.arc(W*.62,H*.36,H*.025,0,Math.PI*2);g.fill();
  g.fillStyle='#1f2a24';g.font=`700 ${H*.045}px ${SANS}`;g.textAlign='left';g.fillText('YOU ARE HERE',W*.64,H*.31);
  g.fillStyle='#2f4a3a';g.fillRect(W*.78,H*.5,W*.2,H*.42);
  g.fillStyle='#f3ead2';g.font=`700 ${H*.04}px ${SANS}`;
  [['●','EASY'],['■','MORE'],['◆','HARD'],['▲','JUMPS']].forEach(([s,t],i)=>{g.fillText(`${s} ${t}`,W*.8,H*(.57+i*.09))});
  grain(g,W,H,.05,3);
}};

/** Fuel price board (numbers only, no brand). */
const fuelPrices:Spec={id:'fuel-prices',w:256,h:320,draw:(g,W,H)=>{
  g.fillStyle='#f4f1e8';g.fillRect(0,0,W,H);
  g.fillStyle='#1e4a3c';g.fillRect(0,0,W,H*.26);
  g.fillStyle='#f4f1e8';g.textBaseline='middle';
  let s=fit(g,'OZARK FUEL',H*.13,W*.86,'800',SANS);g.font=`800 ${s}px ${SANS}`;spaced(g,'OZARK FUEL',W/2,H*.13,2);
  [['REGULAR','2 89'],['PLUS','3 09'],['DIESEL','3 29']].forEach(([k,v],i)=>{
    const y=H*(.4+i*.21);
    g.fillStyle='#1d1f1e';g.fillRect(W*.06,y-H*.08,W*.88,H*.16);
    g.fillStyle='#f0b33a';s=H*.12;g.font=`800 ${s}px ${SANS}`;g.textAlign='right';g.fillText(v.replace(' ','.'),W*.9,y);
    g.fillStyle='#e8e2d2';g.font=`700 ${H*.05}px ${SANS}`;g.textAlign='left';g.fillText(k,W*.1,y);
  });
}};

/** Main Street banner: an original dogwood-and-ridge pattern on a deep green. */
function banner(id:string,tone:string):Spec{
  return {id,w:128,h:320,draw:(g,W,H)=>{
    g.fillStyle=tone;g.fillRect(0,0,W,H);
    g.fillStyle='#e8d9b3';g.fillRect(0,0,W,H*.05);g.fillRect(0,H*.95,W,H*.05);
    for(let k=0;k<5;k++){
      const a=k*Math.PI*2/5-Math.PI/2;g.fillStyle='#fbf4e4';g.beginPath();
      g.ellipse(W/2+Math.cos(a)*W*.17,H*.32+Math.sin(a)*W*.17,W*.15,W*.09,a,0,Math.PI*2);g.fill();
    }
    g.fillStyle='#c79b3b';g.beginPath();g.arc(W/2,H*.32,W*.07,0,Math.PI*2);g.fill();
    g.fillStyle='#e8d9b3';g.beginPath();g.moveTo(0,H*.82);g.lineTo(W*.3,H*.66);g.lineTo(W*.55,H*.76);g.lineTo(W*.8,H*.62);g.lineTo(W,H*.72);g.lineTo(W,H*.84);g.lineTo(0,H*.84);g.fill();
    g.fillStyle='#fbf4e4';g.textBaseline='middle';g.font=`800 ${W*.15}px ${SANS}`;spaced(g,'DOWNTOWN',W/2,H*.56,1);
    grain(g,W,H,.06,id.length);
  }};
}

/** Truck livery panels: food art per truck, original names. */
function truckSide(id:string,name:string,base:string,accent:string,motif:'taco'|'dog'|'crepe'):Spec{
  return {id,w:768,h:256,draw:(g,W,H)=>{
    g.fillStyle=base;g.fillRect(0,0,W,H);
    g.fillStyle=accent;g.beginPath();g.moveTo(0,H*.72);g.bezierCurveTo(W*.3,H*.55,W*.6,H*.95,W,H*.7);g.lineTo(W,H);g.lineTo(0,H);g.fill();
    g.fillStyle='#fff8e8';g.textBaseline='middle';
    const s=fit(g,name,H*.26,W*.6,'900',SANS,0);g.font=`900 ${s}px ${SANS}`;g.textAlign='left';
    g.strokeStyle='rgba(0,0,0,.35)';g.lineWidth=s*.08;g.strokeText(name,W*.05,H*.32);g.fillText(name,W*.05,H*.32);
    g.font=`600 ${H*.09}px ${SANS}`;g.fillText(motif==='taco'?'street tacos · elote · horchata':motif==='dog'?'grilled dogs · slaw · lemonade':'sweet & savory crepes · iced tea',W*.05,H*.55);
    const cx=W*.82,cy=H*.4,r=H*.25;
    if(motif==='taco'){g.fillStyle='#f2c14e';g.beginPath();g.arc(cx,cy+r*.3,r,Math.PI,0);g.fill();g.fillStyle='#5fad56';for(let k=0;k<6;k++){g.beginPath();g.arc(cx-r*.7+k*r*.28,cy+r*.1,r*.16,0,Math.PI*2);g.fill()}g.fillStyle='#c8442f';for(let k=0;k<4;k++){g.beginPath();g.arc(cx-r*.5+k*r*.33,cy+r*.18,r*.1,0,Math.PI*2);g.fill()}}
    else if(motif==='dog'){g.fillStyle='#e6b36b';rounded(g,cx-r,cy-r*.2,r*2,r*.7,r*.35);g.fill();g.fillStyle='#a8452f';rounded(g,cx-r*1.15,cy-r*.05,r*2.3,r*.36,r*.18);g.fill();g.strokeStyle='#f2c14e';g.lineWidth=r*.08;g.beginPath();for(let k=0;k<7;k++){const x=cx-r*.9+k*r*.3;g.lineTo(x,cy+(k%2?.05:.18)*r)}g.stroke()}
    else{g.fillStyle='#f3d9a4';g.beginPath();g.moveTo(cx-r,cy+r*.5);g.lineTo(cx+r,cy+r*.5);g.lineTo(cx,cy-r*.7);g.closePath();g.fill();g.fillStyle='#b4436c';for(let k=0;k<3;k++){g.beginPath();g.arc(cx-r*.3+k*r*.3,cy-r*.05+k%2*r*.12,r*.13,0,Math.PI*2);g.fill()}}
    grain(g,W,H,.05,id.length*7);
  }};
}

/** Museum entry stone: carved-looking lettering on limestone. */
const museumStone:Spec={id:'museum-stone',w:1024,h:256,draw:(g,W,H)=>{
  g.fillStyle='#cfc6b2';g.fillRect(0,0,W,H);grain(g,W,H,.12,19);
  g.fillStyle='rgba(60,52,40,.12)';for(let i=1;i<4;i++)g.fillRect(0,H*i/4,W,2);
  g.textBaseline='middle';
  const draw=(t:string,y:number,size:number,weight:string)=>{
    const s=fit(g,t,size,W*.88,weight,SANS,size*.18);g.font=`${weight} ${s}px ${SANS}`;
    g.fillStyle='rgba(255,255,255,.55)';spaced(g,t,W/2+1.5,y+1.5,s*.18);g.fillStyle='#3e3a33';spaced(g,t,W/2,y,s*.18);
  };
  draw('CRYSTAL BRIDGES',H*.4,H*.34,'500');draw('MUSEUM  ·  TRAILS  ·  GROUNDS',H*.75,H*.13,'600');
}};

/** Plain-type welcome monument face. */
const welcome:Spec={id:'welcome',w:1024,h:320,draw:(g,W,H)=>{
  g.fillStyle='#d8cfb9';g.fillRect(0,0,W,H);grain(g,W,H,.12,23);
  g.textBaseline='middle';g.fillStyle='#4a3f31';
  let s=fit(g,'WELCOME TO',H*.15,W*.6,'600',SERIF,H*.03);g.font=`600 ${s}px ${SERIF}`;spaced(g,'WELCOME TO',W/2,H*.25,s*.25);
  s=fit(g,'BENTONVILLE',H*.34,W*.9,'700',SERIF,H*.02);g.font=`700 ${s}px ${SERIF}`;spaced(g,'BENTONVILLE',W/2,H*.56,s*.12);
  g.fillStyle='#7d6a4f';g.fillRect(W*.3,H*.77,W*.4,H*.015);
  s=fit(g,'ARKANSAS',H*.11,W*.4,'600',SERIF);g.font=`600 ${s}px ${SERIF}`;spaced(g,'ARKANSAS',W/2,H*.87,s*.3);
}};

/** Sculpture trail label plaques: one generic plaque cell. */
const artPlaque:Spec={id:'art-plaque',w:256,h:128,draw:(g,W,H)=>{
  g.fillStyle='#2c2b28';g.fillRect(0,0,W,H);g.fillStyle='#d9d2c1';g.textBaseline='middle';
  g.font=`700 ${H*.2}px ${SANS}`;spaced(g,'ART TRAIL',W/2,H*.32,3);
  g.font=`500 ${H*.12}px ${SANS}`;spaced(g,'please do not climb',W/2,H*.68,1);
}};

/** Historic district plaque. */
const historic:Spec={id:'historic',w:256,h:192,draw:(g,W,H)=>{
  g.fillStyle='#5a4a2c';rounded(g,0,0,W,H,H*.12);g.fill();
  g.strokeStyle='#d8bf7a';g.lineWidth=H*.04;rounded(g,H*.06,H*.06,W-H*.12,H-H*.12,H*.08);g.stroke();
  g.fillStyle='#e8d59c';g.textBaseline='middle';
  g.font=`700 ${H*.13}px ${SERIF}`;spaced(g,'HISTORIC',W/2,H*.3,2);spaced(g,'DOWNTOWN',W/2,H*.5,2);
  g.font=`600 ${H*.09}px ${SERIF}`;spaced(g,'BENTONVILLE · EST. 1873',W/2,H*.73,1);
}};

/** Mile post face. */
function milePost(id:string,mile:string):Spec{
  return {id,w:96,h:256,draw:(g,W,H)=>{
    g.fillStyle='#5b3f2a';g.fillRect(0,0,W,H);grain(g,W,H,.08,mile.length*3);
    g.fillStyle='#e9dcc0';g.textBaseline='middle';
    g.font=`800 ${W*.3}px ${SANS}`;spaced(g,'MILE',W/2,H*.22,1);
    g.font=`900 ${W*.62}px ${SANS}`;spaced(g,mile,W/2,H*.5,0);
    g.font=`700 ${W*.2}px ${SANS}`;spaced(g,'GREENWAY',W/2,H*.82,0);
  }};
}

/** Pennant strip for the truck lot: red, white and blue triangles. */
const pennants:Spec={id:'pennants',w:512,h:64,draw:(g,W,H)=>{
  const cols=['#c8352c','#f4f1e8','#2f5aa8'];
  for(let i=0;i<16;i++){g.fillStyle=cols[i%3];g.beginPath();g.moveTo(i*W/16,0);g.lineTo((i+1)*W/16,0);g.lineTo((i+.5)*W/16,H*.95);g.closePath();g.fill()}
}};

/** Green street-name blade (white border, white type), as on signalised corners. */
function streetBlade(text:string):Spec{
  return {id:`street-${text.split(' ')[0].toLowerCase()}`,w:512,h:112,draw:(g,W,H)=>{
    g.fillStyle='#1f6a45';rounded(g,0,0,W,H,H*.1);g.fill();
    g.strokeStyle='#f4f4ee';g.lineWidth=H*.05;rounded(g,H*.08,H*.08,W-H*.16,H-H*.16,H*.08);g.stroke();
    g.fillStyle='#f7f7f2';g.textBaseline='middle';
    const [name,kind]=text.split(' ');
    const s=fit(g,name,H*.62,W*.62,'700',SANS,H*.02);g.font=`700 ${s}px ${SANS}`;
    const nw=g.measureText(name).width,kw=(g.font=`700 ${s*.5}px ${SANS}`,g.measureText(kind).width);
    const x0=(W-nw-kw-H*.15)/2;
    g.textAlign='left';g.font=`700 ${s}px ${SANS}`;g.fillText(name,x0,H*.55);
    g.font=`700 ${s*.5}px ${SANS}`;g.fillText(kind,x0+nw+H*.15,H*.42);
  }};
}

/** Cells as authored, before the fit scale below. */
const authored:readonly Spec[]=[
  // Momentary
  sign('momentary-mast',768,176,'THE MOMENTARY',{bg:'#1c1d1f',fg:'#f2ede2',spacing:.06,weight:'600'}),
  sign('momentary-wall',1024,160,'THE MOMENTARY',{bg:'#24262a',fg:'#efe9dc',spacing:.12,weight:'500'}),
  sign('the-green',512,160,'THE GREEN',{bg:'#2f4b3c',fg:'#f1ead4',spacing:.12,sub:'LAWN STAGE · EVENTS NIGHTLY',subFg:'#d6c79a'}),
  sign('lot-p',160,160,'P',{bg:'#2556a0',fg:'#ffffff',radius:.14}),
  sign('bike-parking',384,128,'BIKE PARKING',{bg:'#2f4b3c',fg:'#f1ead4',spacing:.06}),
  // 8th Street Market
  sign('market-arch',1024,160,'MARKET DISTRICT',{bg:'#2e3b34',fg:'#f1dfb0',spacing:.12,border:'#c9a85f'}),
  sign('patio',512,128,'PATIO SEATING',{bg:'#7c3b2a',fg:'#f6e7c8',spacing:.1}),
  truckSide('truck-tacos','TRAILSIDE TACOS','#e1652f','#f2c14e','taco'),
  truckSide('truck-dogs','HOLLER DOGS','#2f6a8f','#f2c14e','dog'),
  truckSide('truck-crepes','CREEKSIDE CREPES','#e7a1b0','#7a4fa0','crepe'),
  menu('menu-tacos','TRAILSIDE TACOS',[['Street taco','3.50'],['Elote cup','4.00'],['Bean & rice','5.25'],['Horchata','3.00']],'#f2c14e'),
  menu('menu-dogs','HOLLER DOGS',[['Ozark dog','5.50'],['Slaw dog','6.00'],['Chili cheese','6.75'],['Lemonade','3.00']],'#7fc4e8'),
  menu('menu-crepes','CREEKSIDE CREPES',[['Berry crepe','7.00'],['Ham & swiss','8.25'],['Banana nut','7.50'],['Iced tea','2.75']],'#f0a6c4'),
  // Museum
  museumStone,artPlaque,
  // Coler
  sign('coler-kiosk',768,160,'COLER PRESERVE',{bg:'#2f4a3a',fg:'#f3ead2',spacing:.1,sub:'TRAILHEAD · RIDE · HIKE · RUN',subFg:'#d8c99c'}),
  colerMap,
  sign('creekside-coffee',768,192,'CREEKSIDE COFFEE',{bg:'#3a2a20',fg:'#f2e3c4',spacing:.06,sub:'ESPRESSO · BREAKFAST · TRAIL SNACKS',subFg:'#d9b77a'}),
  sign('trail-rules',384,384,'RIDE RIGHT',{bg:'#e9dcc0',fg:'#2f4a3a',sub:'YIELD TO HIKERS · STAY ON TRAIL',subFg:'#5b3f2a'}),
  sign('start-ramp',512,128,'START  ·  FLOW LINE',{bg:'#2f4a3a',fg:'#f3ead2',spacing:.06}),
  blade('blade-coler','COLER TRAILS',[['↑','Creek Loop','1.2 mi'],['←','Jump Line','0.3 mi'],['→','Trailhead','0.1 mi']]),
  // Greenway
  blade('blade-north','GREENWAY',[['↑','Crystal Bridges','0.9 mi'],['↓','Downtown Square','0.6 mi'],['→','Compton Gardens','0.2 mi']]),
  blade('blade-south','GREENWAY',[['↑','Downtown Square','0.4 mi'],['↓','8th Street Market','0.7 mi'],['←','Coler Preserve','2.4 mi']]),
  milePost('mile-1','1'),milePost('mile-2','2'),milePost('mile-3','3'),
  sign('bike-fix',384,128,'BIKE FIX STATION',{bg:'#2f4a3a',fg:'#f3ead2',spacing:.04}),
  sign('trail-xing',384,384,'TRAIL XING',{bg:'#f3d31b',fg:'#1b1b1b',radius:.04,sub:'YIELD TO RIDERS',subFg:'#1b1b1b'}),
  // Walton strip
  sign('ozark-fuel',768,192,'OZARK FUEL',{bg:'#1e4a3c',fg:'#f4f1e8',spacing:.08,rule:'#f0b33a'}),
  fuelPrices,
  sign('feed-seed',1024,192,'BENTON FEED & SEED',{bg:'#7a3a26',fg:'#f6e8c8',spacing:.05,sub:'FEED · SEED · FENCING · TACK',subFg:'#efd7a5'}),
  sign('hilltop-tire',768,192,'HILLTOP TIRE',{bg:'#1c2a3a',fg:'#f4d04a',spacing:.08,sub:'ALIGNMENT · BRAKES · OIL',subFg:'#d9dde2'}),
  sign('truck-corral',1024,192,'71 TRUCK CORRAL',{bg:'#f4f1e8',fg:'#a6261e',spacing:.05,sub:'QUALITY USED TRUCKS',subFg:'#1c2a3a',border:'#a6261e'}),
  sign('storage',768,160,'RIDGELINE STORAGE',{bg:'#24343c',fg:'#f2efe6',spacing:.05,sub:'CLIMATE CONTROLLED · BOATS · RV',subFg:'#9fd0c8'}),
  sign('chapel',512,160,'OAK HILL CHAPEL',{bg:'#f2efe6',fg:'#2b3a4a',font:SERIF,weight:'600',sub:'ALL ARE WELCOME',subFg:'#6b5a3a'}),
  welcome,pennants,
  // Main Street
  banner('banner-green','#2f5a45'),banner('banner-blue','#2b4f6e'),historic,
  ...(['MAIN ST','BIRCH ST','CEDAR ST','PARK AVE','PINE ST'] as const).map(t=>streetBlade(t)),
  // Murals
  muralHills,muralWheels,
];

/** Authored sizes shrink by this much so every cell fits one 2048 canvas. */
const FIT=.78;
/** The list of every cell, with sizes in 2048-atlas pixels. */
export const cellSpecs:readonly Spec[]=authored.map(s=>({...s,w:Math.round(s.w*FIT/4)*4,h:Math.round(s.h*FIT/4)*4}));

/** Every string any place paints, for the trade-name test. */
export function atlasText():string[]{
  return [
    'THE MOMENTARY','THE GREEN','LAWN STAGE · EVENTS NIGHTLY','BIKE PARKING','MARKET DISTRICT','PATIO SEATING',
    'TRAILSIDE TACOS','HOLLER DOGS','CREEKSIDE CREPES','CRYSTAL BRIDGES','MUSEUM  ·  TRAILS  ·  GROUNDS','ART TRAIL',
    'COLER PRESERVE','TRAILHEAD · RIDE · HIKE · RUN','CREEKSIDE COFFEE','RIDE RIGHT','START  ·  FLOW LINE','COLER TRAILS',
    'GREENWAY','Crystal Bridges','Downtown Square','Compton Gardens','8th Street Market','Coler Preserve','BIKE FIX STATION',
    'TRAIL XING','OZARK FUEL','BENTON FEED & SEED','HILLTOP TIRE','71 TRUCK CORRAL','RIDGELINE STORAGE','CLIMATE CONTROLLED · BOATS · RV','OAK HILL CHAPEL','WELCOME TO',
    'BENTONVILLE','ARKANSAS','DOWNTOWN','HISTORIC','MAIN ST','BIRCH ST','CEDAR ST','PARK AVE','PINE ST',
  ];
}

/** Skyline-packs the cells at 2048 px (tallest first, lowest spot, then leftmost); pure, for the layout test. */
export function packCells(specs:readonly Spec[]=cellSpecs,size=2048,pad=6){
  const order=[...specs].sort((a,b)=>b.h-a.h||b.w-a.w);
  const at=new Map<string,{x:number;y:number;w:number;h:number}>();
  // Skyline: x-sorted runs [x, width, top].
  let sky:[number,number,number][]=[[0,size,0]];
  let height=0;
  for(const s of order){
    const w=s.w+pad,h=s.h+pad;
    let best:{x:number;y:number}|undefined;
    for(let i=0;i<sky.length;i++){
      const x=sky[i][0];if(x+w>size)break;
      let y=0,span=0;
      for(let j=i;j<sky.length&&span<w;j++){y=Math.max(y,sky[j][2]);span+=sky[j][1]}
      if(span<w)continue;
      if(!best||y<best.y)best={x,y};
    }
    const p=best??{x:0,y:height};
    at.set(s.id,{x:p.x,y:p.y,w:s.w,h:s.h});
    height=Math.max(height,p.y+s.h);
    // Raise the skyline under the new cell.
    const next:[number,number,number][]=[];
    for(const [x,wd,top] of sky){
      const x1=x+wd;
      if(x1<=p.x||x>=p.x+w){next.push([x,wd,top]);continue}
      if(x<p.x)next.push([x,p.x-x,top]);
      if(x1>p.x+w)next.push([p.x+w,x1-p.x-w,top]);
    }
    next.push([p.x,Math.min(w,size-p.x),p.y+h]);
    next.sort((a,b)=>a[0]-b[0]);
    // Merge equal neighbours.
    sky=[];
    for(const r of next){const l=sky[sky.length-1];if(l&&l[2]===r[2]&&l[0]+l[1]===r[0])l[1]+=r[1];else sky.push(r)}
  }
  return {at,height};
}

export type Atlas=Readonly<{texture:T.CanvasTexture;cell(id:string):AtlasCell;size:number}>;

/** Draws the atlas at `size` px (2048 High/Ultra, 1024 Medium). */
export function buildAtlas(size:number):Atlas{
  const {at}=packCells();
  const k=size/2048,canvas=document.createElement('canvas');canvas.width=canvas.height=size;
  const g=canvas.getContext('2d')!;
  g.fillStyle='#808080';g.fillRect(0,0,size,size);
  const cells=new Map<string,AtlasCell>();
  for(const s of cellSpecs){
    const r=at.get(s.id)!,X=Math.round(r.x*k),Y=Math.round(r.y*k),W=Math.round(r.w*k),H=Math.round(r.h*k);
    g.save();g.beginPath();g.rect(X,Y,W,H);g.clip();g.translate(X,Y);
    s.draw(g,W,H);
    g.restore();
    const e=.5;
    cells.set(s.id,{u0:(X+e)/size,u1:(X+W-e)/size,v0:1-(Y+H-e)/size,v1:1-(Y+e)/size,w:W,h:H});
  }
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=8;texture.generateMipmaps=true;
  texture.minFilter=T.LinearMipmapLinearFilter;
  return {texture,size,cell:id=>{const c=cells.get(id);if(!c)throw new Error(`places atlas: no cell ${id}`);return c}};
}
