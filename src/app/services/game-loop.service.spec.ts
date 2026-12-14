import { GameLoopService } from './game-loop.service';

describe('GameLoopService dev teleport', () => {
  const host = { devTools: false } as unknown as GameLoopService;

  it('refuses outside dev tools', async () => {
    expect(GameLoopService.prototype.devTeleport.call(host, 0, 0)).toBeFalse();
    expect(await GameLoopService.prototype.devTeleportSp070.call(host, 'exit')).toBeFalse();
  });
});
