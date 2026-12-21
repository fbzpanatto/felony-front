import { PILOT_SITE } from '../../models/viaduct';
import { CONFIG } from '../../models/constants';
import { VehicleType } from '../../models/types';
import { hasSpecialPaint, SPECIAL_PAINTS, SUPERBIKE_SOLID_PAINTS, VEHICLE_PAINTS } from '../../models/vehicle-paints';
import { Vehicle } from '../../models/vehicle';
import { GameStateService } from '../game-state.service';
import { GarageService } from '../garage.service';
import { homeMarkerSpot } from '../city/service-markers';
import { FIXED_COLORS, fixedCarPaint } from '../vehicles/factory/vehicle-mix';
import { repaintBodyKit } from '../vehicles/stylized/body-kits/live';
import { repaintRig } from '../vehicles/stylized/kaido/glb';

export function createPlayerVehicle(
  garage: GarageService,
  gameState: GameStateService,
  vehicleType: VehicleType,
  color: number,
  instanceId: string,
  vehicleInstanceId: string | undefined,
): Vehicle {
  const fallback = vehicleType === 'superbike' && !SUPERBIKE_SOLID_PAINTS.some(c => c === color)
    ? SUPERBIKE_SOLID_PAINTS[0] : color;
  const stored = garage.getStoredCar(instanceId);
  const paint = hasSpecialPaint(vehicleType)
    ? stored?.paint ?? (stored && vehicleType !== 'tofu86' ? SPECIAL_PAINTS[vehicleType] : VEHICLE_PAINTS[vehicleType][0])
    : fixedCarPaint(vehicleType) ?? stored?.paint ?? fallback;
  return new Vehicle('player', vehicleType, paint, {
    player: true,
    customSpec: garage.getModifiedVehicleSpec(instanceId) || garage.getBaseVehicleSpec(vehicleType),
    instanceId: vehicleInstanceId,
  });
}

/** Workshop escape: a palette colour other than the current one, painted live and kept on the garage car. */
export function workshopRepaint(garage: GarageService, player: Vehicle, rand: () => number = Math.random): void {
  if (fixedCarPaint(player.type) !== undefined) return;
  const choices = player.type === 'superbike' ? SUPERBIKE_SOLID_PAINTS : FIXED_COLORS[player.type];
  const palette = (choices ?? []).filter(c => c !== player.color);
  if (!palette.length) return;
  const hex = palette[Math.floor(rand() * palette.length)];
  if (!player.body || !repaintRig(player.body, hex)) return;
  player.color = hex;
  if (player.instanceId) {
    garage.salvarPintura(player.instanceId, hex);
    repaintBodyKit(player);
  }
}

export function resolveStartVehicleType(garage: GarageService, instanceId: string): VehicleType {
  const storedCar = garage.getStoredCar(instanceId);
  if (storedCar) return storedCar.type;
  // Se não for um carro da garagem, o instanceId pode ser o ID base de um carro destrancado no CarDex (ex: 'shogun').
  if (CONFIG.VEHICLES[instanceId as VehicleType] && garage.isUnlocked(instanceId as VehicleType)) return instanceId as VehicleType;
  return garage.DEFAULT_STARTING_VEHICLE;
}

/** Half-width of the spawn square in chunks (±10 km): keeps run origin + 100 km frontier within float precision. */
const SPAWN_RANGE_CHUNKS = 125;

/** Every respawn starts at a random chunk; that chunk becomes the run's (0,0) for frontier km, home and the service grid. */
export function rollSpawnOrigin(gameState: GameStateService, rand: () => number = Math.random, nearViaduct = false): void {
  if (nearViaduct) {
    gameState.homeChunkX.set(PILOT_SITE.J0.i - 1);
    gameState.homeChunkY.set(PILOT_SITE.J0.j);
    return;
  }
  const pick = () => Math.floor(rand() * (2 * SPAWN_RANGE_CHUNKS + 1)) - SPAWN_RANGE_CHUNKS;
  gameState.homeChunkX.set(pick());
  gameState.homeChunkY.set(pick());
}

export function placeAtHome(player: Vehicle, gameState: GameStateService): void {
  const rw = CONFIG.ROAD_W / 2;
  const half = CONFIG.CHUNK / 2;
  const spot = homeMarkerSpot(gameState, rw, half, { gx: 0, gz: 0, isXRoad: false, side: 1 });
  const gx = gameState.homeChunkX() * CONFIG.CHUNK + spot.gx;
  const gz = gameState.homeChunkY() * CONFIG.CHUNK + spot.gz;

  player.pos.set(gx, gz);
  player.angle = spot.isXRoad ? (spot.side < 0 ? Math.PI / 2 : -Math.PI / 2) : (spot.side > 0 ? 0 : Math.PI);
}
