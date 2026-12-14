import { groundHeight, localAxis, mountainOrigin, roadMeters, surveys } from '../../challenges/mountain/campos-data';
import { realRoad, type RoadPoint } from '../real-road/real-road';

export function mountain() {
  const properties = surveys.down.properties;
  // The open world uses one shared axis for both directions through the summit's divided stretches.
  const sections = properties.sections.map(section =>
    section.fromIndex * properties.stepMeters < 1000 && section.lanes === 1
      ? { ...section, lanes: 2, travelLanes: 1 }
      : section);
  const points = localAxis(roadMeters).map(([x, z]): RoadPoint => [x, z]);
  return realRoad({
    points, heights: roadMeters.map(p => p[2] - roadMeters[0][2]),
    stations: points.map((_, i) => i === points.length - 1 ? properties.axisMeters : i * properties.stepMeters),
    sections, bendAxis: localAxis(properties.axisXY), origin: { x: 0, z: 0 },
    heightAt: (x, z) => groundHeight(x + mountainOrigin.x, z + mountainOrigin.z) - mountainOrigin.y,
    kilometerMarks: properties.kilometerMarks, altitude: y => y + roadMeters[0][2],
  });
}
