// Round seven harness: fixed cameras (section A and the Low invariants) and the
// scripted paths (section B). Positions in world metres, yaw as in the game
// (x += sin(yaw), z += cos(yaw)), hours in game hours, wet 0..1.

// Round-one cameras (tools/capture-realism/scenes.mjs roundOne): the player sits in
// a parked Courier 6.25 m in front of the camera.
const roundOne={
  'r1-square':{x:10,z:33,yaw:-Math.PI/2,hour:16.15},
  'r1-residential':{x:587,z:257,yaw:0,hour:16.15},
  'r1-night':{x:-1541.83,z:599.57,yaw:Math.atan2(-12,-140),hour:21.7},
  'r1-noon':{x:10,z:33,yaw:Math.PI/2,hour:12.2},
  'r1-golden':{x:587,z:257,yaw:Math.PI,hour:17.8},
  'r1-squarenight':{x:10,z:33,yaw:-Math.PI/2,hour:21.2},
};

/** About a dozen fixed cameras: the two in mapData.views, the six round-one shots and five street-level views. */
export function benchViews(m){
  const list=[
    {name:'map-square',eye:m.views.square.eye,look:m.views.square.look,hour:16.15,wet:0},
    {name:'map-museum',eye:m.views.museum.eye,look:m.views.museum.look,hour:16.15,wet:0},
  ];
  for(const [name,{x,z,yaw,hour}] of Object.entries(roundOne)){
    const sin=Math.sin(yaw),cos=Math.cos(yaw);
    list.push({name,eye:[x-sin*6.25,2.85,z-cos*6.25],look:[x+sin*6,1.52,z+cos*6],hour,wet:0,car:{kind:'Courier',x,z,yaw}});
  }
  list.push(
    {name:'street-square',eye:[60,1.7,33],look:[-60,1.5,33],hour:16.15,wet:.8},
    {name:'heist-corner',eye:[175,2.4,160],look:[147,1.5,169],hour:16.15,wet:0},
    {name:'museum-lawn',eye:[395,1.7,-690],look:[330,4,-742],hour:16.15,wet:0},
    {name:'lake-shore',eye:[-416,2,-1290],look:[-416,0,-1420],hour:16.15,wet:0},
  );
  return list;
}

/**
 * Section B paths: real simulation, real input. Each sets up the player, then
 * control(i) writes the scripted input for step i. The heist leg is the end of
 * tools/contract-routes.mjs heistRoutes.receiver (the 2.5 m/s corner at 147,169).
 */
const heistTail=[[173,113,5,7],[175,150,5,7],[174.5,163,3.5,7],[163,166.5,4,2.5],[147,169,4,2.5],[130,169.5,4,2.5]];
export function benchPaths(){
  return [
    {name:'drive-straight',note:'Courier at 15 m/s east along the z -81.5 straight from x 200 to about 348',
      setup:(w,f,h)=>{h.ride('Courier',200,-81.5,Math.PI/2,15)},control:(w,f,i,h)=>h.hold(Math.PI/2,15)},
    {name:'turn-square',note:'on foot at the square (16, 28.5), view turning 60 deg/s',
      setup:(w,f,h)=>{h.foot(16,28.5,0)},control:(w,f,i,h)=>{f.input.set([]);f.viewYaw+=Math.PI/3/60}},
    {name:'walk-look',note:'walking pace east along Central Avenue from (0, 33), view swinging +-20 deg at 0.1 Hz',
      setup:(w,f,h)=>{h.foot(0,33,Math.PI/2)},control:(w,f,i,h)=>{f.input.set(['KeyW','AltLeft']);f.viewYaw=Math.PI/2+.35*Math.sin(i/60*2*Math.PI*.1)}},
    {name:'heist-wagon',note:'Wagon on the heist receiver leg from (173, 100) north, then west to the 147,169 corner at 2.5 m/s',
      setup:(w,f,h)=>{h.ride('Wagon',173,100,0)},control:(w,f,i,h)=>h.follow(heistTail)},
    {name:'pursuit-3',note:'drive-straight with a 3-star pursuit (wanted.restorePursuit(3))',stars:3,
      setup:(w,f,h)=>{h.ride('Courier',200,-81.5,Math.PI/2,15);h.pursuit(3)},control:(w,f,i,h)=>h.hold(Math.PI/2,15)},
    {name:'pursuit-6',note:'drive-straight with a 6-star regional pursuit (patrol support on)',stars:6,
      setup:(w,f,h)=>{h.ride('Courier',200,-81.5,Math.PI/2,15);h.pursuit(6)},control:(w,f,i,h)=>h.hold(Math.PI/2,15)},
    {name:'struck-rest',note:'on foot at the square, view fixed on a street person struck at step 30 by a 12 m/s car; covers StruckBody and the ragdoll through rest',
      setup:(w,f,h)=>{h.foot(16,28.5,0);h.strikeAt=30},control:(w,f,i,h)=>{f.input.set([]);if(i===h.strikeAt)h.strike()}},
  ];
}

/**
 * Low invariants (section D): camera-only paths, no simulation, so later packages
 * that change behaviour (walkers, gait) cannot move them. 600 steps each.
 */
export function invariantPaths(){
  return [
    {name:'drive-straight',at:i=>({eye:[-200+i*.25,3,33],look:[-150+i*.25,2,33]})},
    {name:'turn-square',at:i=>{const a=i*Math.PI/180;return {eye:[16,3,28.5],look:[16+Math.sin(a)*50,2,28.5+Math.cos(a)*50]}}},
    {name:'walk-look',at:i=>{const a=Math.PI/2+.35*Math.sin(i/60*2*Math.PI*.1),x=i*.023;return {eye:[x,1.7,33],look:[x+Math.sin(a)*50,1.5,33+Math.cos(a)*50]}}},
    {name:'heist-approach',at:i=>{const z=90+i*.13;return {eye:[173,2.6,z],look:[150,1.5,z+60]}}},
  ];
}
