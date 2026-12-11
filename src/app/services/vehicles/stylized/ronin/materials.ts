import { C, loftMaterials } from '../loft/materials';
import { addSpokes } from '../loft/wheels';

export const RONIN_MATERIALS = loftMaterials('ronin', { roughness: 0.34, metalness: 0.5 }, (bin, side) => {
  addSpokes(bin, side, { count: 5, rootWidth: 0.20, tipWidth: 0.12, color: C.spoke });
});
