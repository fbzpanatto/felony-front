import { measureOrganicDistrictNative } from '../services/city/organic-district-native';
import { districtCellBounds, intersects, type DistrictBounds, type DistrictPoint } from './organic-district-geometry';
import { DEFAULT_ORGANIC_DISTRICT_RECIPE, planOrganicDistrict } from './organic-district';
import { DEFAULT_ORGANIC_DISTRICT_PARCEL_RECIPE, planOrganicDistrictParcels, sliceOrganicDistrictParcels } from './organic-district-parcels';
import { DISTRICT_VEHICLE_ENVELOPES } from './organic-district-roads';

const BASE = DEFAULT_ORGANIC_DISTRICT_RECIPE;
const STRUCTURE = DEFAULT_ORGANIC_DISTRICT_PARCEL_RECIPE;
const OTHER = { ...BASE, seed: '0123456789abcdef0123456789abcdef', region: { i: -128, j: 128 } };

function district(recipe = BASE) {
  const result = planOrganicDistrict(recipe);
  if (result.status !== 'planned') throw new Error(`Invalid district fixture: ${result.status}`);
  return result;
}

function placed(network = district(), recipe = STRUCTURE) {
  const result = planOrganicDistrictParcels(network, measureOrganicDistrictNative, recipe);
  if (result.status !== 'planned') throw new Error(`Invalid parcel fixture: ${JSON.stringify(result)}`);
  return result;
}

function contains(box: DistrictBounds, point: DistrictPoint) {
  return box.minX <= point.x + 1e-8 && point.x - 1e-8 <= box.maxX
    && box.minZ <= point.z + 1e-8 && point.z - 1e-8 <= box.maxZ;
}

function area(bounds: DistrictBounds) {
  return (bounds.maxX - bounds.minX) * (bounds.maxZ - bounds.minZ);
}

function sameCell(a: { i: number; j: number }, b: { i: number; j: number }) { return a.i === b.i && a.j === b.j; }

