import * as THREE from 'three';
import { Vehicle } from '../../models/vehicle';
import { GarageService } from '../garage.service';
import { FIXED_COLORS } from '../vehicles/factory/vehicle-mix';
import { registerRepaint } from '../vehicles/stylized/kaido/glb';
import { workshopRepaint } from './player-spawn';

describe('workshopRepaint', () => {
  const palette = FIXED_COLORS.muscle!;

  function car(color: number, live: boolean): { v: Vehicle; painted: number[] } {
    const v = Object.create(Vehicle.prototype) as Vehicle;
    v.type = 'muscle';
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

  it('leaves a car that cannot repaint live untouched', () => {
    const garage = jasmine.createSpyObj<GarageService>('GarageService', ['salvarPintura']);
    const { v } = car(palette[0], false);
    workshopRepaint(garage, v);
    expect(v.color).toBe(palette[0]);
    expect(garage.salvarPintura).not.toHaveBeenCalled();
  });
});
