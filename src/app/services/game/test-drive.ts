import type { VehicleSpec, VehicleType } from '../../models/types';
import { CAMPOS_TOP } from '../../models/world-descriptor';
import type { CityService } from '../city.service';
import { sp070DevSpot } from '../places/sp070/sp070-dev-spots';
import { sectionAt } from '../places/sp070/sp070-sites';
import { LANE_WIDTH } from '../places/real-road/real-road';

export const destinations = [
  { id: 'exit', label: 'Início da SP-070' },
  { id: 'junction', label: 'Início da SP-123' },
  { id: 'toll', label: 'Pedágio de Caçapava · km 114' },
  { id: 'summit', label: 'Topo da Serra de Campos' },
  { id: 'entrance', label: 'Entrada de Campos do Jordão' },
] as const;
export type Destination = typeof destinations[number]['id'];
export interface DriveSettings {
  vehicle: VehicleType;
  upgraded: boolean;
  startHour: number;
  traffic: boolean;
  police: boolean;
  destination: Destination;
}
export interface TestDrive extends DriveSettings { spec: VehicleSpec }

export async function prepareDestination(city: CityService, id: Destination) {
  if (id === 'exit' || id === 'toll' || id === 'junction') {
    const kind = id === 'exit' ? 'start' : id === 'toll' ? 'cacapava' : 'sp123';
    const road = await city.placeRoadReady(kind);
    return road && sp070DevSpot(road, kind);
  }
  const town = city.town;
  const world = town?.at(CAMPOS_TOP.x, CAMPOS_TOP.z);
  if (!town || !world?.route) return null;
  const s = sectionAt(world.route.sections, id === 'summit' ? 400 : 30);
  const offset = Math.min(LANE_WIDTH / 2, s.radius / 2);
  const x = CAMPOS_TOP.x + s.p.x + s.tz * offset;
  const z = CAMPOS_TOP.z + s.p.z - s.tx * offset;
  if (!await town.prepare(x, z)) return null;
  return { x, z, angle: Math.atan2(-s.tx, -s.tz) };
}
