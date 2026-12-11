import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'app-pause-menu',
  standalone: true,
  templateUrl: './pause-menu.component.html',
  styleUrl: './pause-menu.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PauseMenuComponent {}
