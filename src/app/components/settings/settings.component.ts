import { ChangeDetectionStrategy, Component, computed, inject, signal, HostListener } from '@angular/core';
import { AudioService } from '../../services/audio.service';
import { GameLoopService } from '../../services/game-loop.service';
import { GameStateService } from '../../services/game-state.service';
import { QualityLevel } from '../../models/types';

interface QualityOption {
  level: QualityLevel;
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
export class SettingsComponent {
  readonly tab = signal<'preferences' | 'controls'>('preferences');
  readonly controls = [
    { keys: ['W', 'A', 'S', 'D'], action: 'Dirigir / andar' },
    { keys: ['J'], action: 'Pausar ou retomar a linha de ônibus em Capivari' },
    { keys: ['Espaço'], action: 'Drift em carros, freio traseiro na moto, freio em ônibus e caminhões' },
    { keys: ['Shift'], action: 'Nitro' },
    { keys: ['E'], action: 'Entrar / sair do veículo' },
    { keys: ['P'], action: 'Pausar' },
    { keys: ['C'], action: 'Celular e missões' },
    { keys: ['L'], action: 'Limitador de velocidade' },
    { keys: ['Arrastar com o botão esquerdo'], action: 'Girar a câmera' },
    { keys: ['1', '2', '3'], action: 'Câmera isométrica, em perspectiva e em terceira pessoa' },
    { keys: ['H'], action: 'Buzina' },
  ];
  public readonly audio = inject(AudioService);
  public readonly gameState = inject(GameStateService);
  private readonly gameLoop = inject(GameLoopService);

  public readonly qualityOptions: readonly QualityOption[] = [
    { level: 'low', name: 'BAIXA', desc: 'Máxima performance' },
    { level: 'medium', name: 'MÉDIA', desc: 'Equilíbrio entre visual e FPS' },
    { level: 'high', name: 'ALTA', desc: 'Melhores gráficos' },
  ];

  /** `gameState.quality` é publicado em caixa alta — é o que o streaming da cidade lê. */
  public readonly currentQuality = computed(() => this.gameState.quality().toLowerCase() as QualityLevel);

  public setQuality(level: QualityLevel): void {
    this.gameLoop.setQualityLevel(level);
  }

  public toggleSound(): void {
    this.audio.setSoundEnabled(!this.audio.soundEnabled());
  }

  public toggleMusic(): void {
    this.audio.toggleMusic();
  }

  @HostListener('window:keydown.escape')
  public close(): void {
    this.gameState.isSettingsOpen.set(false);
  }
}
