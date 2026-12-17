import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom, timeout } from 'rxjs';
import { VehicleType } from '../../models/types';
import { PlayerApiService } from '../../services/api/player-api.service';
import { AudioService } from '../../services/audio.service';
import { AuthService } from '../../services/auth.service';
import { GameLoopService } from '../../services/game-loop.service';
import { destinations, DriveSettings } from '../../services/game/test-drive';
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
  readonly destinations = destinations;
  readonly busy = signal(false);
  readonly error = signal('');
  readonly settings: DriveSettings = {
    vehicle: 'sedan', upgraded: false, traffic: true, police: true,
    destination: this.auth.testDrive()?.destination ?? 'exit',
  };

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
      await this.loop.startGame(drive.vehicle, FIXED_COLORS[drive.vehicle]?.[0] ?? 0xff2e88);
    } catch {
      this.error.set('Teste indisponível. Confira sua conexão e permissão.');
    } finally {
      this.busy.set(false);
    }
  }
}
