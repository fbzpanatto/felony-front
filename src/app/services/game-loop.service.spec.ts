import { GameLoopService } from './game-loop.service';
import { Vehicle } from '../models/vehicle';
import { CAMPOS_TOP } from '../models/world-descriptor';
import { setPlaceRoad } from './game/place-support';
import { updateVehicleSupport } from './game/vehicle-support';

describe('GameLoopService dev teleport', () => {
  const host = { devTools: false } as unknown as GameLoopService;

  afterEach(() => setPlaceRoad(null));

  it('keeps the summit under the player before the first city update', () => {
    const player = new Vehicle('player', 'sedan', 0);
    player.roadSegS = 20;
    const road = {
      covers: () => true,
      support: (v: Vehicle) => { v.roadY = CAMPOS_TOP.y; },
    };
    const loop = {
      devTools: true, player, city: { roadAt: () => road },
      traffic: { reset: () => {} }, graphics: { updateCamera: () => {} },
    } as unknown as GameLoopService;

    expect(GameLoopService.prototype.devTeleport.call(loop, CAMPOS_TOP.x, CAMPOS_TOP.z)).toBeTrue();
    expect(player.roadSegS).toBe(-1);
    updateVehicleSupport(player);
    expect(player.roadY).toBe(CAMPOS_TOP.y);
  });

  it('refuses outside dev tools', async () => {
    expect(GameLoopService.prototype.devTeleport.call(host, 0, 0)).toBeFalse();
    expect(await GameLoopService.prototype.devTeleportSp070.call(host, 'exit')).toBeFalse();
  });
});
