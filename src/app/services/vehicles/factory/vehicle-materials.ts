import * as THREE from 'three';

export interface BaseMaterials {
  lampMatHead: THREE.MeshStandardMaterial;
  lampMatTail: THREE.MeshStandardMaterial;
  lampMatBrake: THREE.MeshBasicMaterial;
  lampMatBlinker: THREE.MeshBasicMaterial;
  sirenBMat: THREE.MeshBasicMaterial;
}

export function createBaseMaterials(): BaseMaterials {
  const lampMatHead = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffcc, emissiveIntensity: 1.5, roughness: 0.2, metalness: 0.1, flatShading: true });
  const lampMatTail = new THREE.MeshStandardMaterial({ color: 0xff0000, emissive: 0xff1111, emissiveIntensity: 1.5, roughness: 0.2, metalness: 0.1, flatShading: true });
  const lampMatBrake = new THREE.MeshBasicMaterial({ color: 0xff2b2b });
  const lampMatBlinker = new THREE.MeshBasicMaterial({ color: 0xff8a00 });
  const sirenBMat = new THREE.MeshBasicMaterial({ color: 0x2f6bff });
  return { lampMatHead, lampMatTail, lampMatBrake, lampMatBlinker, sirenBMat };
}

export function applyNight(
  lampMatHead: THREE.MeshStandardMaterial | undefined,
  lampMatTail: THREE.MeshStandardMaterial | undefined,
  headlampsOn: boolean,
  level = 1,
): void {
  if (!lampMatHead || !lampMatTail) return;
  if (headlampsOn) {
    lampMatHead.emissive.setHex(0xffffff);
    lampMatHead.emissiveIntensity = 2.5 * level;
    lampMatTail.emissive.setHex(0xff2b2b);
    lampMatTail.emissiveIntensity = 2.0 * level;
    return;
  }
  lampMatHead.emissive.setHex(0xffffcc);
  lampMatHead.emissiveIntensity = 0.0;
  lampMatTail.emissive.setHex(0xff1111);
  lampMatTail.emissiveIntensity = 0.0;
}
