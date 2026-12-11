import * as THREE from 'three';
import { pilotNightUniforms } from './pilot-night';

export const CINEMA_POSTERS = 'cinemaPosters';
export const CINEMA_POSTER_ASSET = 'assets/facades/cinema/film-posters.webp';
export const CINEMA_ATLAS = { width: 3200, height: 1232, columns: 10, billboardWidth: 320, billboardHeight: 104, posterWidth: 176, posterHeight: 192, films: 100 } as const;

export function cinemaPosterMaterial(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ emissive: 0xffffff, roughness: 0.94 });
  const { height, columns, billboardHeight, posterHeight } = CINEMA_ATLAS;
  material.onBeforeCompile = (shader) => {
    shader.uniforms['uCinemaStreet'] = pilotNightUniforms.uStreet;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uCinemaStreet;')
      .replace('#include <emissivemap_fragment>', /* glsl */`#include <emissivemap_fragment>
float posterLight = 0.28;
float posterY = vEmissiveMapUv.y * ${height.toFixed(1)} - ${posterHeight.toFixed(1)};
if ( posterY > 0.0 ) {
  vec2 panel = fract( vec2( vEmissiveMapUv.x * ${columns.toFixed(1)}, posterY / ${billboardHeight.toFixed(1)} ) );
  float night = smoothstep( 0.02, 0.82, uCinemaStreet );
  vec2 cone = vec2( ( panel.x - 0.5 ) / mix( 0.24, 0.43, panel.y ), ( panel.y - 0.28 ) * 1.05 );
  float spot = 1.0 - smoothstep( 0.15, 1.0, length( cone ) );
  posterLight = mix( posterLight, 0.14 + 0.84 * spot, night );
  totalEmissiveRadiance *= mix( vec3( 1.0 ), vec3( 1.0, 0.92, 0.74 ), night * spot * 0.65 );
}
totalEmissiveRadiance *= posterLight;`);
  };
  material.customProgramCacheKey = () => 'cinema-poster-floodlight';
  return material;
}
