import * as THREE from 'three';

/** Shared by the solid lawn batches and their wavy, world-aligned edge. */
export const lawnSurfaceUniforms = {
  uLawnMap: { value: null as THREE.Texture | null },
  uLawnMapReady: { value: 0 },
};

let loading: Promise<void> | undefined;

export function loadLawnSurface(anisotropy: number): Promise<void> {
  return loading ??= new THREE.TextureLoader().loadAsync('assets/grass/grass-color.png').then(texture => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.anisotropy = Math.max(1, anisotropy);
    texture.needsUpdate = true;
    lawnSurfaceUniforms.uLawnMap.value = texture;
    lawnSurfaceUniforms.uLawnMapReady.value = 1;
  }).catch(reason => console.warn('[grass-bake] keeping the smooth procedural lawn', reason));
}
