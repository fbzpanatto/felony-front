import * as THREE from 'three';

/** Par de decalques espelhados (esquerda/direita). */
export interface SideDecalPair {
  L: THREE.MeshStandardMaterial;
  R: THREE.MeshStandardMaterial;
}

/** Tudo o que a fábrica precisa para vestir os veículos, num único bundle. */
export interface LiveryTextures {
  tofuDecalMat: THREE.MeshStandardMaterial;
  shogunDecalMat: THREE.MeshStandardMaterial;
  busLiveryMats: THREE.MeshStandardMaterial[];
  bope: SideDecalPair;
}
