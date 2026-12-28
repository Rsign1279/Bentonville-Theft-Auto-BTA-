import {ShaderChunk} from 'three'

/**
 * Shared atmosphere terms for the sky, the Ozark ridges and scene fog.
 *
 * `mieLobe` is the Henyey-Greenstein phase function (g = .65) scaled to 1 when
 * looking straight at the sun: aerosols throw most light forward, so haze glows
 * warm on the sunward side.
 */
export const mieLobe = /* glsl */ `
  float mieLobe(float mu) {
    float spread = .1225 / (1.4225 - 1.3 * mu);
    return spread * sqrt(spread);
  }
`

/**
 * Sunward in-scatter for a fog colour, inside a fog chunk. The sun comes from
 * the lit material's own directional light, so no extra uniforms are needed and
 * it follows the hour and the cloud cover. Unlit materials keep the flat colour.
 * The fogFar gate leaves the short underwater fog alone.
 */
export const sunInscatter = (ink: string) => /* glsl */ `
  #if ( defined( STANDARD ) || defined( LAMBERT ) || defined( PHONG ) ) && NUM_DIR_LIGHTS > 0 && ! defined( FOG_EXP2 )
    {
      vec3 sunRadiance = directionalLights[ 0 ].color;
      float sunPeak = max( max( sunRadiance.r, sunRadiance.g ), max( sunRadiance.b, .001 ) );
      float spread = .1225 / ( 1.4225 - 1.3 * dot( - normalize( vViewPosition ), directionalLights[ 0 ].direction ) );
      ${ink} *= 1. + ( sunRadiance / sunPeak * 1.3 - .35 ) * spread * sqrt( spread )
        * .34 * smoothstep( .3, 2.5, sunPeak ) * smoothstep( 100., 300., fogFar );
    }
  #endif
`

/**
 * Aerial perspective for every material that uses the stock fog chunk. A thin
 * layer of air builds from 60 m, scattering blue first as Rayleigh scattering
 * does, so far brick and woodland cool before they pale. The linear fog still
 * closes the view at fogFar, and nearby streets are untouched. Long fog ranges
 * skip the extra layer.
 */
const fogChunk = /* glsl */ `
#ifdef USE_FOG

	#ifdef FOG_EXP2

		float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );

		gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );

	#else

		float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
		// Off underwater (very short fog), and for long fog (the fallback map, high
		// flights), which already carries the distance.
		float openAir = smoothstep( 100., 300., fogFar ) * ( 1. - smoothstep( 1100., 1400., fogFar ) );
		float airPath = max( vFogDepth - 60., 0. ) * openAir;

		if ( fogFactor > 0. || airPath > 0. ) {
			vec3 airColor = fogColor;
			${sunInscatter('airColor')}
			vec3 scattering = mix( vec3( 1. ), vec3( .75, 1., 1.4 ), openAir );
			vec3 clearness = pow( vec3( 1. - fogFactor ), scattering ) * exp( - airPath * vec3( .00042, .00066, .00105 ) );
			gl_FragColor.rgb = mix( gl_FragColor.rgb, airColor, 1. - clearness );
		}

	#endif

#endif
`

ShaderChunk.fog_fragment = fogChunk
