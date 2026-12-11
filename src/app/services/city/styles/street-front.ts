import { SIDEWALK_H } from '../../../models/city-levels';
import { doorFrame, doorLeaf, doorLight, doorMetal, doorSurround, windowBox } from '../building-kit';
import { GROUND_H, Job, bayCols, face } from '../facade-parts';

export { recessedCore } from '../facade-core';

export function streetDoor(job: Job, u: number, v: number, trim: string, y = SIDEWALK_H, normalU = 0): void {
  const { p } = job;
  p.piece(trim, doorFrame(), u, y, v, 1, 1, 1, normalU, 1);
  p.piece('houseDoor', doorLeaf(), u, y, v, 1, 1, 1, normalU, 1);
  p.piece('shopSteel', doorMetal(), u, y, v, 1, 1, 1, normalU, 1);
  p.piece('shopSkylight', doorLight(), u, y, v, 1, 1, 1, normalU, 1);
}

export function residentialFront(job: Job, v: number): void {
  const { p } = job;
  const bay = 3.5, cols = bayCols(p.w, bay);
  const skip = p.roll(754) < 0.5 ? 0 : cols - 1;
  face(job, 'std', bay, p.w, 0, v, 0, 1, 0, GROUND_H, 1, true, skip);
  const hole = windowBox('std', skip, cols, 0, 1);
  const u = p.frontSign * hole.u * p.w;
  p.piece(job.wall, doorSurround(hole.w * p.w, GROUND_H - SIDEWALK_H), u, SIDEWALK_H, v, 1, 1, 1, 0, 1);
  streetDoor(job, u, v, job.trim);
}
