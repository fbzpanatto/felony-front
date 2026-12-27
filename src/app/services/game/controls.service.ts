import { computed, Injectable, signal } from '@angular/core';
import { Subject } from 'rxjs';
import { DriveCamera } from './drive-camera';
import { MOUSE_DEFAULT, type MousePreference } from './mouse-steering';

export type ControlAction = 'throttle' | 'brake' | 'left' | 'right' | 'handbrake' | 'nitro' | 'gearUp' | 'gearDown'
  | 'foot' | 'horn' | 'limiter' | 'phone' | 'map' | 'neon' | 'pause' | 'restart' | 'respawn'
  | 'hitch' | 'busLine' | 'album' | 'stickers' | 'camera' | 'camera1' | 'camera2' | 'camera3' | 'camera4' | 'camera5';

export const CONTROL_DEFAULTS: Readonly<Record<ControlAction, string>> = {
  throttle: 'KeyW', brake: 'KeyS', left: 'KeyA', right: 'KeyD', handbrake: 'Space', nitro: 'ShiftLeft',
  gearUp: 'KeyX', gearDown: 'KeyZ', foot: 'KeyE', horn: 'KeyH', limiter: 'KeyL', phone: 'KeyC', map: 'KeyM',
  neon: 'KeyN', pause: 'KeyP', restart: 'KeyR', respawn: 'KeyG',
  hitch: 'KeyT', busLine: 'KeyJ', album: 'KeyB', stickers: 'KeyF', camera: 'KeyY',
  camera1: 'Digit1', camera2: 'Digit2', camera3: 'Digit3', camera4: 'Digit4', camera5: 'Digit5',
};

export const CONTROL_LABELS: Readonly<Record<ControlAction, string>> = {
  throttle: 'Acelerar / andar para frente', brake: 'Frear / ré', left: 'Virar à esquerda', right: 'Virar à direita',
  handbrake: 'Drift em carros, freio traseiro na moto, freio em ônibus e caminhões', nitro: 'Nitro',
  gearUp: 'Subir marcha (câmbio manual)', gearDown: 'Reduzir marcha (câmbio manual)', foot: 'Entrar / sair do veículo',
  horn: 'Buzina', limiter: 'Limitador de velocidade', phone: 'Celular e missões', map: 'Mapa', neon: 'Neon',
  pause: 'Pausar', restart: 'Reiniciar corrida', respawn: 'Marcar ponto de renascimento',
  hitch: 'Engatar / soltar carreta', busLine: 'Pausar ou retomar a linha de ônibus em Capivari', album: 'Álbum', stickers: 'Colecionáveis',
  camera: 'Alternar câmera nos desafios', camera1: 'Câmera isométrica', camera2: 'Câmera em perspectiva', camera3: 'Câmera em terceira pessoa',
  camera4: 'Câmera no capô', camera5: 'Câmera dentro do carro',
};

/** Button index → action. Two buttons may share one action. */
export type ButtonLayout = Readonly<Partial<Record<number, ControlAction>>>;
export type PadKind = 'standard' | 'nintendo';

const STANDARD_PAD: ButtonLayout = {
  0: 'handbrake', 1: 'horn', 2: 'nitro', 3: 'foot', 4: 'gearDown', 5: 'gearUp', 6: 'brake', 7: 'throttle', 9: 'pause', 12: 'phone', 13: 'map',
};
// Nintendo triggers are plain switches: they shift gears, and in a car the right stick is the pedals.
export const PAD_DEFAULTS: Readonly<Record<PadKind, ButtonLayout>> = {
  standard: STANDARD_PAD,
  nintendo: { ...STANDARD_PAD, 4: 'handbrake', 5: 'nitro', 6: 'gearDown', 7: 'gearUp' },
};

// With the mouse as the wheel, its buttons are the pedals.
const STEER_BUTTONS: ButtonLayout = { 0: 'throttle', 2: 'brake' };

