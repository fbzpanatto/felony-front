import { Group } from 'three';
import type { Vehicle } from '../../../models/vehicle';
import { onChunkView } from '../../graphics/chunk-view-cull';
import type { RealRoad } from '../../places/real-road/real-road';
import { driftingLeaves } from './drifting-leaves';
import { heading, sheds } from './leaf-blades';
import type { DriftTrack } from './mountain-tracks';
import { roadLeaves } from './road-leaves';

/** The leaves of one mountain: those in the air and those on its road. */
export function serraLeaves(track: DriftTrack, road: RealRoad) {
  const shed = sheds[track];
  if (!shed) return;
  const air = driftingLeaves(shed), ground = roadLeaves(shed, road), root = new Group();
  root.name = 'Serra · Folhas';
  root.add(ground.root, air.root);
  onChunkView(root, (_, __, ___, ____, _____, ______, view) => { root.visible = view.anime; });
  return {
    root,
    advance(dt: number, car: Vehicle) {
      heading.value.set(Math.sin(car.angle), Math.cos(car.angle));
      air.advance(dt, car.pos.x, car.roadY, car.pos.y);
      ground.advance(dt, car);
    },
  };
}
