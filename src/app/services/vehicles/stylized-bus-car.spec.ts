import { CONFIG } from '../../models/constants';
import { wheelSlotsFor } from './factory/wheels';
import { getStylizedRigModule } from './stylized/registry';
import { PAINT, VEHICLE_PAINTS } from '../../models/vehicle-paints';
import { Vehicle } from '../../models/vehicle';
import { BUS_GLB } from './stylized/bus-glb';

describe('bus GLB', () => {
  const spec = CONFIG.VEHICLES.bus;
  const glbSlots = wheelSlotsFor('bus', spec);

  it('uses masked shader paint for the four plain fleet colours', () => {
    expect(BUS_GLB.shaderPaint).toBeTrue();
    expect(BUS_GLB.paintMap).toBeDefined();
    expect(BUS_GLB.liveries).toBeUndefined();
    expect(BUS_GLB.variants).toBe(VEHICLE_PAINTS.bus);
    expect(VEHICLE_PAINTS.bus).toEqual([PAINT.blue, PAINT.gold, PAINT.graphite, PAINT.red]);
    for (const color of VEHICLE_PAINTS.bus) {
      const bus = new Vehicle('traffic', 'bus', color, { liveryId: 6 });
      expect(bus.color).toBe(color);
      expect(bus.geoOpt.liveryId).toBeUndefined();
    }
  });

  it('registers the bus module', () => {
    expect(getStylizedRigModule('bus')).not.toBeNull();
  });

  it('aligns the two production axles to the GLB fitted inside the procedural envelope', () => {
    expect(glbSlots.length).toBe(4);
    expect(glbSlots.filter(slot => slot.front).length).toBe(2);
    const front = glbSlots.find(slot => slot.front)!;
    const rear = glbSlots.find(slot => !slot.front)!;
    expect((front.z - rear.z) / 0.5188).toBeCloseTo(11.96, 2);
    expect(Math.abs(front.x) / 0.32665).toBeCloseTo(3.48, 2);
    expect(front.r / 0.19173).toBeCloseTo(3.2, 2);
  });
});
