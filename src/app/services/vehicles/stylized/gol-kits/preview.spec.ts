import * as T from 'three';
import { Vehicle } from '../../../../models/vehicle';
import { PAINT } from '../../../../models/vehicle-paints';
import { newStoredVehicle } from '../../../garage/stored-vehicle';
import { wheelSlotsFor } from '../../factory/wheels';
import { getStylizedRigModule } from '../registry';
import { repaintRig } from '../kaido/glb';
import { BODY_KITS, BodyKitPreview } from '../body-kits/preview';
import { syncBodyKit } from '../body-kits/live';
import { fitment } from './surface';

describe('Gol workshop body kits', () => {
  async function setup() {
    const car = new Vehicle('traffic', 'gol', PAINT.blue, { variant: 0 });
    const module = getStylizedRigModule('gol')!;
    const lamps = { head: new T.MeshBasicMaterial(), tail: new T.MeshBasicMaterial(), blinker: new T.MeshBasicMaterial() };
    const rig = module.build({ spec: car.spec, slots: wheelSlotsFor('gol',car.spec), lamps, bodyColor: car.color });
    await module.ready!();
    car.mesh = new T.Group();
    car.body = rig.root;
    car.mesh.add(car.body);
    car.wheels = rig.refs.wheels;
    car.frontWheelPivots = rig.refs.frontWheelPivots;
    car.rigSuspension();
    return { car, preview: new BodyKitPreview('gol',car.body,car.wheels,car.frontWheelPivots) };
  }

  it('only equips the active vehicle and restores its wheels after removing the kit', async () => {
    const { car } = await setup();
    car.instanceId = 'first';
    const stored = newStoredVehicle('first', 'gol');
    const original = car.wheels.map(w => w.scale.x);
    syncBodyKit(car, { ...stored, id: 'second', bodyKit: 'Street' });
    expect(car.body.getObjectByName('gol-kit-Street')).toBeUndefined();
    syncBodyKit(car, { ...stored, bodyKit: 'Sport' });
    const sport = car.body.getObjectByName('gol-kit-Sport');
    expect(sport).toBeDefined();
    syncBodyKit(car, { ...stored, bodyKit: 'Sport' });
    expect(car.body.getObjectByName('gol-kit-Sport')).toBe(sport);
    syncBodyKit(car, { ...stored, bodyKit: 'Original' });
    expect(car.body.getObjectByName('gol-kit-Sport')).toBeUndefined();
    expect(car.wheels.map(w => w.scale.x)).toEqual(original);
  });

  it('keeps a single kit on the suspended chassis and restores the original wheel track', async () => {
    const { car, preview } = await setup();
    const initial = car.body.children.slice();
    const hubs = () => car.wheels.map(w => w.getWorldPosition(new T.Vector3()));
    const original = hubs();
    const scales = car.wheels.map(w => w.scale.clone());
    expect(car.body.getObjectByName('body')).toBeDefined();
    for (const kit of ['Street','Sport','Street'] as const) {
      preview.show(kit,car.color);
      expect(car.body.children.length).toBe(initial.length+1);
      const parts = car.body.getObjectByName('gol-kit-'+kit)!;
      expect(parts.children.length).toBe(2);
      const bounds = new T.Box3().setFromObject(parts,true);
      expect(bounds.min.y).toBeGreaterThan(0);
      expect(bounds.min.z).toBeLessThan(-car.spec.len/2);
      expect(bounds.max.z).toBeGreaterThan(car.spec.len/2);
      expect(bounds.max.y).toBeGreaterThan(car.spec.hgt);
      hubs().forEach((hub,i) => {
        expect(hub.y).toBe(original[i].y);
        expect(hub.z).toBe(original[i].z);
        expect(Math.abs(hub.x)).toBeGreaterThan(Math.abs(original[i].x));
        const wheel = car.wheels[i];
        expect(wheel.scale.x).toBeGreaterThan(scales[i].x);
        expect(wheel.scale.y).toBe(scales[i].y);
        expect(wheel.scale.z).toBe(scales[i].z);
        const box = new T.Box3().setFromObject(wheel,true);
        const outer = Math.max(Math.abs(box.min.x), Math.abs(box.max.x));
        const inset = fitment[kit].halfWidth / 1000 - outer;
        expect(inset).toBeGreaterThan(0);
        expect(inset).toBeLessThan(.005);
      });
    }
    preview.show('Original',car.color);
    expect(hubs()).toEqual(original);
    expect(car.wheels.map(w => w.scale)).toEqual(scales);
    expect(car.body.children).toEqual(initial);
  });

  it('covers the factory rocker trim with painted panels on both sides', async () => {
    const { car, preview } = await setup();
    const stock = car.body.getObjectByName('body')!;
    for (const kit of BODY_KITS) {
      if (kit === 'Original') continue;
      preview.show(kit,car.color);
      car.mesh.updateMatrixWorld(true);
      const paint = car.body.getObjectByName('gol-kit-'+kit)!.children[0];
      for (const side of [-1,1]) {
        const ray = new T.Raycaster(new T.Vector3(),new T.Vector3(-side,0,0),0,1);
        for (const z of [-.85,-.7,-.4,0,.5,.86,.99]) {
          for (const y of [.345,.39,.425,.44]) {
            ray.ray.origin.set(1.5*side,y,z);
            const hit = ray.intersectObjects([stock,paint],false)[0];
            expect(hit?.object === paint).withContext(`${kit} side=${side} y=${y} z=${z}`).toBeTrue();
          }
        }
      }
    }
  });

  it('shares geometry across paints without recoloring another preview', async () => {
    const {car,preview} = await setup();
    for (const kit of BODY_KITS) {
      if (kit === 'Original') continue;
      const shell = () => car.body.getObjectByName('gol-kit-'+kit)!.children[0] as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
      preview.show(kit,PAINT.blue);
      const blue = shell();
      for (const color of [PAINT.sky, PAINT.brown, PAINT.wine, PAINT.blue]) {
        expect(repaintRig(car.body,color)).toBeTrue();
        preview.show(kit,color);
        expect(shell().geometry).toBe(blue.geometry);
        expect(shell().material.color.getHex()).toBe(color);
        expect(blue.material.color.getHex()).toBe(PAINT.blue);
      }
    }
  });
});