// Keys owned by features that read the raw key and cannot be remapped.
const RESERVED = new Set(['Escape', 'Tab', 'Digit0', 'Minus', 'Equal', 'KeyO',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftRight']);
// The browser acts on these while driving: Ctrl+W closes the tab and Alt opens its menu.
const BROWSER_KEY = /^(Control|Alt|Meta|F\d)/;
const ACTIONS = Object.keys(CONTROL_DEFAULTS) as ControlAction[];
const DEFAULT_CODES = new Set(Object.values(CONTROL_DEFAULTS));
const BINDINGS_KEY = 'game_controls';
const PAD_KEY = 'game_pad_buttons';
const MOUSE_KEY = 'game_mouse_buttons';
const STEER_MOUSE_KEY = 'game_mouse_buttons_steering';
const PAD_BUTTON_COUNT = 17;
const MOUSE_NAMES = ['Esquerdo', 'Meio (roda)', 'Direito', 'Lateral de trás', 'Lateral da frente'];

function validLayout(layout: unknown, count: number): ButtonLayout | undefined {
  if (!layout || typeof layout !== 'object') return undefined;
  return Object.fromEntries(Object.entries(layout).filter(([button, action]) =>
    Number(button) >= 0 && Number(button) < count && ACTIONS.includes(action as ControlAction)));
}

function loadMouse(key: string): ButtonLayout | undefined {
  try {
    return validLayout(JSON.parse(localStorage.getItem(key) ?? 'null'), MOUSE_NAMES.length);
  } catch {
    return undefined;
  }
}

/** Moves `button` to `action`, handing its old button to the previous owner when there is one. */
function assign(layout: ButtonLayout, action: ControlAction, button: number): ButtonLayout {
  const next: Partial<Record<number, ControlAction>> = { ...layout };
  const old = Object.keys(next).map(Number).filter(i => next[i] === action);
  const owner = next[button];
  for (const i of old) delete next[i];
  if (owner && owner !== action && old.length) next[old[0]] = owner;
  next[button] = action;
  return next;
}

function loadPad(): Record<PadKind, ButtonLayout> {
  const out = { ...PAD_DEFAULTS };
  try {
    const saved = JSON.parse(localStorage.getItem(PAD_KEY) ?? 'null') as Partial<Record<PadKind, unknown>> | null;
    for (const kind of ['standard', 'nintendo'] as const) {
      out[kind] = validLayout(saved?.[kind], PAD_BUTTON_COUNT) ?? out[kind];
    }
  } catch {}
  return out;
}

function loadBindings(): Record<ControlAction, string> {
  const fallback = { ...CONTROL_DEFAULTS };
  try {
    const saved = JSON.parse(localStorage.getItem(BINDINGS_KEY) ?? 'null') as Record<string, unknown> | null;
    if (!saved || typeof saved !== 'object') return fallback;
    const loaded = { ...fallback };
    for (const action of ACTIONS) {
      const code = saved[action];
      if (typeof code === 'string' && code && !RESERVED.has(code)) loaded[action] = code;
    }
    return new Set(Object.values(loaded)).size === ACTIONS.length ? loaded : fallback;
  } catch {
    return fallback;
  }
}

@Injectable({ providedIn: 'root' })
export class ControlsService {
  readonly camera = new DriveCamera();
  readonly mouse = signal(MOUSE_DEFAULT);
  readonly mouseChanges = new Subject<MousePreference>();
  readonly mouseSave = signal<'session' | 'saving' | 'saved' | 'failed'>('session');
  readonly bindings = signal<Readonly<Record<ControlAction, string>>>(loadBindings());
  private physical = this.lookup();
  readonly padLayouts = signal(loadPad());
  private readonly plainButtons = signal(loadMouse(MOUSE_KEY) ?? {});
  private readonly steerButtons = signal(loadMouse(STEER_MOUSE_KEY));
  /** Buttons shown and remapped in settings: the mouse as the wheel has its own set. */
  readonly mouseLayout = computed(() => this.mouseButtons(this.mouse().enabled));
  /** Kind of the pad in use, so settings show and remap the right layout. */
  readonly padKind = signal<PadKind>('standard');

  setMouse(change: Partial<MousePreference>): void {
    const now = this.mouse(), next = { ...now, ...change };
    const same = next.enabled === now.enabled && next.range === now.range && next.deadZone === now.deadZone && next.lines === now.lines;
    if (same && this.mouseSave() !== 'failed') return;
    this.mouse.set(next);
    this.mouseChanges.next(next);
  }

  /** Returns the action left without any button, if the change took its last one. */
  rebindPad(action: ControlAction, button: number, kind: PadKind): ControlAction | undefined {
    const owner = this.padLayouts()[kind][button];
    const next = assign(this.padLayouts()[kind], action, button);
    this.savePad({ ...this.padLayouts(), [kind]: next });
    return owner && !Object.values(next).includes(owner) ? owner : undefined;
  }

  mouseButtons(steering: boolean): ButtonLayout {
    const plain = this.plainButtons();
    return steering ? this.steerButtons() ?? { ...plain, ...STEER_BUTTONS } : plain;
  }

  /** The button an action already has clears it, giving the button back to the camera. */
  rebindMouse(action: ControlAction, button: number): void {
    const layout = this.mouseLayout();
    if (layout[button] !== action) return this.saveMouse(assign(layout, action, button));
    const { [button]: _, ...rest } = layout;
    this.saveMouse(rest);
  }

  /** Label of the key bound to an action, for on-screen hints. */
  keyOf(action: ControlAction): string {
    return keyLabel(this.bindings()[action]);
  }

  /** Physical key → the default code the game logic listens for ('' when that default key was moved away). */
  translate(code: string): string {
    return this.physical.get(code) ?? (DEFAULT_CODES.has(code) ? '' : code);
  }

  canBind(code: string): boolean {
    return !!code && !RESERVED.has(code) && !BROWSER_KEY.test(code);
  }

  rebind(action: ControlAction, code: string): void {
    if (!this.canBind(code)) return;
    const next = { ...this.bindings() };
    const owner = ACTIONS.find(a => next[a] === code);
    if (owner) next[owner] = next[action];
    next[action] = code;
    this.save(next);
  }

  resetDefaults(): void {
    this.setMouse(MOUSE_DEFAULT);
    this.save({ ...CONTROL_DEFAULTS });
    this.savePad({ ...PAD_DEFAULTS });
    this.saveMouse({});
    this.steerButtons.set(undefined);
    try { localStorage.removeItem(STEER_MOUSE_KEY); } catch {}
  }

  private saveMouse(next: ButtonLayout): void {
    const steering = this.mouse().enabled;
    (steering ? this.steerButtons : this.plainButtons).set(next);
    try { localStorage.setItem(steering ? STEER_MOUSE_KEY : MOUSE_KEY, JSON.stringify(next)); } catch {}
  }

  private savePad(next: Record<PadKind, ButtonLayout>): void {
    this.padLayouts.set(next);
    try { localStorage.setItem(PAD_KEY, JSON.stringify(next)); } catch {}
  }

  private save(next: Record<ControlAction, string>): void {
    this.bindings.set(next);
    this.physical = this.lookup();
    try { localStorage.setItem(BINDINGS_KEY, JSON.stringify(next)); } catch {}
  }

  private lookup(): Map<string, string> {
    const bound = this.bindings();
    return new Map(ACTIONS.map(a => [bound[a], CONTROL_DEFAULTS[a]]));
  }
}

const PAD_NAMES: Readonly<Record<PadKind, readonly string[]>> = {
  standard: ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Share', 'Options', 'L3', 'R3', 'D ↑', 'D ↓', 'D ←', 'D →', 'PS'],
  nintendo: ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', '−', '+', 'L3', 'R3', 'D ↑', 'D ↓', 'D ←', 'D →', 'Home'],
};

function buttonLabel(names: readonly string[], layout: ButtonLayout, action: ControlAction): string {
  return names.filter((_, i) => layout[i] === action).join(' / ') || '—';
}

export function padLabel(layout: ButtonLayout, action: ControlAction, kind: PadKind): string {
  return buttonLabel(PAD_NAMES[kind], layout, action);
}

export function mouseLabel(layout: ButtonLayout, action: ControlAction): string {
  return buttonLabel(MOUSE_NAMES, layout, action);
}

export function keyLabel(code: string): string {
  if (code === 'Space') return 'Espaço';
  if (code.startsWith('Shift')) return 'Shift';
  if (code.startsWith('Control')) return 'Ctrl';
  if (code.startsWith('Alt')) return 'Alt';
  return code.replace(/^(Key|Digit|Numpad)/, '');
}
