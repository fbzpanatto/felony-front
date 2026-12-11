import { Pt } from '../types';
import { roundCorners } from '../kit';

export { cutOpenings, pocket, projector, solid } from '../passenger/fascia';

export const HEAD = roundCorners([[0.66,0.40],[0.735,0.43],[0.78,0.88],[0.68,0.87],[0.63,0.62]],0.014,5);
export const GRILLE = roundCorners([[0.62,-0.36],[0.715,-0.38],[0.715,0.38],[0.62,0.36]],0.014,5);
export const AIR = roundCorners([[0.28,-0.44],[0.54,-0.36],[0.54,0.36],[0.28,0.44]],0.025,5);
export const DUCT = roundCorners([[0.29,0.59],[0.54,0.57],[0.59,0.83],[0.32,0.88]],0.025,5);
export const TAIL = roundCorners([[0.68,0.55],[0.92,0.77],[0.92,0.88],[0.70,0.88]],0.018,5);
export const REAR_DUCT = roundCorners([[0.34,0.61],[0.54,0.61],[0.54,0.86],[0.34,0.86]],0.025,5);
export const PLATE = roundCorners([[0.36,-0.29],[0.51,-0.29],[0.51,0.29],[0.36,0.29]],0.018,5);
export const mirror = (p: readonly Pt[], side: number): Pt[] => p.map(([y,x]) => [y,x*side]);
export const pair = (p: readonly Pt[]): Pt[][] => [mirror(p,1),mirror(p,-1)];
export const FRONT_HOLES = [GRILLE,...pair(HEAD)];
export const FRONT_BUMPER_HOLES = [AIR,...pair(DUCT)];
export const REAR_HOLES = pair(TAIL);
export const REAR_BUMPER_HOLES = [PLATE,...pair(REAR_DUCT)];
