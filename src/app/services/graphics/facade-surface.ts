import * as THREE from 'three';

/** Downtown MegaKit wall maps, sampled by the shared wall shader in world space (see `tools/facade-assets`). */
export const facadeSurfaceUniforms = {
  uConcreteAlbedo: { value: null as THREE.Texture | null },
  uConcreteNormal: { value: null as THREE.Texture | null },
  uTrimAlbedo: { value: null as THREE.Texture | null },
  uTrimNormal: { value: null as THREE.Texture | null },
  uSlateAlbedo: { value: null as THREE.Texture | null },
  uSlateNormal: { value: null as THREE.Texture | null },
  uFacadeReady: { value: 0 },
};
