import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { GameStateService } from '../../../services/game-state.service';

@Component({
  selector: 'app-police-instruments',
  standalone: true,
  imports: [DecimalPipe],
  templateUrl: './police-instruments.component.html',
  styleUrl: './police-instruments.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PoliceInstrumentsComponent {
  readonly state = inject(GameStateService);
  readonly levels = [0, 1, 2, 3, 4];
  readonly trafficSegments = Array.from({ length: 9 }, (_, i) => i);
  readonly trafficFills = computed(() => this.trafficSegments.map(segment =>
    Math.max(0, Math.min(100, (this.state.rush() * 9 - segment) * 100))));
  readonly wanted = computed(() => Math.floor(this.state.heat()));
  // Presentation only: both gameplay meters keep their existing rules.
  readonly pursuitBalance = computed(() => {
    const capture = Math.max(0, Math.min(100, this.state.busted()));
    const escape = Math.max(0, Math.min(100, this.state.evasionProgress()));
    return capture - escape;
  });
  readonly pursuitPosition = computed(() => 50 + this.pursuitBalance() / 2);
  readonly pursuitFillStart = computed(() => Math.min(50, this.pursuitPosition()));
  readonly pursuitFillWidth = computed(() => Math.abs(this.pursuitBalance()) / 2);
  readonly pursuitDescription = computed(() => {
    const balance = this.pursuitBalance();
    return balance === 0 ? 'Neutro' :
      `${Math.round(Math.abs(balance))}% rumo à ${balance > 0 ? 'captura' : 'liberdade'}`;
  });
}
