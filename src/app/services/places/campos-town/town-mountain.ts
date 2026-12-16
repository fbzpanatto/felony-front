import { MathUtils } from 'three';
import { CAMPOS_TOP as TOP } from '../../../models/world-descriptor';
import { groundHeight, localAxis, mountainOrigin, roadMeters, surveys } from '../../challenges/mountain/campos-data';
import { realRoadSteps, type RealRoad, type RoadPoint } from '../real-road/real-road';

let cached: RealRoad | undefined;

export function* mountainSteps(): Generator<void, RealRoad, void> {
  if (cached) return cached;
  const properties = surveys.down.properties;
  const sections = properties.sections.map(section =>
    section.lanes === 1 ? { ...section, lanes: 2, travelLanes: 1 } : section);
  const points = localAxis(roadMeters).map(([x, z]): RoadPoint => [x, z]);
  const bendAxis = localAxis(properties.axisXY);
  const heights = roadMeters.map(p => p[2] - roadMeters[0][2]);
  const stations = points.map((_, i) => i === points.length - 1 ? properties.axisMeters : i * properties.stepMeters);
  const [x0,z0] = points.at(-1)!;
  const x1 = 4930 - TOP.x, z1 = -32220 - TOP.z;
  for (let i = 1; i <= 20; i++) {
    const t = i/20, u = 1-t;
    const x = i >= 16 ? x1 : x0*u**3 + 3*(x0+52)*t*u*u + 3*x1*t*t*u + x1*t**3;
    const z = z0*u**3 + 3*(z0+64)*t*u*u + 3*(z1-75)*t*t*u + z1*t**3;
    const [px,pz] = points.at(-1)!;
    stations.push(stations.at(-1)! + Math.hypot(x-px,z-pz));
    heights.push(-TOP.y - 8*t*u*u);
    points.push([x,z]);
    bendAxis.push([x,z]);
  }
  cached = yield* realRoadSteps({
    firstPavedSpan: 1, gutters: true, points, heights, stations, sections, bendAxis, origin: { x: 0, z: 0 }, openEnd: 'end',
    heightAt: (x, z) => MathUtils.lerp(groundHeight(x + mountainOrigin.x, z + mountainOrigin.z) - mountainOrigin.y,
      -TOP.y, MathUtils.smoothstep(z,z0,z1)),
    kilometerMarks: [...properties.kilometerMarks, [stations.at(-1)!,24.8]], altitude: y => y + roadMeters[0][2],
  });
  return cached;
}

export function mountain(): RealRoad {
  const steps = mountainSteps();
  let result = steps.next();
  while (!result.done) result = steps.next();
  return result.value;
}
