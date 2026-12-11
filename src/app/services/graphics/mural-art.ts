import * as THREE from 'three';

export const MURAL_ART = 'muralArt';
export const MURAL_ASSET = 'assets/facades/murals/empenas.webp';
export const MURAL_GRID = 10;

export function muralMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ roughness: 1, alphaTest: 0.45 });
}
