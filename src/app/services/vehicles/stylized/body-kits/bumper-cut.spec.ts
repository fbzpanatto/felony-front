import { Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { KIT_CARS, type KitCar } from '../../../../models/body-kit';
import { clearScuffs, prepareDamage, repairFinish, scuffPaint } from '../../../../models/paint-scuffs';
import { Vehicle } from '../../../../models/vehicle';
import { FIXED_COLORS } from '../../factory/vehicle-mix';
import { newStoredVehicle } from '../../../garage/stored-vehicle';
import { wheelSlotsFor } from '../../factory/wheels';
import { getStylizedRigModule } from '../registry';
import { bumperSeats } from './bumper-cut';
import { syncBodyKit } from './live';
import { BodyKitPreview } from './preview';

async function setup(type: KitCar) {
  const car = new Vehicle('player',type,FIXED_COLORS[type]![0],{player:true,instanceId:'custom'});
  const module = getStylizedRigModule(type)!;
  const lamps = {head:new MeshStandardMaterial(),tail:new MeshStandardMaterial(),blinker:new MeshStandardMaterial()};
  const rig = module.build({spec:car.spec,slots:wheelSlotsFor(type,car.spec),lamps,bodyColor:car.color});
  await module.ready!();
  car.mesh = new Group();
  car.body = rig.root;
  car.mesh.add(car.body);
  car.wheels = rig.refs.wheels;
  car.frontWheelPivots = rig.refs.frontWheelPivots;
  return {car, body:car.body.getObjectByName('body') as Mesh};
}

describe('Replacement bumpers',()=>{
  it('removes both stock ends, preserves separate trim and restores every factory shell',async()=>{
    const v = new Vector3();
    for (const type of KIT_CARS) {
      const {car,body} = await setup(type);
      const stock = body.geometry;
      const preview = new BodyKitPreview(type,car.body,[],[]);
      const seats = bumperSeats(type);
      preview.show('Street',car.color);
      const fitted = body.geometry;
      if (seats) {
        expect(fitted).withContext(type).not.toBe(stock);
        body.updateWorldMatrix(true,false);
        const position = fitted.getAttribute('position');
        const index = fitted.getIndex()!;
        let leaks = 0;
        for (let i=0;i<index.count;i++) {
          v.fromBufferAttribute(position,index.getX(i)).applyMatrix4(body.matrixWorld).multiplyScalar(1000);
          const cut = seats[v.z>0?0:1];
          if (v.y<cut.height-.01 && Math.abs(v.z)>cut.back+.01) leaks++;
        }
        expect(leaks).withContext(type).toBe(0);
        expect(fitted.getAttribute('uv').count).toBe(position.count);
        expect(fitted.getAttribute('normal').count).toBe(position.count);
      } else {
        expect(fitted).withContext(type).toBe(stock);
      }
      preview.show('Sport',car.color);
      expect(body.geometry).toBe(fitted);
      preview.show('Original',car.color);
      expect(body.geometry).toBe(stock);
      preview.show('Street',car.color);
      expect(body.geometry).toBe(fitted);
      preview.show('Original',car.color);
    }
  },30000);

  for (const type of ['kanjo','hatch'] as const) {
    it('retains damage and glass through live swaps on '+type,async()=>{
      const {car,body} = await setup(type);
      const peer = await setup(type);
      const stock = body.geometry;
      const stored = newStoredVehicle('custom',type);
      const dented = () => {
        const pos = body.geometry.getAttribute('position'), rest = body.geometry.getAttribute('restPoint');
        return pos.array.some((v,i)=>Math.abs(v-rest.array[i])>.0001);
      };
      prepareDamage(car);
      car.hp *= .6;
      scuffPaint(car,car.spec.wid/2,0,30);
      expect(dented()).toBeTrue();
      for (const bodyKit of ['Sport','Street','Original'] as const) {
        syncBodyKit(car,{...stored,bodyKit});
        expect(car.body.getObjectByName('glb_glass')).toBeDefined();
        expect(dented()).toBeTrue();
        expect(peer.body.geometry).toBe(stock);
      }
      repairFinish(car);
      expect(dented()).toBeFalse();
      clearScuffs(car);
      expect(body.geometry).toBe(stock);
    });
  }
});
