import { Vehicle } from '../../models/vehicle';
import { GameStateService } from '../game-state.service';
import { Economy } from './economy';
import { novaCarteira } from './wallet';
import { ServiceZones } from './zones';

describe('temporary cruiser', () => {
  it('forgets outstanding bonuses, rejects repairs and resumes earnings in a civilian car', () => {
    const player = new Vehicle('player', 'interceptor', 0);
    player.temporaryPolice = true;
    player.hp = 5;
    player.flatTires = 1;
    player.sinceHit = 100;
    player.drifting = true;
    player.speed = 60;
    player.lateral = 10;
    player.vel.set(0, 60);
    const wallet = novaCarteira();
    const state = new GameStateService();
    const host = { player, onFoot: false, stealthMode: false, reconciliarCarteira: () => undefined };
    const waves = { wave: 1, addWaveProgress: jasmine.createSpy('wave') };
    const runs = { enfileirar: jasmine.createSpy('event') };
    const economy = new Economy(host, wallet, waves as never, state, {} as never,
      { streetWorld: null, isOnRoad: () => true } as never, {} as never,
      runs as never, {} as never, {} as never, {} as never);
    economy.wrongWayCashGained = 12;
    economy['bonuses'].driftCashGained = 15;
    economy.updateWrongWay(2, 0, 0);
    economy.updateDrift(2, 0, 0);
    expect(economy.updateHighSpeed(2, 0, 0)).toBeFalse();
    expect(state.driftCash()).toBe(0);
    expect(wallet.cash).toBe(0);
    expect(waves.addWaveProgress).not.toHaveBeenCalled();
    expect(runs.enfileirar).not.toHaveBeenCalled();
    const zones = new ServiceZones(host, wallet, economy, waves as never, {} as never, {} as never, () => undefined);
    zones.passiveRepair(5, false);
    zones.apply({ type: 'repair' } as never, 5, 0, 0);
    expect(player.hp).toBe(5);
    expect(player.flatTires).toBe(1);
    host.player = new Vehicle('player', 'sedan', 0);
    economy.updateDrift(1, 0, 0);
    expect(wallet.cash).toBe(0);
    host.player.vel.set(0, 60);
    expect(economy.updateHighSpeed(1, 0, 0)).toBeTrue();
    expect(wallet.cash).toBeGreaterThan(0);
  });
});
