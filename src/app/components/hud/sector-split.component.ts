import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { raceTime } from '../../services/challenges/drift-ranking';
import { Sectors, deltaTime } from '../../services/challenges/sectors';

@Component({
  selector: 'app-sector-split',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (split(); as split) {
      <div role="status" [class.ahead]="split.delta !== null && split.delta < 0" [class.behind]="split.delta !== null && split.delta > 0">
        Setor {{ split.sector }} <b>{{ split.delta === null ? time(split.timeMs) : deltaTime(split.delta) }}</b>
      </div>
    }
  `,
  styles: `
    div { margin-top: .7em; }
    b { margin-left: .4em; font-size: 1.35em; color: white; }
    .ahead b { color: var(--lime); }
    .behind b { color: var(--danger); }
  `,
})
export class SectorSplitComponent {
  readonly split = inject(Sectors).split;
  readonly time = raceTime;
  readonly deltaTime = deltaTime;
}
