import * as THREE from 'three';

export const VEHICLE_PAINT = {
  body: { metalness: 0.5, roughness: 0.38 },
  hero: { metalness: 0.55, roughness: 0.3 },
};

export interface BaseMaterials {
  bodyMat: THREE.MeshStandardMaterial;
  paintMat: THREE.MeshPhysicalMaterial;
  glassMat: THREE.MeshPhysicalMaterial;
  lampMatHead: THREE.MeshStandardMaterial;
  lampMatTail: THREE.MeshStandardMaterial;
  lampMatBrake: THREE.MeshBasicMaterial;
  stripeMat: THREE.MeshStandardMaterial;
  lampMatBlinker: THREE.MeshBasicMaterial;
}

export interface LiveryMaterialSet {
  busLiveryMats: THREE.MeshStandardMaterial[];
  tofuDecalMat: THREE.MeshStandardMaterial;
  shogunDecalMat: THREE.MeshStandardMaterial;
  bopeMatL: THREE.MeshStandardMaterial;
  bopeMatR: THREE.MeshStandardMaterial;
}

export function createBaseMaterials(): BaseMaterials {
  const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: VEHICLE_PAINT.body.roughness, metalness: VEHICLE_PAINT.body.metalness, envMapIntensity: 1.0, flatShading: true });
  const paintMat = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    color: 0xffffff,
    metalness: VEHICLE_PAINT.hero.metalness,
    roughness: VEHICLE_PAINT.hero.roughness,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.6,
    flatShading: true,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    vertexColors: true,
    metalness: 0.0,
    roughness: 0.25,
    transparent: false,
    side: THREE.DoubleSide,
    clearcoat: 1.0,
    clearcoatRoughness: 0.15,
    envMapIntensity: 1.0,
    flatShading: true,
  });
  const lampMatHead = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffcc, emissiveIntensity: 1.5, roughness: 0.2, metalness: 0.1, flatShading: true });
  const lampMatTail = new THREE.MeshStandardMaterial({ color: 0xff0000, emissive: 0xff1111, emissiveIntensity: 1.5, roughness: 0.2, metalness: 0.1, flatShading: true });
  const lampMatBrake = new THREE.MeshBasicMaterial({ color: 0xff2b2b });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0x1f57d6, roughness: 0.45, metalness: 0.15, envMapIntensity: 0.6, flatShading: true });
  const lampMatBlinker = new THREE.MeshBasicMaterial({ color: 0xff8a00 });
  return { bodyMat, paintMat, glassMat, lampMatHead, lampMatTail, lampMatBrake, stripeMat, lampMatBlinker };
}

export function applyNight(
  lampMatHead: THREE.MeshStandardMaterial | undefined,
  lampMatTail: THREE.MeshStandardMaterial | undefined,
  headlampsOn: boolean,
): void {
  if (!lampMatHead || !lampMatTail) return;
  if (headlampsOn) {
    lampMatHead.emissive.setHex(0xffffff);
    lampMatHead.emissiveIntensity = 2.5;
    lampMatTail.emissive.setHex(0xff2b2b);
    lampMatTail.emissiveIntensity = 2.0;
    return;
  }
  lampMatHead.emissive.setHex(0xffffcc);
  lampMatHead.emissiveIntensity = 0.0;
  lampMatTail.emissive.setHex(0xff1111);
  lampMatTail.emissiveIntensity = 0.0;
}

function killMat(m?: THREE.Material): void {
  if (!m) return;
  const anyM = m as THREE.MeshStandardMaterial;
  anyM.map?.dispose();
  m.dispose();
}

export function disposeLiveryMaterials(set: LiveryMaterialSet): void {
  set.busLiveryMats.forEach(killMat);
  killMat(set.tofuDecalMat);
  killMat(set.shogunDecalMat);
  killMat(set.bopeMatL);  killMat(set.bopeMatR);
}
