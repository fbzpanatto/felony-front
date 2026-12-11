import { Vehicle } from '../../models/vehicle';
import { RunTelemetry } from './run-telemetry';

describe('run telemetry', () => {
  function setup() {
    const player = new Vehicle('player', 'sedan', 0, { instanceId: 'owned-car' });
    player.pos.set(500, 700);
    const host = { player, state: 'PLAYING', onFoot: false };
    const tick = jasmine.createSpy('tick');
    const updateProgress = jasmine.createSpy('updateProgress');
    const telemetry = new RunTelemetry(host, { actorX: () => 20, actorZ: () => 30 }, { updateProgress }, { tick });
    return { host, tick, updateProgress, telemetry };
  }

  it('preserves normal driving, on-foot coordinates and paused behavior', () => {
    const s = setup(), result = jasmine.createSpy('result');
    s.telemetry.tick(0.1, result);
    expect(s.updateProgress).toHaveBeenCalledOnceWith(500, 700);
    expect(s.tick).toHaveBeenCalledWith(0.1, 500, 700, 'owned-car', 'sedan', false, result, false);
    s.host.onFoot = true;
    s.telemetry.tick(0.1, result);
    expect(s.tick).toHaveBeenCalledWith(0.1, 20, 30, null, null, true, result);
    s.host.state = 'MENU';
    s.telemetry.tick(0.1, result);
    expect(s.tick.calls.count()).toBe(2);
  });

  it('excludes police cars from missions and vehicle credit', () => {
    const s = setup(), result = jasmine.createSpy('result');
    s.host.player.temporaryPolice = true;
    s.telemetry.tick(0.1, result);
    expect(s.updateProgress).not.toHaveBeenCalled();
    expect(s.tick).toHaveBeenCalledOnceWith(0.1, 500, 700, null, null, false, result, true);
  });
});
