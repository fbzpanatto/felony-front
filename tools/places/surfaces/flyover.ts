import assert from 'node:assert/strict';
import { Vehicle } from '../../../src/app/models/vehicle';
import { flyoverAt, flyoverReaches, flyoverToeM, type StreetFlyover } from '../../../src/app/models/world-overpasses';
import { overpassGeometry, overpassTile, TOP_LIFT } from '../../../src/app/services/city/street-overpass';
import { rideStreetDeck, setOrganicSurfaces } from '../../../src/app/services/game/vehicle-support';
import { rideStreetOverpass, streetOverpassY } from '../../../src/app/services/game/street-overpass-support';
import { Audit, triangles } from './oracle';

export function inspectFlyover(f: StreetFlyover, tolerance: number) {
  const origin = { x: f.cx, z: f.cz };
  const batches = overpassGeometry(overpassTile(f), origin);
  const deck = batches.get('pilotAsphaltTile');
  assert(deck);
  setOrganicSurfaces({ riverDeckAt: () => false, overpassAt(x,z,out) {
    if (!flyoverReaches(f,x,z)) return false;
    out.flyover = f;
    flyoverAt(f,x,z,out);
    return true;
  } });
  try {
    const car = new Vehicle('player','sedan',0);
    car.pos.set(f.cx,f.cz);
    car.angle = Math.atan2(f.dx,f.dz);
    car.deckLevel = 0;
    assert(!rideStreetOverpass(car), 'Car below was captured by flyover');
    car.deckLevel = 1;
    assert(rideStreetOverpass(car) && car.roadY > 0, 'Car on flyover lost its deck');
    const toe = flyoverToeM(f);
    for (const sign of [-1,1]) {
      car.angle = Math.atan2(sign*f.dx,sign*f.dz);
      for (let s = -Math.ceil(toe)-1; s <= Math.ceil(toe)+1; s += .25) {
        car.pos.set(f.cx+sign*s*f.dx,f.cz+sign*s*f.dz);
        rideStreetDeck(car);
        assert.equal(car.deckLevel, Math.abs(s) < toe ? 1 : 0);
        assert(Number.isFinite(car.roadY) && Number.isFinite(car.roadGrade));
      }
    }
    const audit = new Audit('organic-overpass', (x,z) => streetOverpassY(x,z)+TOP_LIFT, tolerance);
    let id = 0;
    for (const face of triangles(deck)) {
      for (const p of face) { p.x += f.cx; p.z += f.cz; }
      audit.center(String(id),face);
      const [a,b,c] = face;
      audit.edge(String(id),face);
      audit.edge(String(id),[b,c,a]);
      audit.edge(String(id++),[c,a,b]);
    }
    return audit.report();
  } finally {
    setOrganicSurfaces(null);
    for (const geometry of batches.values()) geometry.dispose();
  }
}
