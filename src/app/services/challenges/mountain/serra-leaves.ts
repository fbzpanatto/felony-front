import { Group } from 'three';
import type { Vehicle } from '../../../models/vehicle';
import { leafSpots } from '../../game/dev-trials';
import { onChunkView } from '../../graphics/chunk-view-cull';
import { dressLeaves, LeafSpots, leavesHere } from '../../places/real-road/leaf-spots';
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
  let spots: LeafSpots | undefined;
  const laid = () => leafSpots() ? spots ??= new LeafSpots(road.sections) : undefined;
  root.name = 'Serra · Folhas';
  root.add(ground.root, air.root);
  onChunkView(root, (_, __, ___, ____, _____, ______, view) => { root.visible = view.anime; });
  return {
    root,
    /** The road paint is shared by every mountain, so each one brings its spots when it enters the scene. */
    dress: (shown: boolean) => dressLeaves(shown ? laid() : undefined),
    advance(dt: number, car: Vehicle) {
      const spread = laid();
      dressLeaves(spread);
      heading.value.set(Math.sin(car.angle), Math.cos(car.angle));
      ground.advance(dt, car, spread);
      leavesHere.value = spread ? .1 + .9 * spread.around(ground.along()) : 1;
      air.advance(dt, car.pos.x, car.roadY, car.pos.y, leavesHere.value);
    },
  };
}
