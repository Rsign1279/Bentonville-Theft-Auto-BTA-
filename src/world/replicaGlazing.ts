import type { MeshBasicMaterial, MeshStandardMaterial } from 'three';

// A small analytic reflection applies consistently to glass without a second
// environment capture. The room, display and window frames remain underneath.
export const replicaGlassReflection = `
  vec3 replicaReflection(vec3 ray, vec3 world, float night) {
    float elevation=ray.y;
    float treeLine=.025+.054*sin(ray.x*5.6+ray.z*8.1+world.z*.028)
      +.025*sin(ray.x*14.8-ray.z*21.7+world.x*.039);
    float skyLine=smoothstep(treeLine-.039,treeLine+.063,elevation);
    float canopyFade=smoothstep(-.59,treeLine,elevation);
    vec3 lower=mix(vec3(.090,.083,.074),vec3(.100,.135,.092),canopyFade);
    float highSky=smoothstep(.015,.85,elevation);
    vec3 sky=mix(vec3(.422,.531,.604),vec3(.145,.287,.474),highSky);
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
  showDisplay = false,
) {
  material.customProgramCacheKey=()=>showDisplay?'replica-display-glass-v14':'replica-joinery-glass-v14';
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
        float face=max(.13,dot(view,replicaWindowNormal));
        vec3 reflected=reflect(-view,replicaWindowNormal);
        vec3 mirror=replicaReflection(reflected,replicaWindowWorld,replicaJoineryNight);
        float choice=replicaPaneSeed;
        float graze=(1.0-face)*(1.0-face);
        float paneDistance=length(cameraPosition-replicaWindowWorld);
        float border=min(min(replicaPaneUV.x,1.0-replicaPaneUV.x),min(replicaPaneUV.y,1.0-replicaPaneUV.y));
        float reflection=.21+.66*graze;
        ${showDisplay?`
          // Face on, leave the display clear. At oblique angles reflected sky
          // and trees take over. The slightly darker edge reads as thick glass.
          float displayFresnel=pow(clamp(1.0-face,0.0,1.0),5.0);
          diffuseColor.a=mix(.10,.44,displayFresnel)*mix(.92,1.08,choice)+.022*(1.0-smoothstep(.0,.032,border));
          diffuseColor.a*=1.0-.35*replicaJoineryNight;`
          :`
          vec2 room=replicaPaneUV-clamp(vec2(dot(view,replicaWindowSide),view.y)*.15/face,vec2(-.28),vec2(.28));
          float jamb=min(min(room.x,1.0-room.x),min(room.y,1.0-room.y));
          float rear=smoothstep(-.04,.21,jamb);
          float floorLight=smoothstep(-.02,.83,room.y);
          float frameShadow=.55+.45*smoothstep(.0,.22,border);
          vec3 shade=mix(vec3(.042,.035,.028),vec3(.117,.099,.074),choice);
          vec3 interior=shade*mix(.45,1.36,rear*(.78+.22*floorLight));
          float lowered=step(.65,choice)*smoothstep(.64,.72,room.y);
          float curtain=step(.38,choice)*(1.0-step(.65,choice))*smoothstep(.20,.27,abs(room.x-.5));
          float closeDetail=(1.0-smoothstep(14.0,44.0,paneDistance));
          float blindSlat=.77+.23*cos(room.y*102.0)*closeDetail;
          float pleat=.77+.23*cos(room.x*87.0)*closeDetail;
          interior=mix(interior,vec3(.229,.207,.169)*blindSlat,lowered);
          interior=mix(interior,vec3(.196,.166,.135)*pleat,curtain);
          float lamp=rear*step(.70,choice)*smoothstep(.30,.78,room.y);
          interior+=vec3(.41,.24,.096)*lamp*replicaJoineryNight;
          float leafTint=mix(.80,1.12,choice);
          diffuseColor.rgb=mix(interior,mirror*leafTint,reflection)*frameShadow;`}`);
    if(showDisplay)shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      outgoingLight=mix(mirror*.76,outgoingLight,.15);
      #include <opaque_fragment>`);
  };
  return material;
}
