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

const MAPS = {
  uConcreteAlbedo: 'concrete-albedo.webp',
  uConcreteNormal: 'concrete-normal.png',
  uTrimAlbedo: 'trim-albedo.webp',
  uTrimNormal: 'trim-normal.png',
  uSlateAlbedo: 'slate-albedo.webp',
  uSlateNormal: 'slate-normal.png',
} as const;

/** `facadeMaps=0` keeps the procedural walls, for side-by-side comparison. */
export const FACADE_MAPS: boolean = typeof localStorage === 'undefined' || localStorage.getItem('facadeMaps') !== '0';

let loading: Promise<void> | undefined;

export function loadFacadeSurface(anisotropy: number, base: string = 'assets/facades/'): Promise<void> {
  if (!FACADE_MAPS) return Promise.resolve();
  const loader = new THREE.TextureLoader();
  return loading ??= Promise.all((Object.keys(MAPS) as (keyof typeof MAPS)[]).map(async (uniform) => {
    const texture = await loader.loadAsync(base + MAPS[uniform]);
    // Data maps: colour detail is already linear, normals and roughness are not colours.
    texture.colorSpace = THREE.NoColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.anisotropy = Math.max(1, anisotropy);
    texture.needsUpdate = true;
    facadeSurfaceUniforms[uniform].value = texture;
  })).then(() => {
    facadeSurfaceUniforms.uFacadeReady.value = 1;
  }).catch(reason => console.warn('[facade-surface] keeping the procedural walls', reason));
}
