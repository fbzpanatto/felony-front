import type { ButtonLayout, ControlAction } from './controls.service';

export interface MouseButtonPort {
  key(code: string, pressed: boolean): void;
  bindings(): Readonly<Record<ControlAction, string>>;
  buttons(): ButtonLayout;
  used(): void;
}

function block(event: MouseEvent): void {
  event.preventDefault();
  event.stopImmediatePropagation();
}

/** Mapped mouse buttons press the key of their action, and only over the game canvas while driving or walking. */
export class MouseButtons {
  /** Takes the next button press for a remap instead of playing it. */
  capture?: (button: number) => void;
  private port?: MouseButtonPort;
  private enabled = false;
  private captured = -1;
  private readonly held = new Map<number, string>();

  install(target: EventTarget, port: MouseButtonPort): void {
    this.port = port;
    const on = (type: string, handler: (event: MouseEvent) => void) =>
      target.addEventListener(type, event => handler(event as MouseEvent), { capture: true });
    on('mousedown', event => this.down(event));
    on('mouseup', event => this.up(event));
    // The camera and the browser own these; a mapped button must not also recentre, zoom or open a menu.
    for (const type of ['pointerdown', 'dblclick', 'auxclick', 'contextmenu']) on(type, event => this.guard(event));
    on('click', event => this.finishCapture(event));
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) for (const button of [...this.held.keys()]) this.lift(button);
  }

  private action(event: MouseEvent): ControlAction | undefined {
    return this.enabled && event.target instanceof HTMLCanvasElement ? this.port?.buttons()[event.button] : undefined;
  }

  private down(event: MouseEvent): void {
    this.captured = -1;
    const take = this.capture;
    if (take) {
      this.capture = undefined;
      this.captured = event.button;
      block(event);
      take(event.button);
      return;
    }
    const action = this.action(event);
    if (!action || !this.port) return;
    block(event);
    const code = this.port.bindings()[action];
    this.held.set(event.button, code);
    this.port.used();
    this.port.key(code, true);
  }

  private up(event: MouseEvent): void {
    if (!this.held.has(event.button) && this.captured !== event.button) return;
    // Side buttons leave the page on release.
    event.preventDefault();
    this.lift(event.button);
  }

  private guard(event: MouseEvent): void {
    if (this.captured !== event.button && !this.action(event)) return;
    event.stopImmediatePropagation();
    // Cancelling pointerdown would also suppress the mousedown and mouseup that play the button.
    if (event.type !== 'pointerdown') event.preventDefault();
    if (event.type === 'auxclick') this.finishCapture(event);
  }

  private finishCapture(event: MouseEvent): void {
    if (this.captured !== event.button) return;
    this.captured = -1;
    block(event);
  }

  private lift(button: number): void {
    const code = this.held.get(button);
    if (code === undefined) return;
    this.held.delete(button);
    if (![...this.held.values()].includes(code)) this.port?.key(code, false);
  }
}

export const mouseButtons = new MouseButtons();
