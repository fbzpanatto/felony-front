import { ControlsService } from './controls.service';

describe('ControlsService', () => {
  beforeEach(() => localStorage.removeItem('game_controls'));
  afterEach(() => localStorage.removeItem('game_controls'));

  it('refuses keys the browser takes while driving', () => {
    const controls = new ControlsService();
    for (const code of ['ControlLeft', 'AltLeft', 'MetaLeft', 'F5']) expect(controls.canBind(code)).toBeFalse();
    expect(controls.canBind('KeyF')).toBeTrue();
  });

  it('maps, moves and clears a mouse button, and names the pad action left without one', () => {
    spyOn(Storage.prototype, 'setItem');
    const controls = new ControlsService();
    controls.resetDefaults();
    controls.rebindMouse('nitro', 2);
    controls.rebindMouse('horn', 2);
    expect(controls.mouseLayout()).toEqual({ 2: 'horn' });
    controls.rebindMouse('horn', 2);
    expect(controls.mouseLayout()).toEqual({});
    expect(controls.rebindPad('camera', 0, 'standard')).toBe('handbrake');
    expect(controls.rebindPad('nitro', 7, 'standard')).toBeUndefined();
  });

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
