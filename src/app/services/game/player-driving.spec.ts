import { CONFIG } from '../../models/constants';
import { Vehicle } from '../../models/vehicle';
import { GameStateService } from '../game-state.service';
import { HandbrakeLatch } from './handbrake-latch';
import { PlayerDriving } from './player-driving';

describe('Keyboard throttle', () => {
  let gameState: GameStateService;
  let driving: PlayerDriving;
  let keys: Record<string, boolean>;

  beforeEach(() => {
    const preferences = new Map<string, string>();
    spyOn(Storage.prototype, 'getItem').and.callFake(key => preferences.get(key) ?? null);
    spyOn(Storage.prototype, 'setItem').and.callFake((key, value) => preferences.set(key, value));
    gameState = new GameStateService();
    keys = {};
    driving = Object.create(PlayerDriving.prototype) as PlayerDriving;
    Object.assign(driving, {
      host: { state: 'PLAYING', onFoot: false, keys },
      gameState,
      handbrake: new HandbrakeLatch(),
      input: { throttle: 0, brake: 0, steer: 0, handbrake: false },
    });
    driving.reset();
  });

  const setThrottle = (key: 'linearity' | 'saturation', value: number): void => {
    const next = { ...gameState.keyboardThrottle(), [key]: value };
    (gameState as { keyboardThrottle: () => typeof next }).keyboardThrottle = () => next;
  };

  it('defaults to the base ramp', () => {
    keys['KeyW'] = true;
    driving.readInput(CONFIG.THROTTLE_BASE_LINEARITY / 200);
    expect(driving.input.throttle).toBeCloseTo(0.5);
    driving.readInput(CONFIG.THROTTLE_BASE_LINEARITY / 200);
    expect(driving.input.throttle).toBe(1);
  });

  it('ramps up to the saturation limit and starts over after release', () => {
    setThrottle('linearity', 100);
    setThrottle('saturation', 60);

    keys['KeyW'] = true;
    driving.readInput(0.25);
    expect(driving.input.throttle).toBeCloseTo(0.15);
    for (let i = 0; i < 4; i++) driving.readInput(0.25);
    expect(driving.input.throttle).toBe(0.6);

    keys['KeyW'] = false;
    driving.readInput(CONFIG.FIXED_DT);
    expect(driving.input.throttle).toBe(0);
    keys['ArrowUp'] = true;
    driving.readInput(0.25);
    expect(driving.input.throttle).toBeCloseTo(0.15);
  });

  it('delivers proportional acceleration to the vehicle physics', () => {
    const full = new Vehicle('player', 'sedan', 0);
    const partial = new Vehicle('player', 'sedan', 0);
    keys['KeyW'] = true;
    driving.readInput(1);
    full.step(CONFIG.FIXED_DT, driving.input, true);

    setThrottle('saturation', 40);
    driving.readInput(1);
    partial.step(CONFIG.FIXED_DT, driving.input, true);
    expect(full.speed).toBeGreaterThan(0);
    expect(partial.speed).toBeCloseTo(full.speed * 0.4, 10);
  });
});
