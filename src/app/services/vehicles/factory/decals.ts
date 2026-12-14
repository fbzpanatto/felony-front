import * as THREE from 'three';
import { Vehicle } from '../../../models/vehicle';
import { truckLiveryOutline, truckLiverySegments } from '../stylized-truck-car';
import { assetKey, mergeAll, sideShape } from '../stylized/kit';
import { StylizedRigSpec, StylizedWheelSlot } from '../stylized/types';
import { wheelSlotsFor } from './wheels';
import { semiCabStripeGeometry, semiTrailerLiveryGeometry } from '../stylized/semi/rig';
import { cabStripeGeometry } from '../stylized/truck/cab-stripe';
import { cabStripeMaterial, semiLiveryMaterial, truckBrandIndex, truckLiveryMaterial } from '../liveries/semi';

export function buildTruckLiveryGeometry(spec: StylizedRigSpec, slots: readonly StylizedWheelSlot[]): THREE.BufferGeometry {
  const { zLo, zHi, y0, y1, segments } = truckLiverySegments(spec, slots);
  const outline = truckLiveryOutline(spec, slots);
  const span = zHi - zLo;
  const parts: THREE.BufferGeometry[] = [];
  for (const { side, x } of segments) {
    const geo = sideShape(outline, side * x, side);
    const pos = geo.getAttribute('position');
    const uv = geo.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) {
      const u = side > 0 ? (zHi - pos.getZ(i)) / span : (pos.getZ(i) - zLo) / span;
      uv.setXY(i, u, (pos.getY(i) - y0) / (y1 - y0));
    }
    parts.push(geo);
  }
  return mergeAll(parts);
}

export function attachDecals(v: Vehicle, geoCache: Map<string, THREE.BufferGeometry>): void {
  if (v.type === 'truck') {
    const liveryId = v.geoOpt.liveryId ?? 0;
    const liveryMat = truckLiveryMaterial(liveryId);
    if (liveryMat) {
      const rigSpec = { len: v.spec.len, wid: v.spec.wid, hgt: v.spec.hgt };
      const slots = wheelSlotsFor(v.type, v.spec);
      const geoKey = `truckLivery|${assetKey(rigSpec, slots)}`;
      let liveryGeo = geoCache.get(geoKey);
      if (!liveryGeo) {
        liveryGeo = buildTruckLiveryGeometry(rigSpec, slots);
        geoCache.set(geoKey, liveryGeo);
      }
      const decal = new THREE.Mesh(liveryGeo, liveryMat);
      decal.renderOrder = 2;
      v.body.add(decal);
      const cabKey = `truckCabStripe|${assetKey(rigSpec, slots)}`;
      let cabGeo = geoCache.get(cabKey);
      if (!cabGeo) {
        cabGeo = cabStripeGeometry(slots);
        geoCache.set(cabKey, cabGeo);
      }
      const cab = new THREE.Mesh(cabGeo, cabStripeMaterial(truckBrandIndex(liveryId)));
      cab.renderOrder = 2;
      v.body.add(cab);
    }
  }

  if (v.type === 'semi') {
    const liveryId = v.geoOpt.liveryId ?? 0;
    const decal = v.isTrailer
      ? new THREE.Mesh(semiTrailerLiveryGeometry(), semiLiveryMaterial(liveryId))
      : new THREE.Mesh(semiCabStripeGeometry(), cabStripeMaterial(liveryId));
    decal.renderOrder = 2;
    v.body.add(decal);
  }
}
