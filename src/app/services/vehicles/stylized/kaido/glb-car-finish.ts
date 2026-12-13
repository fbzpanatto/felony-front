import * as THREE from 'three';

export const CAR_DETAIL_SIZE = 1024;

export function prepareCarFinish(material: THREE.MeshStandardMaterial): void {
  if (material.map) material.map.anisotropy = Math.max(material.map.anisotropy, 4);
  const physical = material instanceof THREE.MeshPhysicalMaterial ? material : undefined;
  const maps = [material.roughnessMap, material.metalnessMap, physical?.clearcoatMap, physical?.specularIntensityMap];
  for (const map of maps) {
    if (!map) continue;
    map.anisotropy = Math.max(map.anisotropy, 4);
    const image = map.image as CanvasImageSource & { width: number; height: number };
    const scale = CAR_DETAIL_SIZE / Math.max(image.width, image.height);
    if (scale >= 1) continue;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    map.image = canvas;
    map.needsUpdate = true;
  }
}
