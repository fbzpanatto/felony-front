import { CONFIG } from '../../models/constants';
import { Vehicle } from '../../models/vehicle';
import { WaveHeat } from './wave-heat';

describe('Organic City reverse escape', () => {
  const dt = 1 / 60;
  const controls = { throttle: 0, brake: 1, reverseThrottle: 1, steer: 0, handbrake: false };

  function pursuit(player: Vehicle, pinned = false) {
    const gameOver = jasmine.createSpy('gameOver');
    const host = { player, state: 'PLAYING' as const, onFoot: false, stealthMode: false,
      elapsed: 0, footY: 0, footVel: player.vel, gameOver };
    const waves = new WaveHeat(host, {} as never, {} as never, { addPopupOverlay: () => {} } as never,
      {} as never, { playerPinned: () => pinned, bustPressure: () => 2 } as never,
      { streetWorld: {} } as never, {} as never);
    waves.heat = 1;
    return { waves, gameOver };
  }

  for (const model of ['sedan', 'kaido', 'bavarian', 'bus'] as const) {
    it('lets the stock ' + model + ' reverse away from two nearby units', () => {
      const car = new Vehicle('player', model, 0);
      const { waves, gameOver } = pursuit(car);
      let peak = 0;
      for (let frame = 0; frame < 180; frame++) {
        car.step(dt, controls, true);
        waves.updateBusted(dt, car.pos.x, car.pos.y);
        peak = Math.max(peak, waves.busted);
      }
      expect(car.speed).toBeLessThan(-CONFIG.BUSTED_SPEED);
      expect(peak).toBeGreaterThan(0);
      expect(waves.busted).toBeLessThan(peak);
      expect(gameOver).not.toHaveBeenCalled();
    });
  }

  it('drains the meter when a bus backs away at maneuvering speed', () => {
    const bus = new Vehicle('player', 'bus', 0);
    const { waves } = pursuit(bus);
    bus.speed = -3.2;
    bus.vel.set(0, bus.speed);
    waves.busted = 70;
    waves.updateBusted(dt, 0, 0);
    expect(waves.busted).toBeLessThan(70);
  });

  it('still arrests a driver backing against a wall or physically pinned', () => {
    for (const pinned of [false, true]) {
      const car = new Vehicle('player', 'sedan', 0);
      car.speed = -8;
      car.vel.set(0, pinned ? -8 : 0);
      const { waves, gameOver } = pursuit(car, pinned);
      for (let frame = 0; frame < 120 && !gameOver.calls.any(); frame++) waves.updateBusted(dt, 0, 0);
      expect(gameOver).toHaveBeenCalledOnceWith('PRESO PELA POLÍCIA');
    }
  });
});
