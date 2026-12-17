import { escalationFor } from '../../models/escalation';
import { Vehicle } from '../../models/vehicle';
import { GameStateService } from '../game-state.service';
import { novaCarteira } from './wallet';
import { WaveHeat } from './wave-heat';

describe('red-light pursuit', () => {
  function setup() {
    const player = new Vehicle('player', 'sedan', 0);
    player.speed = 3;
    const host = { player, state: 'PLAYING' as const, onFoot: false, stealthMode: false,
      elapsed: 0, footY: 0, footVel: player.vel, gameOver: () => undefined };
    const state = new GameStateService();
    const wallet = novaCarteira();
    const crossedRed = jasmine.createSpy('crossedRed').and.returnValue(true);
    const report = jasmine.createSpy('report');
    const enqueue = jasmine.createSpy('enqueue');
    const waves = new WaveHeat(host, wallet, state,
      { addPopupOverlay: () => undefined, addShake: () => undefined } as never,
      { blip: () => undefined } as never, { report, escalation: escalationFor(1) } as never,
      { streetWorld: { signals: { crossedRed } } } as never, { enfileirar: enqueue } as never);
    const cross = (count: number) => {
      for (let i = 0; i < count; i++) waves.checkRedLight(12, 34);
    };
    return { player, waves, state, wallet, crossedRed, report, enqueue, cross };
  }

  it('resumes pursuit below one star only on sight', () => {
    const { waves } = setup();
    const police = waves['police'];
    police.seesPlayer = () => false;
    police.hasContact = () => true;
    waves.heat = 0.4;
    waves.updateEvasion(0.1, 0, 0, false);
    expect(waves.heat).toBe(0.4);
    police.seesPlayer = () => true;
    waves.updateEvasion(0.1, 0, 0, false);
    expect(waves.heat).toBe(1);
  });

  it('reports dev pursuits without paying for activation or escape', () => {
    const { waves, wallet, report, enqueue } = setup();
    waves.unseen = 10;
    waves.busted = 90;
    waves.devSetWanted(5, 12, 34);
    expect(report).toHaveBeenCalledOnceWith(12, 34);
    expect(waves.heat).toBe(5);
    expect(waves.unseen).toBe(0);
    expect(waves.busted).toBe(0);
    waves.updateCooling(5, true);
    waves.completeEvasion('escape');
    expect(wallet.cash).toBe(0);
    expect(enqueue).not.toHaveBeenCalled();
    waves.devSetWanted(3, 1, 2);
    waves.devSetWanted(0, 1, 2);
    expect(waves.heat).toBe(0);
    expect(report).toHaveBeenCalledTimes(2);
  });

  it('keeps wanted consequences but awards nothing in a stolen cruiser', () => {
    const { player, waves, wallet, enqueue, cross } = setup();
    player.temporaryPolice = true;
    cross(5);
    expect(waves.heat).toBe(2);
    waves.addWaveProgress(150, 0, 0);
    waves.updateCooling(1, true);
    expect(waves.waveProgress).toBe(0);
    expect(waves.pursuitTime).toBe(0);
    waves.pursuitTime = 90;
    waves.completeEvasion('escape');
    expect(wallet.cash).toBe(0);
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('starts at two stars on the fifth red and pays the existing reward once', () => {
    const { waves, state, wallet, crossedRed, report, enqueue, cross } = setup();
    cross(4);
    crossedRed.and.returnValue(false);
    cross(2);
    expect(waves.heat).toBe(0);
    expect(report).not.toHaveBeenCalled();

    crossedRed.and.returnValue(true);
    cross(1);
    waves.updateCooling(1 / 60, false);
    cross(5);
    expect(waves.heat).toBe(2);
    expect(report).toHaveBeenCalledOnceWith(12, 34);
    expect(state.provokeSeq()).toBe(1);
    expect(state.provokeAmount()).toBe(25);
    expect(wallet.cash).toBe(25);
    expect(enqueue).toHaveBeenCalledOnceWith({ type: 'provoke', amount: 25 });
  });

  it('shows the pursuit again during the reward cooldown and resets the count on a new run', () => {
    const { waves, state, enqueue, cross } = setup();
    cross(5);
    waves.completeEvasion('escape');
    cross(4);
    expect(waves.heat).toBe(0);
    cross(1);
    expect(waves.heat).toBe(2);
    expect(state.provokeSeq()).toBe(2);
    expect(state.provokeAmount()).toBe(0);
    expect(enqueue).toHaveBeenCalledTimes(1);

    waves.completeEvasion('escape');
    cross(4);
    waves.resetForNewRun();
    cross(1);
    expect(waves.heat).toBe(0);
  });
});
