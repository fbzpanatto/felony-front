import type { DriftRun } from '../drift-run';
import { segment } from '../course';
import type { MountainRoute } from './campos-route';

/** Metres between two cars while the road is wide enough, and from the outer ones to its edge. */
const SPACING = 3;
const EDGE = 1.4;

/** Place of a car on the start line of a stage: side by side, so everyone drives the same distance. */
export function startBox({ course, layout }: Pick<MountainRoute, 'course' | 'layout'>, slot: number, cars: number) {
  const { sin, cos } = segment(course, 0), [x, z] = course.start;
  const reach = Math.min(layout[0].radius - EDGE, SPACING * (cars - 1) / 2);
  const side = cars > 1 ? reach * (2 * slot / (cars - 1) - 1) : 0;
  return { x: x - cos * side, z: z + sin * side, angle: Math.atan2(sin, cos) };
}

/** Puts a new run on its place in an online race. The server checks the run from this same state. */
export function lineUp(route: MountainRoute, { car }: DriftRun, slot: number, cars: number): void {
  const { x, z } = startBox(route, slot, cars);
  car.pos.set(x, z);
  route.support(car);
}
