import { Injectable, signal } from '@angular/core';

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

// Keys owned by features that read the raw key and cannot be remapped.
const RESERVED = new Set(['Escape', 'Tab', 'Digit0', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Minus', 'Equal', 'KeyB', 'KeyF', 'KeyJ',
  'KeyO', 'KeyT', 'KeyY', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftRight']);
const ACTIONS = Object.keys(CONTROL_DEFAULTS) as ControlAction[];
const DEFAULT_CODES = new Set(Object.values(CONTROL_DEFAULTS));
const BINDINGS_KEY = 'game_controls';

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
  readonly bindings = signal<Readonly<Record<ControlAction, string>>>(loadBindings());
  private physical = this.lookup();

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
    this.save({ ...CONTROL_DEFAULTS });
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

export function keyLabel(code: string): string {
  if (code === 'Space') return 'Espaço';
  if (code.startsWith('Shift')) return 'Shift';
  if (code.startsWith('Control')) return 'Ctrl';
  if (code.startsWith('Alt')) return 'Alt';
  return code.replace(/^(Key|Digit|Numpad)/, '');
}
