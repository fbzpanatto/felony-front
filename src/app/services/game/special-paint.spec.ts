import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import { specialPaintIndex } from '../../models/traffic-brands';
import { SPECIAL_PAINTS, SpecialPaintType, VEHICLE_PAINTS } from '../../models/vehicle-paints';
import { GameStateService } from '../game-state.service';
import { GarageService } from '../garage.service';
import { newStoredVehicle } from '../garage/stored-vehicle';
import { specialTrafficPaint } from '../traffic/traffic-paint';
import { wheelSlotsFor } from '../vehicles/factory/wheels';
import { repaintRig } from '../vehicles/stylized/kaido/glb';
import { getStylizedRigModule } from '../vehicles/stylized/registry';
import { createPlayerVehicle } from './player-spawn';

for (const type of Object.keys(SPECIAL_PAINTS) as SpecialPaintType[]) describe(`${type} paint`, () => {
  const palette = VEHICLE_PAINTS[type];
  const design = SPECIAL_PAINTS[type];

  it('splits 80% equally across the four solids and reserves 20% for the existing design', () => {
    const samples = Array.from({length: 1000}, (_, i) => specialTrafficPaint(type, specialPaintIndex(i / 1000)));
    for (const color of palette) expect(samples.filter(hex => hex === color).length).toBe(200);
    expect(samples.filter(hex => hex === design).length).toBe(200);
    expect(specialTrafficPaint(type, -1)).not.toBe(design);
  });

  it('keeps old and newly stored special cars, without granting one from the menu color', () => {
    const garage = jasmine.createSpyObj<GarageService>('garage', ['getStoredCar', 'getModifiedVehicleSpec', 'getBaseVehicleSpec']);
    const spawn = () => createPlayerVehicle(garage, {} as GameStateService, type, design, 'id', 'id');
    expect(spawn().color).toBe(palette[0]);
    const old = newStoredVehicle('id', type);
    garage.getStoredCar.and.returnValue(old);
    expect(spawn().color).toBe(type === 'tofu86' ? palette[0] : design);
    for (const paint of [...palette, design]) {
      garage.getStoredCar.and.returnValue({ ...old, paint });
      expect(spawn().color).toBe(paint);
    }
  });

  it('prevents an escape repaint from overwriting a special car in the garage', () => {
    const car = newStoredVehicle('id', type);
    const patchStoredCar = jasmine.createSpy('patchStoredCar');
    const garage: GarageService = Object.create(GarageService.prototype);
    Object.assign(garage, {
      getStoredCar: () => car, patchStoredCar, auth: { autenticado: () => false },
    });
    for (const paint of [undefined, design]) {
      car.paint = paint;
      garage.salvarPintura('id', palette[1]);
    }
    car.paint = palette[0];
    garage.salvarPintura('id', design);
    expect(patchStoredCar).not.toHaveBeenCalled();
    garage.salvarPintura('id', palette[1]);
    expect(patchStoredCar).toHaveBeenCalledTimes(1);
  });

  it('reuses geometry, the solid atlas and each material when a traffic rig changes paint', async () => {
    const module = getStylizedRigModule(type)!;
    const spec = CONFIG.VEHICLES[type];
    const lamp = new THREE.MeshStandardMaterial();
    const build = (bodyColor: number) => module.build({
      spec, slots: wheelSlotsFor(type, spec), bodyColor,
      lamps: { head: lamp, tail: lamp, blinker: lamp },
    });
    const a = build(design);
    const b = build(palette[0]);
    await module.ready!();
    const body = a.root.getObjectByName('body') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    const other = b.root.getObjectByName('body') as typeof body;
    const special = body.material;
    const solid = other.material;
    if (type === 'bavarian') {
      const map = special.map;
      if (!(map instanceof THREE.DataTexture)) throw new Error('Expected a Bavarian DataTexture');
      expect(map.generateMipmaps).toBeTrue();
      expect(map.colorSpace).toBe(THREE.SRGBColorSpace);
      expect(map.image.width).toBe(1024);
      expect(map.image.height).toBe(1024);
    }
    const rims = a.refs.wheels[0].material;
    if (type === 'tofu86') {
      expect(rims).not.toBe(b.refs.wheels[0].material);
      for (const role of ['tail', 'reverse', 'blinkL', 'blinkR']) {
        const lens = a.root.getObjectByName('glb_lamp_' + role) as THREE.Mesh;
        expect(lens.geometry.index!.count).withContext(role).toBeGreaterThan(0);
      }
    }
    expect(special).not.toBe(solid);
    if (type === 'moto') expect(special.map).toBe(solid.map);
    else expect(special.map).not.toBe(solid.map);
    expect(solid.map).toBeInstanceOf(THREE.DataTexture);
    for (const hex of [...palette, design]) {
      expect(repaintRig(a.root, hex)).toBeTrue();
      expect(body.geometry).toBe(other.geometry);
      expect(other.material).toBe(solid);
      expect(body.material.map).toBe(hex === design ? special.map : solid.map);
      if (type === 'tofu86') expect(a.refs.wheels[0].material).toBe(hex === design ? rims : b.refs.wheels[0].material);
    }
    expect(body.material).toBe(special);
    repaintRig(a.root, palette[0]);
    expect(body.material).toBe(solid);
  });
});
