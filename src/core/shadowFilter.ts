import {ShaderChunk} from 'three'

/**
 * Plain PCF shadows (Low and Medium with shadows on, and legacy quality links)
 * take 17 shadow-map reads per lit pixel in three.js. Five reads in a rotated
 * pattern give nearly the same soft edge for a third of the cost. High and
 * Ultra use PCFSoftShadowMap and are untouched.
 */
const start = '#if defined( SHADOWMAP_TYPE_PCF )'
const end = '#elif defined( SHADOWMAP_TYPE_PCF_SOFT )'
const chunk = ShaderChunk.shadowmap_pars_fragment
const from = chunk.indexOf(start), to = chunk.indexOf(end, from)
if (from < 0 || to < 0) throw new Error('three shadow chunk changed')
ShaderChunk.shadowmap_pars_fragment = chunk.slice(0, from) + `${start}

			vec2 texelSize = vec2( 1.0 ) / shadowMapSize;
			vec2 o = texelSize * shadowRadius * 0.75;
			shadow = (
				texture2DCompare( shadowMap, shadowCoord.xy, shadowCoord.z ) * 2.0 +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2(  o.x,  o.y * 0.5 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( -o.x, -o.y * 0.5 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( -o.x * 0.5,  o.y ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2(  o.x * 0.5, -o.y ), shadowCoord.z )
			) * ( 1.0 / 6.0 );

		` + chunk.slice(to)
