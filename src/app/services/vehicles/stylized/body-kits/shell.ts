import { Surface, type Kit } from '../gol-kits/surface';
import type { Exhaust, Tip } from '../../car-rears';
import type { Livery } from './paint';
import { archWidth, type Profile } from './profiles';

export class Shell {
  readonly paint = new Surface();
  readonly trim = new Surface();
  exhaust: Exhaust & { tips: Tip[] } = { tips: [] };
  readonly street: boolean;
  readonly a: number;
  readonly b: number;
  readonly frontZ: number;
  readonly rearZ: number;

  constructor(readonly profile: Profile, readonly kit: Kit, readonly livery?: Livery) {
    this.street = kit === 'Street';
    this.a = archWidth(profile,kit,true);
    this.b = archWidth(profile,kit,false);
    this.frontZ = profile.front[0]-profile.front[1]-49;
    this.rearZ = -profile.rear[0]+profile.rear[1]+38;
  }

  level(street: number, sport: number): number {
    return this.street ? street : sport;
  }
}
