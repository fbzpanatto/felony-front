import { bankSoilWeight, RAIL_OFFSET, type RealRoad } from './places/real-road/real-road';
import type { GutterProbe } from '../models/gutter';
import type { WheelFinish } from '../models/vehicle-physics';
import { Ground, tyreSurface } from './challenges/tyre-grip';
import { gutterHeight } from './graphics/gutter-height';

const finishes: Record<WheelFinish, Ground> = {
  asphalt: Ground.Asphalt, paving: Ground.Paved, grass: Ground.Grass, soil: Ground.Soil,
  gravel: Ground.Gravel, paint: Ground.Paint, kerb: Ground.Kerb, runoff: Ground.Runoff,
};

export class TerrainPhysics {
  readonly material = tyreSurface;

  ground(finish: WheelFinish): Ground { return finishes[finish]; }

  pavement(height: number, finish: Ground, x: number, z: number, probe?: GutterProbe, relief = true) {
    const y = gutterHeight(height, x, z, probe);
    return { height: y, relief, support: y - height, finish: y < height ? Ground.Asphalt : finish };
  }

  road(offset: number, radius: number, paved: boolean, patch = 0, verge = Ground.Grass): Ground {
    return offset + patch > radius ? verge : paved ? Ground.Asphalt : Ground.Gravel;
  }

  roadside(road: RealRoad, near: ReturnType<RealRoad['surfaceSample']>, x: number, z: number): WheelFinish {
    const clearance = near.offset - near.radius;
    if (clearance <= 0) return 'asphalt';
    if (clearance <= RAIL_OFFSET) return near.structure === 'road' ? 'soil' : 'paving';
    if (near.structure !== 'road' || clearance > 16) return 'grass';
    const fill = road.terrainHeight(x,z,near) - road.heightAt(x,z);
    return bankSoilWeight(x,z,clearance,fill) >= .5 ? 'soil' : 'grass';
  }

  effects(finish: Ground, height: number) {
    const { loose, dust } = this.material(finish);
    return { y: height, grass: loose, dust };
  }
}

export const defaultTerrain = new TerrainPhysics();
