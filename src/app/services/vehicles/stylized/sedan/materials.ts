import { PartBin } from '../kit';
import { C, loftMaterials } from '../loft/materials';
import { addSpokes } from '../loft/wheels';

export const SEDAN_MATERIALS = loftMaterials('sedan', {
  roughness: 0.38,
  metalness: 0.36,
  rimColor: C.gunmetal,
}, (bin, side) => {
  addSpokes(bin, side, { count: 5, fork: 0.14, rootWidth: 0.19, tipWidth: 0.11, color: C.rim });
});
