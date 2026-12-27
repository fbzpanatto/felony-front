import { inject } from '@angular/core';
import { CONFIG } from '../../models/constants';
import { AudioService } from '../audio.service';
import { GameStateService } from '../game-state.service';
import { GraphicsService } from '../graphics.service';
import { MissionService } from '../mission.service';
import { AutoQuality } from './auto-quality';
import { LoopClock } from './loop-clock';
import { LoopHost } from './loop-host';
import { OnFoot } from './on-foot';
import { RoadRage } from './road-rage';
import { WaveHeat } from './wave-heat';
import { cycleNeon, NeonMode } from '../vehicles/neon';
import { ControlsService } from './controls.service';
import { gamepad } from './gamepad';
import { sendKey } from './gamepad-menu';
import { mouseButtons } from './mouse-buttons';
import { mouseSteering } from './mouse-steering';

declare const FELONY_DEV_SERVE: boolean;
const SHOW_KEYS = typeof FELONY_DEV_SERVE !== 'undefined' && FELONY_DEV_SERVE;

const KEY_LABELS: Readonly<Record<string, string>> = {
  Space: 'ESPAÇO', ShiftLeft: 'SHIFT', ShiftRight: 'SHIFT',
  ArrowUp: '↑', ArrowLeft: '←', ArrowDown: '↓', ArrowRight: '→',
};

const NEON_LABEL: Record<NeonMode, string> = { off: 'NEON DESLIGADO', fixed: 'NEON LIGADO', pulse: 'NEON PULSANTE' };

export interface KeyActions {
  restart(): void;
  backToMenu(): void;
  toggleHitch(): void;
  honk(): void;
  setRespawn(): void;
  handleMenuKeys(event: KeyboardEvent, code: string): boolean;
}

export class KeyBindings {
  readonly keys: { [key: string]: boolean } = {};
  private once: { [key: string]: boolean } = {};
  private audioStarted = false;
  private readonly controls = inject(ControlsService);

  constructor(
    private readonly doc: Document,
    private readonly host: Pick<LoopHost, 'player' | 'state' | 'onFoot' | 'stealthMode'>,
    private readonly clock: LoopClock,
    private readonly quality: AutoQuality,
    private readonly roadRage: RoadRage,
    private readonly foot: OnFoot,
    private readonly waves: WaveHeat,
    private readonly gameState: GameStateService,
    private readonly graphics: GraphicsService,
    private readonly audio: AudioService,
    private readonly mission: MissionService,
    private readonly actions: KeyActions,
  ) {}

  private showKeys(): void {
    const labels = Object.keys(this.keys)
      .filter(code => this.keys[code] && (code in KEY_LABELS || /^Key[A-Z]$|^Digit[0-9]$/.test(code)))
      .map(code => KEY_LABELS[code] ?? code.replace(/^(Key|Digit)/, ''));
    this.gameState.pressedKeys.set([...new Set(labels)]);
  }

