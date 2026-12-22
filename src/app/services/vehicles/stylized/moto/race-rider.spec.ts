import * as T from 'three';
import { CONFIG } from '../../../../models/constants';
import { SUPERBIKE_RACE_PAINTS } from '../../../../models/vehicle-paints';
import { BIKE_LEAN_LIMIT } from '../../../../models/vehicle-suspension';
import { wheelSlotsFor } from '../../factory/wheels';
import { MOTO_KIT } from './glb';
import { RaceRider } from './race-rider';
import { Joint, SIDE_JOINTS } from './rider-mesh';
import { riderSuitReady } from './rider-suit';

describe('Interlagos Superbike rider', () => {
  beforeAll(async () => { await riderSuitReady(); });

  function mount(paint: number = SUPERBIKE_RACE_PAINTS[0]) {
    const spec = CONFIG.VEHICLES.superbike;
    const lamp = new T.MeshStandardMaterial();
    const rig = MOTO_KIT.build({
      spec, slots: wheelSlotsFor('superbike', spec), bodyColor: paint,
      lamps: { head: lamp, tail: lamp, blinker: lamp },
    });
    const pivot = rig.refs.frontWheelPivots[0];
    const rider = new RaceRider(rig.root, pivot, paint);
    return { rider, pivot, bike: rig.root, bones: rider.mesh.skeleton.bones };
  }

  it('shares the character mesh and atlas while keeping each racing number and pose independent', () => {
    const riders = SUPERBIKE_RACE_PAINTS.map(mount);
    const { rider } = riders[0];
    const maps = riders.map(({ rider }) => (rider.mesh.material as T.MeshStandardMaterial).map!);
    expect(rider.mesh.geometry.index!.count / 3).toBeLessThanOrEqual(1500);
    expect(riders.every(r => r.rider.mesh.geometry === rider.mesh.geometry)).toBeTrue();
    expect(maps.every(map => map.source === maps[0].source)).toBeTrue();
    expect(new Set(maps.map(map => map.offset.toArray().join())).size).toBe(riders.length);
    rider.update(-BIKE_LEAN_LIMIT, 34, false, .2);
    expect(riders[1].bones[Joint.Helmet].position.x).toBe(0);
    const again = mount();
    expect(again.rider.mesh.material).toBe(rider.mesh.material);
    rider.dispose();
    expect(rider.mesh.parent).toBeNull();
    expect(again.rider.mesh.parent).toBe(again.bike);
  });

  it('banks with the chassis, opens the inside knee, grips the moving bars and keeps both boots planted', () => {
    const { rider, pivot, bike, bones } = mount();
    bike.updateMatrixWorld(true);
    const grips = [0, SIDE_JOINTS].map(i => pivot.worldToLocal(bones[Joint.Glove + i].position.clone()));
    const boots = [0, SIDE_JOINTS].map(i => bones[Joint.Boot + i].position.clone());
    const p = new T.Vector3();
    for (const side of [-1, 1]) {
      pivot.rotation.y = side * .25;
      rider.update(-side * BIKE_LEAN_LIMIT, 29, false, .4);
      bike.updateMatrixWorld(true);
      expect(side * bike.rotation.z).toBeLessThan(-.5);
      expect(side * bones[Joint.Helmet].position.x).toBeGreaterThan(.1);
      const inside = side > 0 ? SIDE_JOINTS : 0;
      expect(side * bones[Joint.Thigh + inside].position.x).toBeGreaterThan(.4);
      for (const [i, offset] of [0, SIDE_JOINTS].entries()) {
        expect(bones[Joint.Boot + offset].position.equals(boots[i])).toBeTrue();
        const glove = bones[Joint.Glove + offset].getWorldPosition(p);
        expect(glove.distanceTo(pivot.localToWorld(grips[i].clone()))).toBeLessThan(1e-6);
      }
      const attr = rider.mesh.geometry.getAttribute('position');
      let clearance = Infinity;
      for (let i = 0; i < attr.count; i++) {
        rider.mesh.getVertexPosition(i, p).applyMatrix4(rider.mesh.matrixWorld);
        clearance = Math.min(clearance, p.y);
      }
      expect(clearance).toBeGreaterThan(.02);
    }
    rider.update(0, 0, false, 1);
    expect(bike.rotation.z).toBeCloseTo(0);
    expect(bones[Joint.Helmet].position.x).toBeCloseTo(0);
  });

  it('tucks at speed and sits up again under braking', () => {
    const { bones, rider } = mount();
    const helmet = bones[Joint.Helmet];
    const start = helmet.position.clone();
    rider.update(0, 42, false, 1);
    const tuck = helmet.position.clone();
    expect(tuck.y).toBeLessThan(start.y - .1);
    expect(tuck.z).toBeGreaterThan(start.z);
    rider.update(0, 42, true, .7);
    expect(helmet.position.y).toBeGreaterThan(tuck.y + .07);
  });
});
