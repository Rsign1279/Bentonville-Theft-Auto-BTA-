import type { MeshBasicMaterial, MeshStandardMaterial } from 'three';

// A small analytic reflection applies consistently to glass without a second
// environment capture. The room, display and window frames remain underneath.
export const replicaGlassReflection = `
  vec3 replicaReflection(vec3 ray, vec3 world, float night) {
    float elevation=ray.y;
    float treeLine=.025+.054*sin(ray.x*5.6+ray.z*8.1+world.z*.028)
      +.025*sin(ray.x*14.8-ray.z*21.7+world.x*.039);
    float skyLine=smoothstep(treeLine-.021,treeLine+.036,elevation);
    float canopyFade=smoothstep(-.59,treeLine,elevation);
    vec3 lower=mix(vec3(.043,.052,.064),vec3(.061,.102,.082),canopyFade);
    float highSky=smoothstep(.015,.85,elevation);
    vec3 sky=mix(vec3(.344,.482,.567),vec3(.105,.249,.427),highSky);
    float clouds=sin(ray.x*5.2+ray.y*9.5)*sin(ray.z*7.4-ray.y*5.8)+.18*sin(ray.z*17.2+ray.x*11.9);
    sky=mix(sky,vec3(.547,.560,.573),smoothstep(.38,.81,clouds)*.63);
    vec3 day=mix(lower,sky,skyLine);
    vec3 dusk=mix(vec3(.025,.032,.037),vec3(.062,.086,.140),skyLine);
    return mix(day,dusk,night);
  }`;