  install(): void {
    if (SHOW_KEYS) this.showKeys();
    this.doc.addEventListener('visibilitychange', () => {
      if (this.doc.hidden && this.host.state === 'PLAYING' && !this.clock.paused) {
        this.clock.pause('JOGO PAUSADO (ABA INATIVA)');
      } else if (!this.doc.hidden && this.host.state === 'PLAYING') {
        this.clock.resync();
      }
    });

    const win = this.doc.defaultView;
    if (win) mouseButtons.install(win, {
      key: sendKey,
      bindings: () => this.controls.bindings(),
      buttons: () => this.controls.mouseButtons(!!mouseSteering.preference()),
      used: () => gamepad.keyboardUsed(),
    });
    win?.addEventListener('keydown', (e) => this.onKeyDown(e));
    win?.addEventListener('keyup', (e) => {
      const code = this.controls.translate(e.code);
      this.keys[code] = false;
      this.once[code] = false;
      if (SHOW_KEYS) this.showKeys();
    });

    this.roadRage.setupRoadRageKeys();
    win?.addEventListener('blur', () => {
      for (const k in this.keys) this.keys[k] = false;
      if (SHOW_KEYS) this.showKeys();
      if (this.host.state === 'PLAYING' && !this.clock.paused) this.clock.pause('JOGO PAUSADO (JANELA SEM FOCO)');
    });
    win?.addEventListener('focus', () => {
      if (this.host.state === 'PLAYING') this.clock.resync();
    });
    win?.addEventListener('mousedown', () => {
      if (this.host.state === 'PLAYING' && this.clock.paused && !this.clock.telemetryPrompt()) this.clock.resume();
    });
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (e.isTrusted) gamepad.keyboardUsed();
    if (this.clock.telemetryPrompt()) return;
    if (!this.gameState.loadingDone() || this.gameState.isSettingsOpen()) return;
    const code = this.controls.translate(e.code);
    if (this.actions.handleMenuKeys(e, code)) return;
    this.keys[code] = true;
    if (SHOW_KEYS && !e.repeat) this.showKeys();
    if (!this.audioStarted) {
      this.audioStarted = true;
      this.audio.init();
      this.audio.resume();
    }
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].indexOf(e.code) >= 0 || code === 'Space') e.preventDefault();
    const live = this.host.state === 'PLAYING' && !this.gameState.isGameOver();
    switch (code) {
      case 'KeyE': if (this.host.onFoot || this.host.player.deckLevel === 0) this.foot.toggleFoot(); break;
      case 'KeyC': if (live) this.mission.togglePhone(); break;
      case 'KeyM': if (live && !e.repeat) this.gameState.isMapOpen.update(v => !v); break;
      case 'KeyL': this.toggleStealth(); break;
      case 'KeyO': if (live && !this.gameState.isShopOpen()) this.trySave(); break;
      case 'KeyT': if (live) this.actions.toggleHitch(); break;
      case 'KeyH':
        if (!live || this.host.onFoot || e.repeat) break;
        this.audio.playHorn(this.host.player.type);
        this.actions.honk();
        break;
      case 'KeyN': if (live && !this.host.onFoot) this.gameState.toast(NEON_LABEL[cycleNeon(this.host.player)], '#2ff3ff'); break;
      case 'KeyR': if (this.inRun() && !e.repeat) this.actions.restart(); break;
      case 'KeyG': if (live && !e.repeat) this.actions.setRespawn(); break;
      case 'Escape': if (this.inRun()) this.actions.backToMenu(); break;
      case 'KeyP': if (this.host.state === 'PLAYING') this.clock.toggle(); break;
      case 'Digit1': if (!e.repeat) this.controls.camera.select(this.graphics, 0); break;
      case 'Digit2': if (!e.repeat) this.controls.camera.select(this.graphics, 1); break;
      case 'Digit3': if (!e.repeat) this.controls.camera.select(this.graphics, 2); break;
      case 'Digit4': if (!e.repeat) this.controls.camera.select(this.graphics, 3); break;
      case 'Digit5': if (!e.repeat) this.controls.camera.select(this.graphics, 4); break;
    }
  }

  private inRun(): boolean {
    return this.host.state === 'PLAYING' || this.host.state === 'BUSTED';
  }

  private toggleStealth(): void {
    if (this.host.stealthMode) {
      this.host.stealthMode = false;
      this.gameState.toast('MODO DISCRETO OFF', '#ff8a3d');
      return;
    }
    // Só permite ligar se o veículo já estiver a 60 km/h (CONFIG.SPEED_LIMIT) ou menos; desligar é sempre permitido.
    const currentSpeed = this.host.onFoot ? 0 : this.host.player.groundSpeed();
    if (currentSpeed > CONFIG.SPEED_LIMIT) {
      this.gameState.toast('REDUZA PARA MENOS DE 60 KM/H PARA ATIVAR', '#ff8a3d');
      return;
    }
    this.host.stealthMode = true;
    this.gameState.toast('MODO DISCRETO ON', '#3dff9e');
  }

  private trySave(): void {
    const player = this.host.player;
    if (this.host.onFoot) {
      this.gameState.toast('ENTRE NO CARRO PARA SALVAR', '#ff8a3d');
    } else if (this.waves.heat > 0) {
      this.gameState.toast('DESPISTE A POLÍCIA PARA SALVAR', '#ff2b2b');
    } else if (player.fireTimer > 0) {
      this.gameState.toast('CARRO CONDENADO! IMPOSSÍVEL SALVAR', '#ff2b2b');
    } else if (Math.abs(player.speed) > 2) {
      this.gameState.toast('PARE O CARRO COMPLETAMENTE PARA SALVAR', '#ff8a3d');
    } else {
      this.graphics.addPopupOverlay(player.pos.x, 3.5, player.pos.y, 'COORDENADAS SALVAS!', '#3dff9e');
      this.gameState.toast('PROGRESSO SEGURO. PODE SAIR DO JOGO.', '#3dff9e');
      // TODO: Future API call to POST /api/session/save
    }
  }
}
