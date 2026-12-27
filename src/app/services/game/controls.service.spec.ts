import { ControlsService } from './controls.service';

describe('ControlsService', () => {
  const clear = () => ['game_controls', 'game_mouse_buttons', 'game_mouse_buttons_steering'].forEach(key => localStorage.removeItem(key));
  beforeEach(clear);
  afterEach(clear);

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

  it('gives the steering mouse its own pedals and leaves the normal buttons and the gear keys alone', () => {
    const controls = new ControlsService();
    controls.rebindMouse('horn', 0);
    controls.rebindMouse('nitro', 3);
    controls.setMouse({ enabled: true });
    expect(controls.mouseLayout()).toEqual({ 0: 'throttle', 2: 'brake', 3: 'nitro' });
    expect([controls.bindings().gearUp, controls.bindings().gearDown]).toEqual(['KeyX', 'KeyZ']);
    controls.rebindMouse('throttle', 0);
    const reloaded = new ControlsService();
    expect(reloaded.mouseLayout()).toEqual({ 0: 'horn', 3: 'nitro' });
    reloaded.setMouse({ enabled: true });
    expect(reloaded.mouseLayout()).toEqual({ 2: 'brake', 3: 'nitro' });
    reloaded.resetDefaults();
    reloaded.setMouse({ enabled: true });
    expect(reloaded.mouseLayout()).toEqual({ 0: 'throttle', 2: 'brake' });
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