// Exercise the real native catalog without mounting a renderer or running gameplay.
describe('organic district parcel placement', () => {
  it('pins native recipes, regenerates equal placement, and responds to seed and structure', () => {
    const plan = placed();
    expect(plan).toEqual(placed());
    expect(Object.isFrozen(plan.descriptor.nativeInputs)).toBeTrue();
    expect(Object.isFrozen(plan.parcels[0].placement.pose)).toBeTrue();
    expect(plan.parcels.map(parcel => parcel.use)).toEqual(['workshop', 'police', 'bank', 'home', 'shop', 'court', 'bench', 'tree', 'lamp']);
    const changed = placed(district({ ...BASE, width: 245, depth: 180 }), { ...STRUCTURE, parcelDepth: 34, frontSetback: 3 });
    const other = placed(district(OTHER));
    for (const result of [changed, other]) {
      expect(result.descriptor.id).not.toBe(plan.descriptor.id);
      expect(result.blocks).not.toEqual(plan.blocks);
      expect(result.parcels.map(parcel => parcel.support.bounds)).not.toEqual(plan.parcels.map(parcel => parcel.support.bounds));
      expect(result.parcels.map(parcel => parcel.placement.colliders)).not.toEqual(plan.parcels.map(parcel => parcel.placement.colliders));
      expect(result.facilities.map(facility => facility.laneAccess)).not.toEqual(plan.facilities.map(facility => facility.laneAccess));
    }
    const nextCatalog = planOrganicDistrictParcels(district(), (use, seed) => {
      const native = measureOrganicDistrictNative(use, seed);
      return native && { ...native, recipeId: `updated/${native.recipeId}` };
    });
    if (nextCatalog.status !== 'planned') throw new Error(nextCatalog.reason);
    expect(nextCatalog.descriptor.id).not.toBe(plan.descriptor.id);
  });

  it('puts real exterior destinations and supported fixtures inside bounded, protected frontage', () => {
    const network = district();
    const plan = placed(network);
    expect(plan.recovery).toEqual(network.anchors.find(anchor => anchor.role === 'recovery')!);
    expect(plan.facilities.map(facility => facility.role)).toEqual(['workshop', 'police', 'bank', 'home']);
    expect(network.laneReach.smallest).toBe(network.lanes.length);
    expect(network.walkReach.smallest).toBe(network.walkNodes.length);
    for (const [index, parcel] of plan.parcels.entries()) {
      const lot = parcel.support.bounds;
      const block = plan.blocks.find(candidate => candidate.id === parcel.blockId)!;
      expect(contains(block.bounds, { x: lot.minX, z: lot.minZ })).toBeTrue();
      expect(contains(block.bounds, { x: lot.maxX, z: lot.maxZ })).toBeTrue();
      expect(network.reservations.every(reservation => !intersects(lot, reservation.bounds))).toBeTrue();
      expect(plan.parcels.slice(index + 1).every(other => !intersects(lot, other.support.bounds))).toBeTrue();
      for (const box of [parcel.placement.visualBounds, ...parcel.placement.colliders]) {
        expect(contains(lot, { x: box.minX, z: box.minZ })).toBeTrue();
        expect(contains(lot, { x: box.maxX, z: box.maxZ })).toBeTrue();
      }
      if (!parcel.walk) continue;
      const link = network.walkLinks.find(candidate => candidate.id === parcel.walk!.publicLinkId)!;
      const [a, b] = link.points;
      const [street, entrance] = parcel.walk.points;
      expect(contains({ minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minZ: Math.min(a.z, b.z), maxZ: Math.max(a.z, b.z) }, street)).toBeTrue();
      expect(contains(lot, entrance)).toBeTrue();
      expect(parcel.placement.colliders.some(box => intersects(box, parcel.walk!.bounds))).toBeFalse();
    }
    for (const facility of plan.facilities) {
      const source = network.anchors.find(anchor => anchor.id === facility.requestedAnchorId)!;
      const lane = network.lanes.find(candidate => candidate.id === facility.laneId)!;
      const { laneAccess: point } = facility;
      expect(facility.regionalIntentId).toBe(source.regionalIntentId!);
      expect(contains({ minX: Math.min(lane.from.x, lane.to.x), maxX: Math.max(lane.from.x, lane.to.x),
        minZ: Math.min(lane.from.z, lane.to.z), maxZ: Math.max(lane.from.z, lane.to.z) }, point)).toBeTrue();
    }
  });

  it('bounds sedan arrival from the lane and shares only its designated sidewalk crossing', () => {
    for (const network of [district(), district(OTHER)]) {
      const plan = placed(network);
      const workshop = plan.parcels.find(parcel => parcel.use === 'workshop')!;
      const arrival = workshop.vehicleArrival!;
      const body = DISTRICT_VEHICLE_ENVELOPES.find(envelope => envelope.type === arrival.vehicle)!;
      const { center, start, end, radius, sweep } = arrival.turn;
      const direction = Math.sign(sweep);
      const initial = Math.atan2(start.z - center.z, start.x - center.x);
      expect(radius).toBeGreaterThanOrEqual(body.minimumRadius);
      expect(Math.abs(center.x + Math.cos(initial + sweep) * radius - end.x)).toBeLessThan(1e-7);
      expect(Math.abs(center.z + Math.sin(initial + sweep) * radius - end.z)).toBeLessThan(1e-7);
      for (let sample = 0; sample <= 32; sample++) {
        const angle = initial + sweep * sample / 32;
        const cos = Math.cos(angle), sin = Math.sin(angle);
        for (const side of [-1, 1]) for (const along of [-1, 1]) {
          const x = center.x + (radius + side * body.halfWidth) * cos - direction * along * body.halfLength * sin;
          const z = center.z + (radius + side * body.halfWidth) * sin + direction * along * body.halfLength * cos;
          expect(arrival.sweptBounds.some(box => contains(box, { x, z }))).toBeTrue();
        }
      }
      expect(contains(workshop.support.bounds, { x: arrival.arrivalBounds.minX, z: arrival.arrivalBounds.minZ })).toBeTrue();
      expect(contains(workshop.support.bounds, { x: arrival.arrivalBounds.maxX, z: arrival.arrivalBounds.maxZ })).toBeTrue();
      expect(arrival.sidewalk.priority).toBe('pedestrian');
      const allocated = [arrival.sidewalk.bounds, ...arrival.sweptBounds];
      for (const reservation of network.reservations) {
        if (reservation.id === arrival.sidewalk.reservationId || reservation.kind === 'road' && reservation.sourceId === workshop.roadId) continue;
        expect(allocated.some(box => intersects(box, reservation.bounds))).toBeFalse();
      }
      for (const parcel of plan.parcels) {
        const masks = parcel.id === workshop.id ? parcel.placement.colliders : [parcel.support.bounds];
        expect(masks.some(mask => allocated.some(box => intersects(box, mask)))).toBeFalse();
        if (parcel.walk) expect(allocated.some(box => intersects(box, parcel.walk!.bounds))).toBeFalse();
      }
    }
  });

  it('rebuilds exact cell ownership, support and curb fragments in reverse order', () => {
    const plan = placed(district(OTHER));
    const slices = plan.cells.map(cell => sliceOrganicDistrictParcels(plan, cell));
    const regenerated = placed(district(OTHER));
    expect([...regenerated.cells].reverse().map(cell => sliceOrganicDistrictParcels(regenerated, cell)).reverse()).toEqual(slices);
    expect(slices.some(slice => slice.references.some(reference => !reference.owned))).toBeTrue();
    for (const parcel of plan.parcels) {
      const parts = slices.flatMap(slice => slice.supports.filter(part => part.id === parcel.support.id));
      expect(parts.reduce((sum, fragment) => sum + area(fragment.bounds), 0)).toBeCloseTo(area(parcel.support.bounds), 8);
      const owning = slices.filter(slice => slice.references.some(ref => ref.id === parcel.placement.id && ref.owned));
      expect(owning.length).toBe(1);
      expect(sameCell(owning[0].cell, parcel.placement.owner)).toBeTrue();
      if (parcel.vehicleArrival) expect(slices.flatMap(slice => slice.curbCuts).reduce((sum, part) => sum + area(part.bounds), 0))
        .toBeCloseTo(area(parcel.vehicleArrival.sidewalk.bounds), 8);
    }
    for (const slice of slices) {
      expect(slice.bounds).toEqual(districtCellBounds(slice.cell));
      expect([...slice.supports, ...slice.curbCuts].every(part => contains(slice.bounds, { x: part.bounds.minX, z: part.bounds.minZ })
        && contains(slice.bounds, { x: part.bounds.maxX, z: part.bounds.maxZ }))).toBeTrue();
    }
  });

  it('fails closed for an infeasible required use and skips an unavailable optional native asset', () => {
    const network = district();
    expect(planOrganicDistrictParcels(network, measureOrganicDistrictNative, { ...STRUCTURE, parcelDepth: 12 }))
      .toEqual({ status: 'no-fit', reason: 'required-use', use: 'workshop' });
    expect(planOrganicDistrictParcels(network, measureOrganicDistrictNative, { ...STRUCTURE, frontSetback: NaN }))
      .toEqual({ status: 'no-fit', reason: 'unsupported-recipe' });
    const result = planOrganicDistrictParcels(network, (use, seed) => use === 'court' ? null : measureOrganicDistrictNative(use, seed));
    expect(result.status).toBe('planned');
    if (result.status !== 'planned') throw new Error(result.reason);
    expect(result.omitted).toEqual(['court']);
  });
});
