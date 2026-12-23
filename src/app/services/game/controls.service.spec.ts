import { ControlsService } from './controls.service';

describe('ControlsService', () => {
  beforeEach(() => localStorage.removeItem('game_controls'));
  afterEach(() => localStorage.removeItem('game_controls'));

  it('swaps a rebound key and frees the old default', () => {
    const controls = new ControlsService();
    expect(controls.translate('KeyW')).toBe('KeyW');
    controls.rebind('throttle', 'KeyI');
    expect(controls.translate('KeyI')).toBe('KeyW');
    expect(controls.translate('KeyW')).toBe('');
    controls.rebind('throttle', 'KeyE');
    expect(controls.bindings().foot).toBe('KeyI');
    expect(controls.translate('KeyI')).toBe('KeyE');
    controls.rebind('horn', 'Escape');
    expect(controls.bindings().horn).toBe('KeyH');
    controls.resetDefaults();
    expect(controls.translate('KeyE')).toBe('KeyE');
    expect(new ControlsService().bindings().throttle).toBe('KeyW');
  });
});
