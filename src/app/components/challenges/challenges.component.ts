import { deltaTime } from '../../services/challenges/sectors';
import { ControlsService } from '../../services/game/controls.service';
import { rallyProfile } from './rally-profile';
import { DevMenuComponent } from '../dev-menu/dev-menu.component';
import { CameraHintComponent } from '../hud/camera-hint.component';
import { SectorSplitComponent } from '../hud/sector-split.component';
import { driftBreakdown } from './drift-breakdown';
import { scoreWeights } from '../../services/challenges/drift-score';
import { DriftPerformanceComponent } from './drift-performance.component';
import { DriftLeadersComponent } from './drift-leaders.component';
import { raceTime } from '../../services/challenges/drift-ranking';
import { CarIconService } from '../../services/car-icon.service';
import { driftStats } from '../../services/challenges/drift-setup';
import { computeTrueStats } from '../../services/garage/dyno';
import { tracks } from '../../services/challenges/mountain/mountain-tracks';
import { SpeedometerComponent } from '../hud/speedometer/speedometer.component';
import { DriftMeterComponent } from '../hud/drift-meter/drift-meter.component';
import { PauseMenuComponent } from '../hud/pause-menu/pause-menu.component';
import { GameStateService } from '../../services/game-state.service';
import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, HostListener, afterRender, computed, inject, signal, viewChild } from '@angular/core';
import { ChallengeService } from '../../services/challenges/challenge.service';
import { MEDALS, RACE_LIMIT_MS, RANK_LIMIT_MS } from '../../services/challenges/course';
import { RaceHourComponent } from './race-hour.component';
import { RaceHost } from '../../services/challenges/circuit/race-host';
import type { DriftTrack } from '../../services/challenges/mountain/mountain-tracks';
import type { SerraDirection } from '../../services/challenges/mountain/campos-data';
import { CircuitRoomComponent } from '../circuit/circuit-room.component';
import { RaceBoardComponent } from '../circuit/race-board.component';
import { RaceResultComponent } from '../circuit/race-result.component';

@Component({
  selector: 'app-challenges',
  standalone: true,
  imports: [DevMenuComponent, CameraHintComponent, DriftPerformanceComponent, DriftLeadersComponent, SpeedometerComponent, DriftMeterComponent, PauseMenuComponent, RaceHourComponent, SectorSplitComponent,
    CircuitRoomComponent, NgTemplateOutlet, RaceBoardComponent, RaceResultComponent],
  templateUrl: './challenges.component.html',
  styleUrl: './challenges.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: RaceHost, useExisting: ChallengeService }],
})
export class ChallengesComponent {
  readonly game = inject(ChallengeService);
  readonly time = raceTime;
  readonly deltaTime = deltaTime;
  readonly formatPoints = new Intl.NumberFormat('pt-BR').format;
  readonly weights = scoreWeights;
  readonly breakdown = computed(() => driftBreakdown(this.game.driftCredit(), this.game.speedCredit(), this.game.timeCredit()));
  readonly limit = computed(() => this.game.racing() ? RACE_LIMIT_MS : RANK_LIMIT_MS);
  readonly medals = MEDALS;
  get setup() { return this.game.setup; }
  readonly tracks = computed(() => this.game.modeTracks().map(id => ({ id, ...tracks[id] })));
  readonly rally = computed(() => this.game.mode() === 'rally');
  readonly attributes = driftStats;
  /** In a room only the host picks the course, for everyone. */
  readonly choosing = computed(() => {
    const { online } = this.game;
    return !online.room() || (online.hosting() && !online.underway());
  });
  private readonly icons = inject(CarIconService);
  readonly carIcon = computed(() => {
    this.icons.iconRendered();
    const { id, livery } = this.game.vehicleEntry();
    return this.icons.getIcon(id, livery ?? 0xeeeeee);
  });
  readonly dyno = computed(() => {
    const stats = computeTrueStats(this.game.vehicleSpec());
    return { speed: (stats.trueMaxSpeed * 3.6).toFixed(1), time: Number.isFinite(stats.time100)
      ? stats.time100.toFixed(2).replace('.', ',') + ' s' : '—' };
  });
  readonly altitude = signal(false);
  readonly plan = computed(() => {
    const survey = this.game.survey();
    return survey?.stage ? rallyProfile(survey, survey.stage) : null;
  });
  readonly stageNote = computed(() => {
    const stage = this.game.survey()?.stage, km = this.game.roadHud()?.km;
    if (!stage || km == null) return '';
    const m = km * 1000;
    for (const [place, label, start, end] of [
      ['Vila Pouca', 'Asfalto', ...stage.vila],
      ['Pereira', 'Salto', stage.pereira, stage.pereira + 30],
      ['Confurco', 'Asfalto', ...stage.confurco],
      ['Pedra Sentada', 'Salto', stage.jump, stage.jump + 30],
    ] as const) {
      if (m < start - 200 || m > end) continue;
      const distance = Math.ceil((start - m) / 10) * 10;
      return place + ' · ' + label + (distance > 0 ? ' em ' + distance + ' m' : '');
    }
    return '';
  });
  readonly profile = computed(() => {
    const survey = this.game.survey();
    if (!survey) return null;
    const points = survey.geometry.coordinates;
    const heights = points.map(p => p[2]);
    const low = Math.min(...heights), range = Math.max(...heights) - low || 1;
    const start = points[0][2], end = points[points.length - 1][2];
    const path = points.map(([, , y], i) =>
      (i ? 'L' : 'M') + (320 * i / (points.length - 1)).toFixed(1) + ' ' + (80 - (y - low) * 76 / range).toFixed(1)).join('');
    return { start: Math.round(start), end: Math.round(end), path };
  });
  readonly settings = inject(GameStateService);
  protected readonly controls = inject(ControlsService);
  private readonly action = viewChild<ElementRef<HTMLButtonElement>>('primary');
  constructor() {
    let focused: HTMLButtonElement | undefined;
    afterRender(() => {
      const next = this.action()?.nativeElement;
      if (next !== focused) next?.focus();
      focused = next;
    });
  }

  /** The course of a room changes here once the server says so. */
  pick(track: DriftTrack, direction: SerraDirection): void {
    const { game } = this;
    if (track === game.track() && direction === game.direction()) return;
    if (game.online.room()) return game.online.choose({ track, direction });
    game.chooseTrack(track);
    game.chooseDirection(direction);
  }

  quit(): void {
    this.game.online.out();
    this.game.open();
  }

  @HostListener('window:blur')
  blur(): void { this.game.blur(); }

  @HostListener('window:keyup', ['$event'])
  up(event: KeyboardEvent): void { this.game.key(event, false, this.controls.translate(event.code)); }

  @HostListener('window:keydown', ['$event'])
  down(event: KeyboardEvent): void {
    const code = this.controls.translate(event.code);
    if (event.repeat && ['Escape', 'KeyR', 'KeyP'].includes(code)) return;
    if (code === 'KeyP' || (code === 'Escape' && ['drive', 'paused'].includes(this.game.screen()))) {
      if (this.game.screen() === 'paused') this.game.resume();
      else this.game.pause();
      return;
    }
    if (code === 'Escape') {
      if (this.game.screen() === 'list') this.game.close();
      else this.game.open();
      return;
    }
    if (code === 'KeyR' && this.game.screen() !== 'list' && !this.game.racing()) this.game.start();
    else this.game.key(event, true, code);
  }
}
