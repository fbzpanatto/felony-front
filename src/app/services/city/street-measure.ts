import type { NativeParcelMeasure } from '../../models/organic-district-parcels';
import { measureOrganicDistrictNative, nativeKey } from './organic-district-native';

const measures = new Map<string, ReturnType<NativeParcelMeasure>>();

export const measure: NativeParcelMeasure = (use, seed) => {
  const key = nativeKey(use, seed);
  if (!measures.has(key)) measures.set(key, measureOrganicDistrictNative(use, seed));
  return measures.get(key)!;
};
