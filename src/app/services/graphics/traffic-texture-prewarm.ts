import * as THREE from 'three';
import type { VehicleType } from '../../models/types';
import type { Vehicle } from '../../models/vehicle';
import { loadingFrame } from '../game/loading-frame';

const PREWARM_TYPES: ReadonlySet<VehicleType> = new Set(['hatch', 'van', 'escort', 'pickup', 'semi', 'interceptor']);
const TEXTURE_BUDGET = 64 * 1024 * 1024;

type TextureRenderer = Pick<THREE.WebGLRenderer, 'capabilities' | 'properties' | 'getContext' | 'initTexture'>;
type TrafficVehicle = Pick<Vehicle, 'type' | 'mesh'>;

function estimatedBytes(texture: THREE.Texture, maxSize: number): number {
  const image = texture.image as { width: number; height: number; complete?: boolean } | null | undefined;
  if (!image || image.complete === false || texture.version === 0 || !texture.source.dataReady) return 0;
  if (texture.isRenderTargetTexture || texture instanceof THREE.DataTexture || texture instanceof THREE.CompressedTexture) return 0;
  if (texture.format !== THREE.RGBAFormat || texture.type !== THREE.UnsignedByteType || texture.internalFormat || texture.mipmaps.length) return 0;
  let { width, height } = image;
  if (!Number.isInteger(width) || !Number.isInteger(height)) return 0;
  if (width < 2048 || height < 2048 || width > maxSize || height > maxSize) return 0;

  let bytes = width * height * 4;
  while (texture.generateMipmaps && (width > 1 || height > 1)) {
    width = Math.max(1, Math.floor(width / 2));
    height = Math.max(1, Math.floor(height / 2));
    bytes += width * height * 4;
  }
  return bytes;
}

export class TrafficTexturePrewarm {
  private remaining = TEXTURE_BUDGET;

  async upload(renderer: TextureRenderer, vehicles: readonly TrafficVehicle[], stillLoading: () => boolean): Promise<void> {
    const selected = vehicles.filter(vehicle => PREWARM_TYPES.has(vehicle.type));
    if (!selected.length || this.remaining < 2048 * 2048 * 4) return;

    await loadingFrame();
    const context = renderer.getContext();
    if (!stillLoading() || context.isContextLost()) return;

    const candidates = new Set<THREE.Texture>();
    for (const vehicle of selected) {
      vehicle.mesh?.traverse(object => {
        if (!(object instanceof THREE.Mesh)) return;
        for (const material of [object.material].flat()) {
          if (!(material instanceof THREE.MeshStandardMaterial) || !material.visible) continue;
          if (material.map) candidates.add(material.map);
          if (material.roughnessMap) candidates.add(material.roughnessMap);
        }
      });
    }

    for (const texture of candidates) {
      const bytes = estimatedBytes(texture, renderer.capabilities.maxTextureSize);
      if (!bytes || bytes > this.remaining) continue;
      const properties = renderer.properties.get(texture) as { __webglTexture?: WebGLTexture };
      if (properties.__webglTexture) continue;
      this.remaining -= bytes;
      try {
        renderer.initTexture(texture);
      } catch (error) {
        console.warn('[TrafficTexturePrewarm] Falha no pré-upload:', error);
        return;
      }
      if (this.remaining < 2048 * 2048 * 4) return;
      await loadingFrame();
      if (!stillLoading() || context.isContextLost()) return;
    }
  }
}
