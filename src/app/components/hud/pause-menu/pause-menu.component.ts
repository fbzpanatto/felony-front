import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, inject, input, viewChild } from '@angular/core';
import { ControlsService } from '../../../services/game/controls.service';
import { PhotoMode } from '../../../services/game/photo-mode';
import { PhotoModeComponent } from '../../photo-mode/photo-mode.component';

@Component({
  selector: 'app-pause-menu',
  standalone: true,
  imports: [PhotoModeComponent],
  templateUrl: './pause-menu.component.html',
  styleUrl: './pause-menu.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PauseMenuComponent {
  protected readonly controls = inject(ControlsService);
  protected readonly photo = inject(PhotoMode);
  private readonly injector = inject(Injector);
  /** False where the world outside is not on screen. */
  readonly scenery = input(true);
  private readonly entry = viewChild<ElementRef<HTMLButtonElement>>('entry');

  protected leave(): void {
    this.photo.close();
    afterNextRender(() => this.entry()?.nativeElement.focus(), { injector: this.injector });
  }
}
