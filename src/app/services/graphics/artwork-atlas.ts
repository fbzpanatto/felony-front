import * as THREE from 'three';
import { loadingFrame } from '../game/loading-frame';

const artworkDemand = new WeakMap<THREE.Material, () => void>();

export function artworkAtlasDemand(material: THREE.Material): (() => void) | undefined {
  return artworkDemand.get(material);
}

async function decodeAtlas(image: HTMLImageElement): Promise<HTMLImageElement | ImageBitmap> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(image, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    } catch {
      // Fall back to the browser's standard image decoder.
    }
  }
  await image.decode();
  return image;
}

export function createArtworkAtlasLoader(renderer: THREE.WebGLRenderer) {
  const anisotropy = renderer.capabilities.getMaxAnisotropy();
  let uploads = Promise.resolve();

  return (material: THREE.MeshStandardMaterial, url: string, emissive = false): void => {
    const atlas = new THREE.Texture();
    atlas.name = url;
    atlas.colorSpace = THREE.SRGBColorSpace;
    atlas.anisotropy = anisotropy;
    material.map = atlas;
    if (emissive) material.emissiveMap = atlas;
    material.visible = false;

    let requested = false;
    artworkDemand.set(material, () => {
      if (requested) return;
      requested = true;
      artworkDemand.delete(material);

      new THREE.ImageLoader().load(url, image => {
        void decodeAtlas(image).then(decoded => {
          uploads = uploads.then(loadingFrame).then(() => {
            atlas.image = decoded;
            atlas.flipY = decoded === image;
            atlas.needsUpdate = true;
            try {
              renderer.initTexture(atlas);
            } catch (error) {
              console.warn('[GraphicsService] Falha ao preparar textura de arte:', url, error);
            }
            material.visible = true;
          });
        }).catch(error => {
          console.warn('[GraphicsService] Falha ao decodificar textura de arte:', url, error);
        });
      }, undefined, error => {
        console.warn('[GraphicsService] Falha ao carregar textura de arte:', url, error);
      });
    });
  };
}
