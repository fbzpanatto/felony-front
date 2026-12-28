import { mountainTrees, rallyTrees, type TreeRule } from '../campos-town/mountain-forest';
import { harunaCover, harunaForest, rastroCover, rastroForest } from '../campos-town/place-forest';
import { minhoCover, type GroundCover } from '../campos-town/forest-planting';
import { RALLY_LABEL } from './rally-gravel';

interface RoadPlace {
  trees: TreeRule;
  cover?: GroundCover;
}

/** What grows beside each mountain road, by the name painted on its signs. */
export const mountainPlaces: Readonly<Record<string, RoadPlace | undefined>> = {
  'SP-123': { trees: mountainTrees },
  'Rota 33': { trees: harunaForest, cover: harunaCover },
  'SC-390': { trees: rastroForest, cover: rastroCover },
  [RALLY_LABEL]: { trees: rallyTrees, cover: minhoCover },
};
