import { loftMaterials } from '../loft/materials';
import { addSpokes } from '../loft/wheels';

const GOLD = 0xc9a02c;

export const SHOGUN_MATERIALS = loftMaterials('shogun', { roughness: 0.4, metalness: 0.3, rimColor: GOLD }, (bin, side) => {
  addSpokes(bin, side, { count: 6, rootWidth: 0.14, tipWidth: 0.125, color: GOLD });
});
