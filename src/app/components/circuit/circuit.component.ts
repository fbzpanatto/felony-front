import { ControlsService } from '../../services/game/controls.service';
import { ChangeDetectionStrategy, Component, ElementRef, HostListener, afterRender, computed, inject, signal, viewChild } from '@angular/core';
import { SUPERBIKE_RACE_PAINTS } from '../../models/vehicle-paints';
import { CarIconService } from '../../services/car-icon.service';
import { circuitPack } from '../../services/challenges/circuit/circuit-pack';
import { circuitVehicles } from '../../services/challenges/circuit/circuit-vehicles';
import { CircuitService } from '../../services/challenges/circuit/circuit.service';
import { RaceHost } from '../../services/challenges/circuit/race-host';
import { raceTime } from '../../services/challenges/drift-ranking';
import { driftStats } from '../../services/challenges/drift-setup';
import { GameStateService } from '../../services/game-state.service';
import { computeTrueStats } from '../../services/garage/dyno';
import { DevMenuComponent } from '../dev-menu/dev-menu.component';
import { CameraHintComponent } from '../hud/camera-hint.component';
import { SectorSplitComponent } from '../hud/sector-split.component';
import { PauseMenuComponent } from '../hud/pause-menu/pause-menu.component';
import { CircuitLeadersComponent } from './circuit-leaders.component';
import { circuitProfile } from './circuit-profile';
import { CircuitRoomComponent } from './circuit-room.component';
import { RaceBoardComponent } from './race-board.component';
import { RaceResultComponent } from './race-result.component';
import { SpeedometerComponent } from '../hud/speedometer/speedometer.component';

@Component({
  selector: 'app-circuit',
  standalone: true,
  imports: [CameraHintComponent, CircuitLeadersComponent, CircuitRoomComponent, DevMenuComponent, PauseMenuComponent, RaceBoardComponent, RaceResultComponent,
    SectorSplitComponent, SpeedometerComponent],
  templateUrl: './circuit.component.html',
  styleUrl: './circuit.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: RaceHost, useExisting: CircuitService }],
})
export class CircuitComponent {
  readonly game = inject(CircuitService);
  readonly settings = inject(GameStateService);
  protected readonly controls = inject(ControlsService);
  readonly time = raceTime;
  readonly cars = circuitVehicles;
  readonly attributes = driftStats;
  readonly altitude = signal(false);
  readonly profile = computed(() => this.game.ready() ? circuitProfile(circuitPack().track) : null);
  readonly skins = SUPERBIKE_RACE_PAINTS.map((paint, i) => ({
    paint,
    name: ['#27 · Laranja', '#52 · Azul', '#84 · Verde', '#36 · Roxa', '#19 · Amarela'][i],
    panel: `${i % 2 * 100}% ${Math.floor(i / 2) * 336 / (1024 - 336) * 100}%`,
    number: `${18 - (600 + i % 3 * 168) / 4}px ${16 - (760 + Math.floor(i / 3) * 168) / 4}px`,
  }));
  readonly skinName = computed(() => this.skins.find(skin => skin.paint === this.game.racePaint())!.name);
  readonly setup = this.game.setup;
  private readonly icons = inject(CarIconService);
  readonly carIcon = computed(() => {
    this.icons.iconRendered();
    const { id, livery } = this.game.vehicleEntry();
    return this.icons.getIcon(id, livery ?? 0xeeeeee, id === 'superbike' ? 'bike' : 'iso');
  });
  readonly dyno = computed(() => {
    const stats = computeTrueStats(this.game.vehicleSpec());
    return { speed: (stats.trueMaxSpeed * 3.6).toFixed(1), time: Number.isFinite(stats.time100)
      ? stats.time100.toFixed(2).replace('.', ',') + ' s' : '—' };
  });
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
