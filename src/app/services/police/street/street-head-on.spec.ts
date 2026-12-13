import { CONFIG } from '../../../models/constants';
import { Vehicle } from '../../../models/vehicle';
import { inSpawnCone, isHeadOn } from './street-head-on';

function pair(copZ: number, copAngle: number, copSpeed: number): { cop: Vehicle; player: Vehicle } {
  const player = new Vehicle('player', 'sedan', 0, {});
  const cop = new Vehicle('police', 'interceptor', 0, {});
  player.angle = 0;
  player.vel.set(0, 20);
  cop.pos.set(0, copZ);
  cop.angle = copAngle;
  cop.vel.set(Math.sin(copAngle) * copSpeed, Math.cos(copAngle) * copSpeed);
  return { cop, player };
}

describe('street head-on', () => {
  it('flags a cop ahead, facing the player and closing', () => {
    const { cop, player } = pair(80, Math.PI, 20);
    expect(isHeadOn(cop, player)).toBeTrue();
  });

  it('ignores a cop behind the player', () => {
    const { cop, player } = pair(-80, 0, 20);
    expect(isHeadOn(cop, player)).toBeFalse();
  });

  it('ignores a cop ahead that drives away', () => {
    const { cop, player } = pair(80, 0, 40);
    expect(isHeadOn(cop, player)).toBeFalse();
  });

  it('ignores a cop beyond the range', () => {
    const { cop, player } = pair(CONFIG.COP_HEADON_RANGE + 10, Math.PI, 20);
    expect(isHeadOn(cop, player)).toBeFalse();
  });

  it('tests the spawn cone against the heading', () => {
    expect(inSpawnCone(0, 100, 0, 0, 0, 1)).toBeTrue();
    expect(inSpawnCone(0, -100, 0, 0, 0, 1)).toBeFalse();
    expect(inSpawnCone(100, 0, 0, 0, 0, 1)).toBeFalse();
  });
});
