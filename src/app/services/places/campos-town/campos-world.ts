import { pushOutOfClosedTiles } from '../../city/tile-boundary';
import { WORLD_RADIUS_M } from '../../../models/world-descriptor';
import { StreetGroundSet } from '../../city/street-ground';
import { StreetSignalsHub } from '../../city/street-signals-hub';
import type { DriveWorld, StreetTileView } from '../../city/drive-world';
import { DEFAULT_STREET_SEED } from '../../city/world-seed';
import { LaneAtlas } from '../../traffic/street/lane-atlas';
import type { StreetTileLanes } from '../../traffic/street/lane-graph';
import { CAMPOS_HOME, CAMPOS_SERVICES } from './town-services';

export class CamposWorld implements DriveWorld {
  readonly seed = DEFAULT_STREET_SEED;
  readonly pushOut = pushOutOfClosedTiles;
  readonly spawn = { x: CAMPOS_HOME.x, z: CAMPOS_HOME.z, angle: CAMPOS_HOME.yaw };
  readonly services = CAMPOS_SERVICES;
  readonly extent = { minX: -WORLD_RADIUS_M, maxX: WORLD_RADIUS_M, minZ: -WORLD_RADIUS_M, maxZ: WORLD_RADIUS_M };
  readonly ground = new StreetGroundSet();
  readonly lanes = new LaneAtlas();
  readonly signals = new StreetSignalsHub(this.lanes, this.ground);
  readonly tiles = new Map<string, StreetTileView>();
  readonly buildings = [];
  private readonly jobs: Generator<void, void, void>[] = [];

  addPlaceLanes(key: string, lanes: StreetTileLanes): void {
    this.jobs.push(this.lanes.add(key, lanes));
  }

  dropPlaceLanes(key: string): void {
    this.jobs.push(this.lanes.remove(key));
  }

  update(): boolean {
    if (!this.jobs.length) return false;
    const deadline = performance.now() + 3;
    do {
      if (this.jobs[0].next().done) this.jobs.shift();
    } while (this.jobs.length && performance.now() < deadline);
    return this.jobs.length > 0;
  }
}
