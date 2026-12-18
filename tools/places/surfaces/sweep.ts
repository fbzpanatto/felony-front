import assert from 'node:assert/strict';
import type { Vector3 } from 'three';
import { Vehicle } from '../../../src/app/models/vehicle';
import type { RealRoad } from '../../../src/app/services/places/real-road/real-road';
import { intersect, type Face } from './oracle';

export function sweep(name: string, road: RealRoad, owners: Map<number,string>, ends: Map<number,Vector3[]>,
                      support: (car: Vehicle) => void, tolerance: number, approach: Face[]) {
  const car = new Vehicle('player','sedan',0);
  const span = name === 'mountain' ? car.wheelbase : 2*car.halfLen;
  const patch = name.startsWith('drift-') ? .08 : 0;
  const peaks: Record<string,{ value: number; i: number; x: number; z: number; speed: number; heading: number }> = {};
  let transitions = 0, poses = 0, failures = 0, approachHits = 0;
  const skipped = new Set<number>();

  function height(i: number, x: number, z: number) {
    for (let j = i-4; j <= i+3; j++) {
      const quad = ends.get(j);
      if (!quad) continue;
      const [a,c,b,d] = quad;
      const y = intersect([a,b,c],x,z) ?? intersect([b,d,c],x,z);
      if (y !== null) return y;
    }
    for (const face of approach) {
      const y = intersect(face,x,z);
      if (y === null) continue;
      approachHits++;
      return y;
    }
    return null;
  }

  for (const [i, [a,c]] of ends) {
    if (!ends.has(i-1) && !approach.length) continue;
    const {tx,tz,layout} = road.sections[i], prev = road.sections[i-1];
    if (owners.get(i-1) === owners.get(i) && layout.structure === prev.layout.structure &&
        tx*prev.tx+tz*prev.tz > Math.cos(Math.PI/180)) continue;
    transitions++;
    for (const speed of [30,60,100]) for (const heading of [0,90,180,270]) {
      const angle = Math.atan2(tx,tz)+heading*Math.PI/180;
      const dx = Math.sin(angle), dz = Math.cos(angle);
      let previousGrade = NaN, previousY = NaN, previousDelta = NaN;
      for (let frame = -2; frame <= 2; frame++) {
        const distance = frame*speed/3.6/60;
        const x = (a.x+c.x)/2+distance*tx, z = (a.z+c.z)/2+distance*tz;
        car.pos.set(x,z);
        car.angle = angle;
        car.roadY = (a.y+c.y)/2;
        support(car);
        const {roadY,roadGrade} = car;
        assert(Number.isFinite(roadY+roadGrade), name+' '+i);
        poses++;
        function peak(key: string, value: number) {
          if (Number.isFinite(value) && (!peaks[key] || value > peaks[key].value)) peaks[key] = { value,i,x,z,speed,heading };
        }
        const delta = roadY-previousY;
        peak('gradeChange', Math.abs(roadGrade-previousGrade));
        peak('verticalAcceleration', Math.abs(delta-previousDelta)*3600);
        previousGrade = roadGrade;
        previousDelta = delta;
        previousY = roadY;
        for (const side of [-1,1]) {
          const at = (d: number) => height(i,x+d*dx,z+d*dz);
          const offset = side*span/2;
          const front = at(offset+patch), rear = patch ? at(offset-patch) : front;
          if (front === null || rear === null) {
            console.error("Missing axle", name,i,frame,heading,x+offset*dx,z+offset*dz);
            skipped.add(i);
            continue;
          }
          const error = Math.abs(roadY+offset*roadGrade-(front+rear)/2);
          peak('axleError',error);
          if (error > tolerance) failures++;
        }
      }
    }
  }
  assert(transitions);
  return { name, transitions, poses, approachHits, failures, skipped: [...skipped], peaks };
}
