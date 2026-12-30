import { ChangeDetectionStrategy, Component, computed, inject, signal, HostListener, OnDestroy } from '@angular/core';
import { AudioService } from '../../services/audio.service';
import { GameLoopService } from '../../services/game-loop.service';
import { GameStateService } from '../../services/game-state.service';
import type { QualityChoice } from '../../services/game/auto-quality';
import { CONTROL_DEFAULTS, CONTROL_LABELS, ControlAction, ControlsService, keyLabel, mouseLabel, padLabel } from '../../services/game/controls.service';
import { gamepad } from '../../services/game/gamepad';
import { RAINS, rainNow, setRain } from '../../services/game/speed-feel';
import { mouseButtons } from '../../services/game/mouse-buttons';
import { MOUSE_DEAD_ZONES, MOUSE_RANGES } from '../../services/game/mouse-steering';

interface QualityOption {
  level: QualityChoice;
  name: string;
  desc: string;
}

/**
 * CONFIGURAÇÕES — modal da tela inicial.
 *
 * O som do jogo saiu do painel do menu e veio para cá junto com a qualidade
 * gráfica: um lugar só para ajustes, e as preferências (som, música, qualidade)
 * ficam salvas no navegador para a próxima sessão.
 */
@Component({
  selector: 'app-settings',
  standalone: true,
  templateUrl: './settings.component.html',
  styleUrls: ['./settings.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SettingsComponent implements OnDestroy {
  readonly tab = signal<'preferences' | 'controls'>('preferences');
  readonly controls = inject(ControlsService);
  readonly actions = Object.keys(CONTROL_DEFAULTS) as ControlAction[];
  readonly labels = CONTROL_LABELS;
  readonly keyLabel = keyLabel;
  readonly waiting = signal<ControlAction | null>(null);
  readonly fixedControls = [
    { keys: ['↑', '↓', '←', '→'], action: 'Dirigir / andar (sempre ativas)' },
    { keys: ['Esc'], action: 'Voltar ao menu / fechar' },
  ];
  readonly mouseControls = [
    { keys: ['Mover', 'Arrastar'], action: 'Girar a câmera, ou o volante com o mouse como volante' },
    { keys: ['Roda'], action: 'Zoom' },
  ];
  readonly mouseLabel = mouseLabel;
  readonly mouseWaiting = signal<ControlAction | null>(null);
  readonly notice = signal('');
  readonly rains = RAINS;
  readonly rainNow = rainNow;
  readonly setRain = setRain;
  readonly padLabel = padLabel;
  readonly padActions = this.actions.filter(a => a !== 'left' && a !== 'right');
  readonly padWaiting = signal<ControlAction | null>(null);
  readonly steerLinearities = [0, 25, 50, 75, 100];
  readonly mouseRanges = MOUSE_RANGES;
  readonly mouseDeadZones = MOUSE_DEAD_ZONES;
  readonly mouseSupported = typeof HTMLCanvasElement.prototype.requestPointerLock === 'function';
  readonly padControls = [
    { keys: ['Analógico esquerdo'], action: 'Virar / andar / escolher nos menus' },
    { keys: ['Analógico direito ↑', '↓'], action: 'Switch Pro, no carro: acelerar / frear conforme a força' },
    { keys: ['Analógico direito', 'R3'], action: 'Girar / centralizar a câmera (no Switch Pro, girar só a pé)' },
    { keys: ['✕', '○'], action: 'Confirmar / voltar nos menus' },
  ];
  public readonly audio = inject(AudioService);
  public readonly gameState = inject(GameStateService);
  private readonly gameLoop = inject(GameLoopService);

  public readonly qualityOptions: readonly QualityOption[] = [
    { level: 'auto', name: 'AUTOMÁTICA', desc: 'O jogo usa o melhor visual que roda liso na sua máquina' },
    { level: 'low', name: 'BAIXA', desc: 'Máxima performance' },
    { level: 'medium', name: 'MÉDIA', desc: 'Equilíbrio entre visual e FPS' },
    { level: 'high', name: 'ALTA', desc: 'Melhores gráficos' },
  ];

  /** `gameState.quality` é publicado em caixa alta — é o que o streaming da cidade lê. */
  private readonly level = computed(() => this.gameState.quality().toLowerCase());
  public readonly currentQuality = computed(() => this.gameState.qualityAuto() ? 'auto' : this.level());
  public readonly autoLevel = computed(() => this.qualityOptions.find(opt => opt.level === this.level())?.name.toLowerCase());

  public setQuality(level: QualityChoice): void {
    this.gameLoop.setQualityLevel(level);
  }

  public toggleSound(): void {
    this.audio.setSoundEnabled(!this.audio.soundEnabled());
  }

  public toggleMusic(): void {
    this.audio.toggleMusic();
  }

  public waitPad(action: ControlAction): void {
    const again = this.padWaiting() === action;
    this.cancelWaiting();
    if (again) return;
    this.padWaiting.set(action);
    gamepad.capture = (button, kind) => {
      const orphan = this.controls.rebindPad(action, button, kind);
      this.padWaiting.set(null);
      if (orphan) this.notice.set(`Ficou sem botão no controle: ${CONTROL_LABELS[orphan]}. Escolha outro para ela.`);
    };
  }

  public waitKey(action: ControlAction): void {
    const again = this.waiting() === action;
    this.cancelWaiting();
    if (!again) this.waiting.set(action);
  }

  public waitMouse(action: ControlAction): void {
    this.cancelWaiting();
    this.mouseWaiting.set(action);
    mouseButtons.capture = button => {
      this.controls.rebindMouse(action, button);
      this.mouseWaiting.set(null);
    };
  }

  public cancelWaiting(): void {
    this.notice.set('');
    this.waiting.set(null);
    this.padWaiting.set(null);
    this.mouseWaiting.set(null);
    gamepad.capture = undefined;
    mouseButtons.capture = undefined;
  }

  public ngOnDestroy(): void {
    gamepad.capture = undefined;
    mouseButtons.capture = undefined;
  }

  @HostListener('window:keydown', ['$event'])
  public onKey(event: KeyboardEvent): void {
    if ((this.padWaiting() || this.mouseWaiting()) && event.code === 'Escape') {
      this.cancelWaiting();
      return;
    }
    const action = this.waiting();
    if (!action) {
      if (event.code === 'Escape') this.close();
      return;
    }
    event.preventDefault();
    if (event.code !== 'Escape' && !this.controls.canBind(event.code)) {
      this.notice.set(`A tecla ${keyLabel(event.code)} é do navegador ou do jogo. Escolha outra.`);
      return;
    }
    this.notice.set('');
    if (event.code !== 'Escape') this.controls.rebind(action, event.code);
    this.waiting.set(null);
  }

  public close(): void {
    this.gameState.isSettingsOpen.set(false);
  }
}
