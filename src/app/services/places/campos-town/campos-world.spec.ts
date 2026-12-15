import { CamposWorld } from './campos-world';
import { CAMPOS_HOME, CAMPOS_SERVICES } from './town-services';
import type { DriveWorld } from '../../city/drive-world';

describe('Campos world', () => {
  it('starts at home with local services and no procedural city source', () => {
    const world: DriveWorld = new CamposWorld();
    expect(world.spawn).toEqual({ x: CAMPOS_HOME.x, z: CAMPOS_HOME.z, angle: CAMPOS_HOME.yaw });
    expect(world.services).toBe(CAMPOS_SERVICES);
    expect(world.source).toBeUndefined();
    expect(world.buildings).toEqual([]);
    expect(world.tiles?.size).toBe(0);
  });
});
