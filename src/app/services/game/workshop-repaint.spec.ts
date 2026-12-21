import * as THREE from 'three';
import { BAVARIAN_SPECIAL, VEHICLE_PAINTS, SUPERBIKE_SOLID_PAINTS } from '../../models/vehicle-paints';
import { Vehicle } from '../../models/vehicle';
import { GarageService } from '../garage.service';
import { FIXED_COLORS } from '../vehicles/factory/vehicle-mix';
import { registerRepaint } from '../vehicles/stylized/kaido/glb';
import { workshopRepaint } from './player-spawn';

describe('workshopRepaint', () => {
  const palette = FIXED_COLORS.pickup!;

  function car(color: number, live: boolean): { v: Vehicle; painted: number[] } {
    const v = Object.create(Vehicle.prototype) as Vehicle;
    v.type = 'pickup';
    v.color = color;
    v.instanceId = 'car-1';
    v.body = new THREE.Group();
    const painted: number[] = [];
    if (live) registerRepaint(v.body, hex => painted.push(hex));
    return { v, painted };
  }

  it('paints a different palette colour and keeps it on the garage car', () => {
    const garage = jasmine.createSpyObj<GarageService>('GarageService', ['salvarPintura']);
    for (let i = 0; i < 20; i++) {
      const { v, painted } = car(palette[0], true);
      workshopRepaint(garage, v, () => i / 20);
      expect(painted.length).toBe(1);
      expect(palette).toContain(v.color);
      expect(v.color).not.toBe(palette[0]);
      expect(painted[0]).toBe(v.color);
      expect(garage.salvarPintura).toHaveBeenCalledWith('car-1', v.color);
    }
  });

  it('offers only the four solids even when the stolen Superbike has a race design', () => {
    const garage = jasmine.createSpyObj<GarageService>('GarageService', ['salvarPintura']);
    for (const color of FIXED_COLORS.superbike!) {
      const available = SUPERBIKE_SOLID_PAINTS.filter(hex => hex !== color);
      for (const [index, expected] of available.entries()) {
        const { v, painted } = car(color, true);
        v.type = 'superbike';
        workshopRepaint(garage, v, () => (index + 0.5) / available.length);
        expect(v.color).toBe(expected);
        expect(painted).toEqual([expected]);
        expect(garage.salvarPintura).toHaveBeenCalledWith('car-1', expected);
      }
    }
  });

  it('only selects solid Bavarian paints during an escape', () => {
    const garage = jasmine.createSpyObj<GarageService>('GarageService', ['salvarPintura']);
    const choices = VEHICLE_PAINTS.bavarian;
    for (const [i, color] of choices.entries()) {
      const { v, painted } = car(BAVARIAN_SPECIAL, true);
      v.type = 'bavarian';
      workshopRepaint(garage, v, () => (i + 0.5) / choices.length);
      expect(painted).toEqual([color]);
    }
  });

  it('preserves stored colours on cars with a fixed livery', () => {
    const garage = jasmine.createSpyObj<GarageService>('GarageService', ['salvarPintura']);
    for (const type of ['muscle', 'apex', 'powerrage', 'ttrscup', 'chevette', 'dmc', 'ronin'] as const) {
      const { v, painted } = car(0x112233, true);
      v.type = type;
      expect(FIXED_COLORS[type]?.length).toBe(1);
      workshopRepaint(garage, v);
      expect(painted).toEqual([]);
      expect(v.color).toBe(0x112233);
    }
    expect(garage.salvarPintura).not.toHaveBeenCalled();
  });

  it('leaves a car that cannot repaint live untouched', () => {
    const garage = jasmine.createSpyObj<GarageService>('GarageService', ['salvarPintura']);
    const { v } = car(palette[0], false);
    workshopRepaint(garage, v);
    expect(v.color).toBe(palette[0]);
    expect(garage.salvarPintura).not.toHaveBeenCalled();
  });
});