/** Fit planar panes to one shared reflection model, with physical alpha for display bays. */
export function patchReplicaPaneOptics<T extends MeshBasicMaterial | MeshStandardMaterial>(
  material: T,
  night: { value: number },
  finish: 'inset' | 'display' | 'retail' = 'inset',
) {
  const showDisplay=finish==='display';
  const retailCoating=finish==='retail';
  material.customProgramCacheKey=()=>`replica-${finish}-glass-${retailCoating?'v16':'v15'}`;
  material.onBeforeCompile=shader=>{
    const varyings=`varying vec2 replicaPaneUV;
      varying vec3 replicaWindowWorld;
      varying vec3 replicaWindowNormal;
      varying vec3 replicaWindowSide;
      varying float replicaPaneSeed;`;
    shader.uniforms.replicaJoineryNight=night;
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>',`#include <common>\n${varyings}`)
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        mat4 paneWorld=modelMatrix;
        #ifdef USE_INSTANCING
          paneWorld=modelMatrix*instanceMatrix;
        #endif
        replicaPaneUV=uv;
        replicaWindowWorld=(paneWorld*vec4(position,1.0)).xyz;
        replicaWindowNormal=normalize(paneWorld[2].xyz);
        replicaWindowSide=normalize(paneWorld[0].xyz);
        vec3 origin=paneWorld[3].xyz;
        replicaPaneSeed=fract(sin(dot(origin,vec3(.173,.229,.318)))*8415.472);`);
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>',`#include <common>\n${varyings}
        uniform float replicaJoineryNight;\n${replicaGlassReflection}`)
      .replace('#include <color_fragment>',`#include <color_fragment>
        vec3 view=normalize(cameraPosition-replicaWindowWorld);
        float face=clamp(dot(view,replicaWindowNormal),.13,1.0);
        vec3 reflected=reflect(-view,replicaWindowNormal);
        vec3 mirror=replicaReflection(reflected,replicaWindowWorld,replicaJoineryNight);
        float choice=replicaPaneSeed;
        float graze=(1.0-face)*(1.0-face);
        float paneDistance=length(cameraPosition-replicaWindowWorld);
        float border=min(min(replicaPaneUV.x,1.0-replicaPaneUV.x),min(replicaPaneUV.y,1.0-replicaPaneUV.y));
        float reflection=.29+.65*graze;
        float lowerPane=min(replicaPaneUV.y,1.0-replicaPaneUV.y);
        float gasket=1.0-smoothstep(.012,.030+fwidth(border),border);
        ${showDisplay?`
          // Face on, leave the display clear. At oblique angles reflected sky
          // and trees take over. The slightly darker edge reads as thick glass.
          float displayFresnel=pow(clamp(1.0-face,0.0,1.0),5.0);
          diffuseColor.a=mix(.10,.44,displayFresnel)*mix(.92,1.08,choice)+.022*(1.0-smoothstep(.0,.032,border));
          float reflectedSill=1.0-smoothstep(.025,.14,lowerPane);
          diffuseColor.a+=.039*reflectedSill*graze;
          diffuseColor.a*=1.0-.35*replicaJoineryNight;`
          :`
          vec2 room=replicaPaneUV-clamp(vec2(dot(view,replicaWindowSide),view.y)*.15/face,vec2(-.28),vec2(.28));
          float jamb=min(min(room.x,1.0-room.x),min(room.y,1.0-room.y));
          float rear=smoothstep(-.018,.125+fwidth(jamb),jamb);
          float floorLight=smoothstep(-.02,.83,room.y);
          float frameShadow=.72+.28*smoothstep(.0,.15,border);
          vec3 shade=mix(vec3(.035,.046,.054),vec3(.089,.123,.141),choice);
          vec3 interior=shade*mix(.54,1.16,rear*(.73+.27*floorLight));
          float shadeEdge=.58+.10*choice;
          float shadeWidth=max(.003,fwidth(room.y));
          float lowered=step(.65,choice)*smoothstep(shadeEdge-shadeWidth,shadeEdge+shadeWidth,room.y);
          float sideCurtain=abs(room.x-.50);
          float curtain=step(.38,choice)*(1.0-step(.65,choice))*smoothstep(.22,.28+fwidth(sideCurtain),sideCurtain);
          float closeDetail=1.0-smoothstep(16.0,62.0,paneDistance);
          float slat=abs(fract(room.y*17.0)-.5);
          float blindSlat=1.0-closeDetail*(1.0-smoothstep(.026,.11+fwidth(room.y)*17.0,slat))*.43;
          float pleat=.76+.24*cos(room.x*71.0)*closeDetail;
          interior=mix(interior,vec3(.208,.201,.172)*blindSlat,lowered*.75);
          interior=mix(interior,vec3(.154,.144,.124)*pleat,curtain*.54);
          // A back wall, floor and shelf stays recessed as the player passes.
          float displayRail=1.0-smoothstep(.008,.022+fwidth(room.y),abs(room.y-(.23+choice*.08)));
          interior=mix(interior,vec3(.155,.120,.080),displayRail*rear*closeDetail*.64);
          float lamp=rear*step(.70,choice)*smoothstep(.30,.78,room.y);
          interior+=vec3(.41,.24,.096)*lamp*replicaJoineryNight;
          float leafTint=mix(.89,1.1,choice);
          vec3 coating=${retailCoating?'mix(vec3(.97,.97,.93),sqrt(max(diffuseColor.rgb,vec3(0.0)))*1.16,.58)':'vec3(.76,.95,1.12)'};
          ${retailCoating?`mirror=mix(vec3(dot(mirror,vec3(.2126,.7152,.0722))),mirror,.35);
            diffuseColor.a=mix(.16,.57,graze)+.12*gasket;`:''}
          vec3 roomGlass=mix(interior,mirror*leafTint,${retailCoating?'min(.58,reflection)':'reflection'});
          diffuseColor.rgb=roomGlass*coating*frameShadow*(1.0-.48*gasket);`}`);
    if(showDisplay)shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      outgoingLight=mix(mirror*.76,outgoingLight,.15);
      outgoingLight*=1.0-.28*gasket;
      #include <opaque_fragment>`);
  };
  return material;
}
