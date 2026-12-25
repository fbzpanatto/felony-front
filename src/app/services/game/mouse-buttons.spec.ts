import { CONTROL_DEFAULTS, type ButtonLayout } from './controls.service';
import { MouseButtons, type MouseButtonPort } from './mouse-buttons';

describe('MouseButtons', () => {
  let canvas: HTMLCanvasElement, root: HTMLElement, port: jasmine.SpyObj<MouseButtonPort>, mouse: MouseButtons;
  const fire = (type: string, button: number, target: HTMLElement = canvas) => {
    const event = new MouseEvent(type, { button, bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    return event;
  };

  beforeEach(() => {
    root = document.createElement('div');
    canvas = root.appendChild(document.createElement('canvas'));
    const layout: ButtonLayout = { 0: 'nitro', 2: 'handbrake', 3: 'nitro' };
    port = jasmine.createSpyObj<MouseButtonPort>('port', { key: undefined, bindings: CONTROL_DEFAULTS, buttons: layout, used: undefined });
    mouse = new MouseButtons();
    mouse.install(root, port);
    mouse.setEnabled(true);
  });

  it('holds the mapped key, shares it between buttons and leaves free buttons alone', () => {
    const camera = jasmine.createSpy('camera');
    canvas.addEventListener('pointerdown', camera);
    expect(fire('pointerdown', 0).defaultPrevented).toBeFalse();
    expect(camera).not.toHaveBeenCalled();
    fire('pointerdown', 1);
    expect(camera).toHaveBeenCalledTimes(1);
    fire('mousedown', 0);
    fire('mousedown', 3);
    fire('mouseup', 0);
    expect(port.key.calls.allArgs()).toEqual([['ShiftLeft', true], ['ShiftLeft', true]]);
    expect(fire('mouseup', 3).defaultPrevented).toBeTrue();
    expect(port.key.calls.mostRecent().args).toEqual(['ShiftLeft', false]);
    expect(fire('mousedown', 1).defaultPrevented).toBeFalse();
  });

  it('ignores screens over the game and releases when play stops', () => {
    fire('mousedown', 2, root);
    expect(port.key).not.toHaveBeenCalled();
    fire('mousedown', 2);
    mouse.setEnabled(false);
    expect(port.key.calls.mostRecent().args).toEqual(['Space', false]);
    fire('mousedown', 2);
    expect(port.key).toHaveBeenCalledTimes(2);
  });

  it('hands one press to a remap and swallows only its click', () => {
    const take = jasmine.createSpy('take'), click = jasmine.createSpy('click');
    canvas.addEventListener('click', click);
    mouse.capture = take;
    fire('mousedown', 0);
    fire('mouseup', 0);
    fire('click', 0);
    expect(take).toHaveBeenCalledOnceWith(0);
    expect(port.key).not.toHaveBeenCalled();
    expect(click).not.toHaveBeenCalled();
    fire('click', 0);
    expect(click).toHaveBeenCalledTimes(1);
  });
});
