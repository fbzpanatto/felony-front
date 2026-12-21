import * as THREE from 'three';
import type { Vehicle } from '../../models/vehicle';
import { loadingFrame } from '../game/loading-frame';

type TextureRenderer = Pick<THREE.WebGLRenderer, 'capabilities' | 'properties' | 'getContext' | 'initTexture'>;
type TrafficVehicle = Pick<Vehicle, 'mesh'>;

function uploadable(texture: THREE.Texture, maxSize: number): boolean {
  const image = texture.image as { width: number; height: number; complete?: boolean } | null | undefined;
  if (!image || image.complete === false || texture.version === 0 || !texture.source.dataReady) return false;
  if (texture.isRenderTargetTexture || texture instanceof THREE.CompressedTexture) return false;
  if (texture.format !== THREE.RGBAFormat || texture.type !== THREE.UnsignedByteType || texture.internalFormat || texture.mipmaps.length) return false;
  const { width, height } = image;
  return Number.isInteger(width) && Number.isInteger(height) && width >= 1024 && height >= 1024 && width <= maxSize && height <= maxSize;
}

export const trafficOverlayMaps = new WeakMap<THREE.Material, THREE.Texture>();

export class TrafficTexturePrewarm {
  async upload(renderer: TextureRenderer, vehicles: readonly TrafficVehicle[] | THREE.Texture, stillLoading: () => boolean): Promise<void> {
    const single = vehicles instanceof THREE.Texture;
    if (!single && !vehicles.length) return;

    if (single && typeof requestIdleCallback === 'function') {
      await new Promise<void>(resolve => requestIdleCallback(() => resolve(), { timeout: 150 }));
    } else await loadingFrame();
    const context = renderer.getContext();
    if (!stillLoading() || context.isContextLost()) return;

    const candidates = new Set<THREE.Texture>();
    if (single) candidates.add(vehicles);
    for (const vehicle of single ? [] : vehicles) {
      vehicle.mesh?.traverse(object => {
        if (!(object instanceof THREE.Mesh)) return;
        for (const material of [object.material].flat()) {
          if (!material.visible) continue;
          const overlay = trafficOverlayMaps.get(material);
          if (overlay) candidates.add(overlay);
          if (material instanceof THREE.MeshStandardMaterial || material instanceof THREE.MeshBasicMaterial) {
            if (material.map) candidates.add(material.map);
          }
          if (material instanceof THREE.MeshStandardMaterial && material.roughnessMap) candidates.add(material.roughnessMap);
        }
      });
    }

    for (const texture of candidates) {
      if (!uploadable(texture, renderer.capabilities.maxTextureSize)) continue;
      const properties = renderer.properties.get(texture) as { __webglTexture?: WebGLTexture };
      if (properties.__webglTexture) continue;
      try {
        renderer.initTexture(texture);
      } catch (error) {
        console.warn('[TrafficTexturePrewarm] Falha no pré-upload:', error);
        return;
      }
      if (single) return;
      await loadingFrame();
      if (!stillLoading() || context.isContextLost()) return;
    }
  }
}
