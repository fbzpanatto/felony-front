import { Injectable, signal } from '@angular/core';
import { Subject } from 'rxjs';
import { DriveCamera } from './drive-camera';
import type { MouseRange } from './mouse-steering';

export type ControlAction = 'throttle' | 'brake' | 'left' | 'right' | 'handbrake' | 'nitro' | 'gearUp' | 'gearDown'
  | 'foot' | 'horn' | 'limiter' | 'phone' | 'map' | 'neon' | 'pause' | 'restart' | 'respawn';

export const CONTROL_DEFAULTS: Readonly<Record<ControlAction, string>> = {
  throttle: 'KeyW', brake: 'KeyS', left: 'KeyA', right: 'KeyD', handbrake: 'Space', nitro: 'ShiftLeft',
  gearUp: 'KeyX', gearDown: 'KeyZ', foot: 'KeyE', horn: 'KeyH', limiter: 'KeyL', phone: 'KeyC', map: 'KeyM',
  neon: 'KeyN', pause: 'KeyP', restart: 'KeyR', respawn: 'KeyG',
};

export const CONTROL_LABELS: Readonly<Record<ControlAction, string>> = {
  throttle: 'Acelerar / andar para frente', brake: 'Frear / ré', left: 'Virar à esquerda', right: 'Virar à direita',
  handbrake: 'Drift em carros, freio traseiro na moto, freio em ônibus e caminhões', nitro: 'Nitro',
  gearUp: 'Subir marcha (câmbio manual)', gearDown: 'Reduzir marcha (câmbio manual)', foot: 'Entrar / sair do veículo',
  horn: 'Buzina', limiter: 'Limitador de velocidade', phone: 'Celular e missões', map: 'Mapa', neon: 'Neon',
  pause: 'Pausar', restart: 'Reiniciar corrida', respawn: 'Marcar ponto de renascimento',
};

/** Gamepad button index (standard layout) → action. Two buttons may share one action. */
export type PadLayout = Readonly<Partial<Record<number, ControlAction>>>;
export type PadKind = 'standard' | 'nintendo';

const STANDARD_PAD: PadLayout = {
  0: 'handbrake', 1: 'horn', 2: 'nitro', 3: 'foot', 4: 'gearDown', 5: 'gearUp', 6: 'brake', 7: 'throttle', 9: 'pause', 12: 'phone', 13: 'map',
};
// Nintendo triggers are plain switches: they shift gears, and in a car the right stick is the pedals.
export const PAD_DEFAULTS: Readonly<Record<PadKind, PadLayout>> = {
  standard: STANDARD_PAD,
  nintendo: { ...STANDARD_PAD, 4: 'handbrake', 5: 'nitro', 6: 'gearDown', 7: 'gearUp' },
};

// Keys owned by features that read the raw key and cannot be remapped.
const RESERVED = new Set(['Escape', 'Tab', 'Digit0', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Minus', 'Equal', 'KeyB', 'KeyF', 'KeyJ',
  'KeyO', 'KeyT', 'KeyY', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftRight']);
const ACTIONS = Object.keys(CONTROL_DEFAULTS) as ControlAction[];
const DEFAULT_CODES = new Set(Object.values(CONTROL_DEFAULTS));
const BINDINGS_KEY = 'game_controls';
const PAD_KEY = 'game_pad_buttons';
export const PAD_BUTTON_COUNT = 17;

function loadPad(): Record<PadKind, PadLayout> {
  const out = { ...PAD_DEFAULTS };
  try {
    const saved = JSON.parse(localStorage.getItem(PAD_KEY) ?? 'null') as Partial<Record<PadKind, unknown>> | null;
    for (const kind of ['standard', 'nintendo'] as const) {
      const layout = saved?.[kind];
      if (!layout || typeof layout !== 'object') continue;
      out[kind] = Object.fromEntries(Object.entries(layout).filter(([button, action]) =>
        Number(button) >= 0 && Number(button) < PAD_BUTTON_COUNT && ACTIONS.includes(action as ControlAction)));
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
  readonly mouseRange = signal<MouseRange>(0);
  readonly mouseChanges = new Subject<MouseRange>();
  readonly mouseSave = signal<'session' | 'saving' | 'saved' | 'failed'>('session');
  readonly bindings = signal<Readonly<Record<ControlAction, string>>>(loadBindings());
  private physical = this.lookup();
  readonly padLayouts = signal(loadPad());
  /** Kind of the pad in use, so settings show and remap the right layout. */
  readonly padKind = signal<PadKind>('standard');

  setMouseRange(range: MouseRange): void {
    if (this.mouseRange() === range && this.mouseSave() !== 'failed') return;
    this.mouseRange.set(range);
    this.mouseChanges.next(range);
  }

  rebindPad(action: ControlAction, button: number, kind: PadKind): void {
    const next: Partial<Record<number, ControlAction>> = { ...this.padLayouts()[kind] };
    const old = Object.keys(next).map(Number).filter(i => next[i] === action);
    const owner = next[button];
    for (const i of old) delete next[i];
    if (owner && owner !== action && old.length) next[old[0]] = owner;
    next[button] = action;
    this.savePad({ ...this.padLayouts(), [kind]: next });
  }

  /** Physical key → the default code the game logic listens for ('' when that default key was moved away). */
  translate(code: string): string {
    return this.physical.get(code) ?? (DEFAULT_CODES.has(code) ? '' : code);
  }

  canBind(code: string): boolean {
    return !!code && !RESERVED.has(code);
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
    this.setMouseRange(0);
    this.save({ ...CONTROL_DEFAULTS });
    this.savePad({ ...PAD_DEFAULTS });
  }

  private savePad(next: Record<PadKind, PadLayout>): void {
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

export function padLabel(layout: PadLayout, action: ControlAction, kind: PadKind): string {
  return PAD_NAMES[kind].filter((_, i) => layout[i] === action).join(' / ') || '—';
}

export function keyLabel(code: string): string {
  if (code === 'Space') return 'Espaço';
  if (code.startsWith('Shift')) return 'Shift';
  if (code.startsWith('Control')) return 'Ctrl';
  if (code.startsWith('Alt')) return 'Alt';
  return code.replace(/^(Key|Digit|Numpad)/, '');
}
