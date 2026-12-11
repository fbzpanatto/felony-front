import * as THREE from 'three';

export const NIGHT_SIGN_COLORS: Readonly<Record<string, number>> = {
  stationWhite: 0xf3f6ff, stationGold: 0xffc634, dinerCoral: 0xff6851, pharmacyGreen: 0x5cff6d,
  shopNeonAmber: 0xffc878, shopNeonCyan: 0x7ee8ef,
};

export const NIGHT_HALO_COLORS: Readonly<Record<string, number>> = {
  dinerHalo: 0xf15038, pharmacyHalo: 0x2df750,
};

export const CENTRAL_OFFICE_LIGHT = 'centralOfficeLight';
export const NIGHT_CITY_BATCHES = new Set(['lightPool', 'lampLens', 'windowGlow', 'nightHalo', 'stationPool', CENTRAL_OFFICE_LIGHT]);

export function buildCityNightMaterials(m: Record<string, THREE.Material>, glow: THREE.Texture): void {
  const halo = { map: glow, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false };
  m['lightPool'] = new THREE.MeshBasicMaterial({ ...halo, color: 0xffa562, opacity: 0, side: THREE.DoubleSide, forceSinglePass: true });
  m['stationPool'] = new THREE.MeshBasicMaterial({ ...halo, color: 0xe2eaff, opacity: 0 });
  m['nightHalo'] = new THREE.MeshBasicMaterial({ ...halo, vertexColors: true, opacity: 0 });
  m['nightSign'] = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  m[CENTRAL_OFFICE_LIGHT] = centralOfficeLightMaterial();
}

export function updateCityNightMaterials(m: Record<string, THREE.Material>, street: number): void {
  const power = THREE.MathUtils.smoothstep(street, 0.02, 0.85);
  (m['lightPool'] as THREE.MeshBasicMaterial).opacity = street * 0.62;
  (m['stationPool'] as THREE.MeshBasicMaterial).opacity = power * 0.24;
  (m['nightHalo'] as THREE.MeshBasicMaterial).opacity = power * 0.33;
  (m['nightSign'] as THREE.MeshBasicMaterial).color.setScalar(0.23 + power * 1.42);
}

/** Pilot night levels: `uRooms` is the share of rooms lit (`pilotRooms`), `uStreet` the street light power. */
export const pilotNightUniforms = { uRooms: { value: 0 }, uStreet: { value: 0 } };

export function centralOfficeLightMaterial(): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffbc68, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  mat.onBeforeCompile = shader => {
    shader.uniforms['uStreet'] = pilotNightUniforms.uStreet;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vInteriorLight;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvInteriorLight = uv.x;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vInteriorLight;\nuniform float uStreet;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vInteriorLight * smoothstep( 0.04, 0.72, uStreet );');
  };
  mat.customProgramCacheKey = () => 'central-office-baked-light';
  return mat;
}

/**
 * Pilot `windowLighting` on the city's window glow: each room pane (uv.y = 2, uv.x = its roll) lights
 * when its roll falls under the hour's occupancy, in one of the pilot's four warm room tones; shop
 * interiors (plain uv) brighten with occupancy like the pilot `litShop`.
 */
export function pilotWindowGlow(mat: THREE.MeshBasicMaterial): void {
  mat.color.setHex(0xffffff);
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, pilotNightUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vRoom;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoom = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vRoom;\nuniform float uRooms;\nuniform float uStreet;')
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
if ( vRoom.y > 1.5 ) {
  // Panes are a 0.5 share of the windows, so twice the pilot occupancy keeps its lit fraction.
  if ( vRoom.x >= uRooms * 2.0 ) discard;
  float pick = fract( vRoom.x * 7.31 );
  float paneHeight = clamp( vRoom.y - 2.0, 0.0, 1.0 );
  vec3 lamp = pick < 0.25 ? vec3( 1.0, 0.58, 0.24 ) : pick < 0.5 ? vec3( 1.0, 0.44, 0.16 )
    : pick < 0.75 ? vec3( 0.88, 0.73, 0.50 ) : vec3( 0.72, 0.76, 0.80 );
  vec3 room = mix( vec3( 0.64, 0.52, 0.46 ), vec3( 1.0 ), smoothstep( 0.0, 0.78, paneHeight ) );
  diffuseColor.rgb = lamp * room * mix( 0.64, 1.0, fract( vRoom.x * 13.19 ) );
} else {
  float interior = mix( 0.60, 1.0, smoothstep( 0.05, 0.9, vRoom.y ) );
  diffuseColor.rgb *= vec3( 1.0, 0.50, 0.24 ) * ( 0.30 + 1.20 * max( uRooms, 0.40 * uStreet ) ) * interior;
}`);
  };
  mat.customProgramCacheKey = () => 'pilot-window-glow';
}
