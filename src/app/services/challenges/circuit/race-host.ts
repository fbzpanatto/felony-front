import type { Signal } from '@angular/core';
import type { RaceMode, RoomCourse } from '../../api/drift-api.service';
import type { DriftSetup } from '../drift-setup';
import type { Standing } from './race-order';
import type { RaceRoom } from './race-room.service';

/** What the shared screens of an online race ask of the challenge around them. */
export abstract class RaceHost {
  abstract readonly online: RaceRoom;
  abstract readonly raceMode: Signal<RaceMode>;
  abstract readonly place: Signal<string>;
  abstract readonly course: Signal<RoomCourse>;
  abstract readonly setup: DriftSetup;
  abstract readonly ready: Signal<boolean>;
  abstract readonly standings: Signal<Standing[]>;
  /** Why the player's own race ended before the finish. */
  abstract readonly failure: Signal<string>;
}
