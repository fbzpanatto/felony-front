import type { BufferGeometry } from 'three';
import { CONFIG } from '../../models/constants';
import type { DeckSample } from '../../models/world-bridges';
import { railCellKey } from '../places/real-road/road-rails';
import { RoadSurfaceIndex } from '../places/real-road/road-surface-index';

export class RiverContact {
  private readonly cells = new Map<number,RoadSurfaceIndex>();

  *attach(i: number, j: number, geometry: BufferGeometry) {
    const surface = new RoadSurfaceIndex(geometry.getAttribute('position'),geometry.index!);
    yield* surface.build(() => true);
    const key = railCellKey(i,j);
    this.cells.set(key,surface);
    const release = () => {
      if (this.cells.get(key) === surface) this.cells.delete(key);
      geometry.removeEventListener('dispose',release);
    };
    geometry.addEventListener('dispose',release);
  }

  sample(x: number, z: number, out: DeckSample, onDeck: boolean): boolean {
    if (!onDeck || !this.cells.size) return onDeck;
    const i = Math.round(x/CONFIG.CHUNK), j = Math.round(z/CONFIG.CHUNK);
    const surface = this.cells.get(railCellKey(i,j));
    if (!surface) return onDeck;
    const height = surface.localHeight(x-i*CONFIG.CHUNK,z-j*CONFIG.CHUNK);
    if (Number.isFinite(height)) out.y = height;
    return true;
  }
}
