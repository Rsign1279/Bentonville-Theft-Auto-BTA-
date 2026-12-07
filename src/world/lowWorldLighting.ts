import {Material, type MeshLambertMaterial} from 'three'

const vertexIrradiance = `
#if NUM_POINT_LIGHTS == 0 && NUM_SPOT_LIGHTS == 0 && NUM_RECT_AREA_LIGHTS == 0 && !defined(USE_LIGHT_PROBES) && !defined(USE_SHADOWMAP)
  vec3 cityNormal = normalize(transformedNormal);
  vec3 cityLight = ambientLightColor;
  #pragma unroll_loop_start
  for ( int i = 0; i < NUM_HEMI_LIGHTS; i ++ ) {
    cityLight += getHemisphereLightIrradiance(hemisphereLights[ i ], cityNormal);
  }
  #pragma unroll_loop_end
  #pragma unroll_loop_start
  for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
    cityLight += directionalLights[ i ].color * max(dot(directionalLights[ i ].direction, cityNormal), 0.0);
  }
  #pragma unroll_loop_end
  cityWorldLight = cityLight * RECIPROCAL_PI;
#endif`

const fragmentIrradiance = `
#if NUM_POINT_LIGHTS == 0 && NUM_SPOT_LIGHTS == 0 && NUM_RECT_AREA_LIGHTS == 0 && !defined(USE_LIGHT_PROBES) && !defined(USE_SHADOWMAP)
  reflectedLight.indirectDiffuse = diffuseColor.rgb * cityWorldLight;
#else
  #include <lights_lambert_fragment>
  #include <lights_fragment_begin>
  #include <lights_fragment_maps>
  #include <lights_fragment_end>
#endif`

/** Evaluate unshadowed directional and hemispheric light at vertices on software. */
export function lightSoftwareWorldVertices(material: MeshLambertMaterial) {
  const upstream = material.onBeforeCompile
  const cache = material.customProgramCacheKey
  material.onBeforeCompile = function(shader, renderer) {
    upstream.call(this, shader, renderer)
    shader.vertexShader = shader.vertexShader
      .replace('#include <normal_pars_vertex>', `#include <normal_pars_vertex>
        #include <lights_pars_begin>
        varying vec3 cityWorldLight;`)
      .replace('#include <defaultnormal_vertex>', `#include <defaultnormal_vertex>
        ${vertexIrradiance}`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <normal_pars_fragment>', '#include <normal_pars_fragment>\n varying vec3 cityWorldLight;')
      .replace(/#include <lights_lambert_fragment>[\s\S]*?#include <lights_fragment_end>/, fragmentIrradiance)
  }
  material.customProgramCacheKey = function() {
    const key = cache === Material.prototype.customProgramCacheKey ? upstream.toString() : cache.call(this)
    return `${key}|city-vertex-light`
  }
}
