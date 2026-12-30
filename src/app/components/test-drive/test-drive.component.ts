import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, viewChild, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom, timeout } from 'rxjs';
import { CONFIG } from '../../models/constants';
import { clockText, daySegment } from '../../models/daytime';
import { VehicleType } from '../../models/types';
import { PlayerApiService } from '../../services/api/player-api.service';
import { CarIconService } from '../../services/car-icon.service';
import { AudioService } from '../../services/audio.service';
import { AuthService } from '../../services/auth.service';
import { GameLoopService } from '../../services/game-loop.service';
import { destinations, DriveSettings } from '../../services/game/test-drive';
import { bavarianSound, bavarianSounds } from '../../services/game/dev-trials';
import { FIXED_COLORS } from '../../services/vehicles/factory/vehicle-mix';

@Component({
  standalone: true,
  selector: 'app-test-drive',
  imports: [FormsModule],
  templateUrl: './test-drive.component.html',
  styleUrl: './test-drive.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TestDriveComponent {
  private readonly api = inject(PlayerApiService);
  private readonly audio = inject(AudioService);
  private readonly auth = inject(AuthService);
  readonly loop = inject(GameLoopService);
  readonly cars = input<readonly { id: VehicleType; name: string }[]>([]);
  private readonly icons = inject(CarIconService);
  private readonly grid = viewChild<ElementRef<HTMLElement>>('grid');
  readonly pickerOpen = signal(false);
  readonly shortNames: Partial<Record<VehicleType, string>> = {
    dmc: 'DMC Time',
    semi: 'Cavalo mec.',
  };
  readonly vehicles = computed<readonly { id: VehicleType; name: string }[]>(() => [
    ...this.cars(),
    { id: 'semi', name: 'Cavalo mecânico' },
    { id: 'interceptor', name: 'Patrulha' },
    { id: 'interceptor-c5', name: 'Interceptor C5' },
    { id: 'swat', name: 'Blindado SWAT' },
  ]);
  readonly hours = Array.from({ length: 48 }, (_, i) => {
    const hour = i / 2;
    return { hour, label: `${clockText(hour)} · ${daySegment(hour).toLocaleLowerCase('pt-BR')}` };
  });
  readonly destinations = destinations;
  readonly bavarianSound = bavarianSound;
  readonly bavarianSounds = bavarianSounds;
  readonly busy = signal(false);
  readonly error = signal('');
  readonly settings: DriveSettings = {
    vehicle: 'sedan', startHour: CONFIG.DAY_START, upgraded: false, traffic: true, police: true,
    destination: this.auth.testDrive()?.destination ?? 'exit',
  };

  openPicker(): void {
    this.pickerOpen.set(true);
    requestAnimationFrame(() => {
      const selected = this.grid()?.nativeElement.querySelector<HTMLInputElement>('input:checked');
      selected?.focus({ preventScroll: true });
      selected?.scrollIntoView({ block: 'nearest' });
    });
  }

  photo(type: VehicleType): string {
    this.icons.iconRendered();
    return this.icons.getIcon(type, this.paint(type));
  }

  private paint(type: VehicleType): number {
    return FIXED_COLORS[type]?.[0] ?? 0xff2e88;
  }

  async submit(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      if (this.auth.testDrive()) {
        if (!await this.loop.teleportTest(this.settings.destination)) {
          this.error.set('Teleporte indisponível. Confira se está em um veículo e tente novamente.');
        }
        return;
      }
      const session = this.auth.sessaoAtual;
      this.audio.init();
      this.audio.resume();
      const drive = await firstValueFrom(this.api.startTestDrive(this.settings).pipe(timeout(12000)));
      if (session !== this.auth.sessaoAtual || !this.auth.isTester()) return;
      this.auth.testDrive.set(drive);
      await this.loop.startGame(drive.vehicle, this.paint(drive.vehicle));
    } catch {
      this.error.set('Teste indisponível. Confira sua conexão e permissão.');
    } finally {
      this.busy.set(false);
    }
  }
}
