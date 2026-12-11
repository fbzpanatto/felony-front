import { SpeedometerComponent } from '../hud/speedometer/speedometer.component';
import { DriftMeterComponent } from '../hud/drift-meter/drift-meter.component';
import { PauseMenuComponent } from '../hud/pause-menu/pause-menu.component';
import { GameStateService } from '../../services/game-state.service';
import { ChangeDetectionStrategy, Component, ElementRef, HostListener, afterRender, inject, viewChild } from '@angular/core';
import { ChallengeService } from '../../services/challenges/challenge.service';
import { COURSES, FIRST_C_COURSE, MEDALS, mark, stars } from '../../services/challenges/course';

@Component({
  selector: 'app-challenges',
  standalone: true,
  imports: [SpeedometerComponent, DriftMeterComponent, PauseMenuComponent],
  templateUrl: './challenges.component.html',
  styleUrl: './challenges.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChallengesComponent {
  readonly game = inject(ChallengeService);
  readonly licenses = [
    { name: 'D', start: 0, courses: COURSES.slice(0, FIRST_C_COURSE) },
    { name: 'C', start: FIRST_C_COURSE, courses: COURSES.slice(FIRST_C_COURSE) },
  ] as const;
  readonly medals = MEDALS;
  readonly mark = mark;
  readonly settings = inject(GameStateService);
  readonly stars = stars;
  private readonly action = viewChild<ElementRef<HTMLButtonElement>>('primary');
  constructor() {
    let focused: HTMLButtonElement | undefined;
    afterRender(() => {
      const next = this.action()?.nativeElement;
      if (next !== focused) next?.focus();
      focused = next;
    });
  }

  @HostListener('window:blur')
  blur(): void { this.game.pause(); }

  @HostListener('window:keyup', ['$event'])
  up(event: KeyboardEvent): void { this.game.key(event, false); }

  @HostListener('window:keydown', ['$event'])
  down(event: KeyboardEvent): void {
    if (event.repeat && ['Escape', 'KeyR', 'KeyP'].includes(event.code)) return;
    if (event.code === 'KeyP' || (event.code === 'Escape' && ['drive', 'paused'].includes(this.game.screen()))) {
      if (this.game.screen() === 'paused') this.game.resume();
      else this.game.pause();
      return;
    }
    if (event.code === 'Escape') {
      if (this.game.screen() === 'list') this.game.close();
      else this.game.open();
      return;
    }
    if (event.code === 'KeyR' && this.game.screen() !== 'list') this.game.start();
    else this.game.key(event, true);
  }
}
