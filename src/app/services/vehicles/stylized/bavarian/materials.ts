import { PartBin } from '../kit';
import { C, loftMaterials } from '../loft/materials';
import { addSpokes } from '../loft/wheels';
import { C as B } from './palette';

export const BAVARIAN_MATERIALS = loftMaterials('bavarian', {
  roughness: 0.35,
  metalness: 0.36,
  rimColor: C.gunmetal,
}, (bin, side) => {
  addSpokes(bin, side, { count: 5, fork: 0.16, rootWidth: 0.16, tipWidth: 0.10, color: B.rim });
});
