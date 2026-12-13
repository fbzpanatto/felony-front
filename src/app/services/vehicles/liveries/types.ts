import * as THREE from 'three';

/** Tudo o que a fábrica precisa para vestir os veículos, num único bundle. */
export interface LiveryTextures {
  tofuDecalMat: THREE.MeshStandardMaterial;
  shogunDecalMat: THREE.MeshStandardMaterial;
  busLiveryMats: THREE.MeshStandardMaterial[];
}
