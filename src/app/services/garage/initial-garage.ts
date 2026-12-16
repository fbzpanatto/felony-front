import { VehicleType } from '../../models/types';
import { CONFIG } from '../../models/constants';
import { AuthService } from '../auth.service';
import { environment } from '../../../environments/environment';
import { newStoredVehicle } from './stored-vehicle';
import type { GarageService } from '../garage.service';

type GarageState = Pick<GarageService, 'storedCars' | 'activeVehicleId' | 'unlockedVehicles' | 'purchasedSlots' | 'DEFAULT_UNLOCKED_VEHICLES' | 'maxPfPerVehicle'>;

function setupInitialCars(garage: GarageState): void {
  if (garage.storedCars().length === 0) {
    // Offline apenas: ids locais. Online, o servidor já criou as duas
    // instâncias no registro (regra: conta nova = sedan + hatch, sedan ativo).
    const novoCarro = (type: VehicleType, localId: string) => newStoredVehicle(
      (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : localId,
      type,
    );
    const sedan = novoCarro('sedan', 'local-sedan');
    const hatch = novoCarro('hatch', 'local-hatch');
    garage.storedCars.set([sedan, hatch]);
    garage.activeVehicleId.set(sedan.id);
  }
}

export function loadInitialGarage(garage: GarageState, auth: AuthService): void {
  // Estado inicial honesto, igual em dev e produção: 4 vagas (baseSlots),
  // 2 ocupadas pelos carros iniciais. Nada de desbloqueios/dinheiro de
  // teste — para testar com recursos, use uma conta real (vem do backend).
  garage.unlockedVehicles.set([...garage.DEFAULT_UNLOCKED_VEHICLES]);
  garage.purchasedSlots.set(0);
  garage.storedCars.set([]);
  garage.activeVehicleId.set(null);
  setupInitialCars(garage);
  applyDevModeOverrides(garage, auth);
}

export function applyDevModeOverrides(garage: GarageState, auth: AuthService): void {
  // Só OFFLINE. Com sessão, o estado é o do servidor — e os ids `dev-*` não
  // passam nas validações de UUID (equipar peça daria 400 no backend).
  if (!environment.production && !auth.autenticado()) {
    const allTypes = Object.keys(CONFIG.VEHICLES) as VehicleType[];
    const testStored = allTypes.map((type, idx) =>
      newStoredVehicle(`dev-${type}-${idx}`, type, garage.maxPfPerVehicle));
    garage.storedCars.set(testStored);
    garage.activeVehicleId.set(testStored.find(car => car.type === 'sedan')?.id ?? null);
    garage.unlockedVehicles.set(allTypes);
    garage.purchasedSlots.set(allTypes.length);
  }
}
