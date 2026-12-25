import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ControlsService } from '../../../services/game/controls.service';

@Component({
  selector: 'app-pause-menu',
  standalone: true,
  templateUrl: './pause-menu.component.html',
  styleUrl: './pause-menu.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PauseMenuComponent {
  protected readonly controls = inject(ControlsService);
}
