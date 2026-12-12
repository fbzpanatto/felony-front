import { Component, inject, HostListener } from '@angular/core';
import { GarageService } from '../../services/garage.service';
import { GameStateService } from '../../services/game-state.service';
import { GameLoopService } from '../../services/game-loop.service';
import { CommonModule } from '@angular/common';
import { AuthService } from '../../services/auth.service';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-garage-manager',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './garage-manager.component.html',
  styleUrls: ['./garage-manager.component.scss']
})
export class GarageManagerComponent {
  public garage = inject(GarageService);
  public gameState = inject(GameStateService);
  public gameLoop = inject(GameLoopService);
  private readonly auth = inject(AuthService);

  public showDiscardMenu = false;
  public saving = false;
  public saveError = '';

  close() {
    if (this.saving) return;
    this.showDiscardMenu = false;
    this.saveError = '';
    this.garage.isGarageManagerModalOpen.set(false);
  }

  exitCar() {
    if (this.saving) return;
    this.gameState.toast('SAINDO DO CARRO...', '#2ff3ff');
    this.close();
    this.gameLoop.forceExitCar();
  }

  saveCar() {
    if (this.saving) return;
    this.saveError = '';
    if (this.gameLoop.isTemporaryPoliceCar()) {
      this.saveError = 'Viaturas não podem ser guardadas.';
      return;
    }
    const playerInstanceId = this.gameLoop.getPlayerInstanceId();
    if (playerInstanceId) {
      // O jogador está dirigindo seu próprio carro da garagem. Apenas o removemos da rua.
      this.gameLoop.despawnPlayerCar();
      this.garage.activeVehicleId.set(null);
      this.exitCar();
      this.gameState.toast('VEÍCULO DEVOLVIDO À GARAGEM!', '#3dff9e');
      return;
    }

    if (this.garage.isGarageFull()) {
      this.showDiscardMenu = true;
      return;
    }
    void this.storeCurrentCar();
  }

  discardAndSave(idToDiscard: string) {
    if (this.gameLoop.isTemporaryPoliceCar()) {
      this.saveError = 'Viaturas não podem ser guardadas.';
      return;
    }
    void this.storeCurrentCar(idToDiscard);
  }

  private async storeCurrentCar(replaceVehicleId?: string): Promise<void> {
    if (this.saving) return;
    this.saving = true;
    this.saveError = '';
    try {
      if (environment.production && !this.auth.autenticado()) {
        this.saveError = 'Entre na sua conta para guardar o veículo.';
        return;
      }
      const vehicle = this.gameLoop.currentVehicle;
      const receipt = this.gameLoop.getPlayerTheftReceipt();
      if (this.auth.autenticado() && !receipt) {
        this.saveError = 'O servidor ainda não confirmou o roubo deste veículo.';
        return;
      }
      const id = await this.garage.saveInstance(this.gameLoop.getPlayerType(), replaceVehicleId, receipt);
      if (!id) {
        this.saveError = 'Não foi possível guardar o veículo.';
        return;
      }
      this.gameLoop.finishVehicleRegistration(vehicle, id);
    } finally {
      this.saving = false;
    }
    this.close();
  }

  @HostListener('window:keydown', ['$event'])
  handleKeyDown(event: KeyboardEvent) {
    if (event.code === 'Escape') {
      this.close();
    }
  }
}
