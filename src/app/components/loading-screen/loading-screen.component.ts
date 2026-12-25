import { ControlsService } from '../../services/game/controls.service';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { GameStateService } from '../../services/game-state.service';

@Component({
  selector: 'app-loading-screen',
  standalone: true,
  templateUrl: './loading-screen.component.html',
  styleUrl: './loading-screen.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoadingScreenComponent {
  protected readonly controls = inject(ControlsService);
  readonly state = inject(GameStateService);
  readonly percent = computed(() => {
    const progress = this.state.loadingProgress();
    return progress === null ? null : Math.min(this.state.loadingDone() ? 100 : 99, Math.floor(progress * 100));
  });
  reload(): void { window.location.reload(); }
}
