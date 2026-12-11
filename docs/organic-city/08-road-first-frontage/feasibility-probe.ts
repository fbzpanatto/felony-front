import assert from 'node:assert/strict';
import { Box3, Matrix4, Vector3 } from 'three';
import { CONFIG } from '../../../src/app/models/constants';
import { buildCorridorReservation } from '../../../src/app/models/corridor-reservation';
import { buildCurvedCorridor, projectCorridorPoint, sampleCorridorAt, sampleCorridorLane } from '../../../src/app/models/curved-corridor';
import { CROSSWALK, STOP_BAR } from '../../../src/app/services/graphics/signal-lamp-geometry';
import { Lot } from '../../../src/app/services/city/lot';
import { buildUnit, MAX_OVERHANG, type ShopSink } from '../../../src/app/services/city/shophouse';

type Point = { readonly x: number; readonly z: number; readonly station: number };
type Bounds = { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number };
type Side = -1 | 1;
const road = buildCurvedCorridor();
const slotsPerSide = 8;
const studyBlockDepth = 24;
const workshopBody = { frontage: 16, depth: 12, height: 6.4 };
const generalBody = { frontage: 12, depth: 10 };
const studyAccessWidth = 1.8;

function sample(offset: number, station: number): Point {
  const point = sampleCorridorAt(road, station, offset);
  assert(point);
  return { x: point.x, z: point.z, station };
}

function span(offset: number, from: number, to: number): Point[] {
  return [sample(offset, from), ...road.stations.filter(p => p.station > from && p.station < to)
    .map(p => sample(offset, p.station)), sample(offset, to)];
}

function atWorldZ(edge: readonly Point[], z: number): Point {
  const index = edge.findIndex(p => p.z >= z);
  assert(index > 0);
  const a = edge[index - 1];
  const b = edge[index];
  const t = (z - a.z) / (b.z - a.z);
  return { x: a.x + (b.x - a.x) * t, z, station: a.station + (b.station - a.station) * t };
}

function workshopEnvelope(rect: { x: number; z: number; sx: number; sz: number }, side: Side) {
  const bounds = new Box3();
  const piece = new Box3();
  const matrix = new Matrix4();
  const translation = new Matrix4();
  const scale = new Matrix4();
  const shutters: number[] = [];
  let parts = 0;
  const sink: ShopSink = {
    proceduralOnly: true,
    box(_key, x, y, z, sx, sy, sz) {
      ++parts;
      piece.setFromCenterAndSize(new Vector3(x, y, z), new Vector3(sx, sy, sz));
      bounds.union(piece);
    },
    geo(key, geometry, x, y, z, sx, sy, sz, ry) {
      ++parts;
      assert(geometry.index && geometry.getAttribute('position') && geometry.getAttribute('normal') && geometry.getAttribute('uv'));
      geometry.computeBoundingBox();
      assert(geometry.boundingBox);
      matrix.copy(translation.makeTranslation(x, y, z)).multiply(new Matrix4().makeRotationY(ry)).multiply(scale.makeScale(sx, sy, sz));
      bounds.union(piece.copy(geometry.boundingBox).applyMatrix4(matrix));
      if (key === 'shopShutter') shutters.push(x);
    },
  };
  buildUnit(sink, { type: 'workshop', zone: 'industrial', rect, floors: 1 }, false, -side, 83, true, true, true);
  assert.equal(shutters.length, 2);
  assert(shutters.every(x => (x-rect.x) * side < 0));
  return { parts, bounds: { minX: bounds.min.x, maxX: bounds.max.x, minZ: bounds.min.z, maxZ: bounds.max.z },
    minY: bounds.min.y, maxY: bounds.max.y, shutters };
}

function intersects(a: Bounds, b: Bounds): boolean {
  return a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
}

function candidateLots(margin: number) {
  const reservation = buildCorridorReservation({ crosswalk: CROSSWALK, stopBar: STOP_BAR, frontageMargin: margin });
  return { descriptor: reservation.descriptor.id, lots: reservation.sidewalks.flatMap(sidewalk => {
    const side = sidewalk.side;
    const { from, to } = sidewalk.frontage;
    const ends = Array.from({ length: slotsPerSide + 1 }, (_, i) => i === slotsPerSide ? to : from + (to - from) * i / slotsPerSide);
    return ends.slice(0, -1).map((start, index) => {
      const end = ends[index + 1];
      const edge = span(side * road.reservationHalfWidth, start, end);
      const minZ = edge[0].z;
      const maxZ = edge[edge.length - 1].z;
      const signedX = edge.map(point => side * point.x);
      const facingEdge = Math.max(...signedX);
      const rearEdge = Math.min(...signedX) + studyBlockDepth;
      const bounds = { minX: Math.min(side*facingEdge, side*rearEdge), maxX: Math.max(side*facingEdge, side*rearEdge), minZ, maxZ };
      const lot = new Lot(side * (facingEdge + rearEdge) / 2, (minZ + maxZ) / 2, rearEdge - facingEdge, maxZ - minZ, [-side, 0], workshopBody.height, false, false);
      lot.street = true;
      lot.streetTop = workshopBody.height;
      const buildable = lot.buildable();
      const fits = (body: typeof generalBody) => buildable.sx >= body.depth + 2 * MAX_OVERHANG
        && buildable.sz >= body.frontage + 2 * MAX_OVERHANG;
      return { id: `${sidewalk.id}:lot:${index}`, index, side, interval: [start, end], edge, bounds, facingEdge, lot, buildable,
        generalFits: fits(generalBody), workshopFits: fits(workshopBody) };
    });
  }) };
}

function witness(site: ReturnType<typeof candidateLots>, side: Side) {
  const candidate = site.lots.filter(lot => lot.side === side && lot.workshopFits).sort((a, b) => Math.abs(a.index - 3) - Math.abs(b.index - 3) || a.index - b.index)[0];
  if (!candidate) return { reason: 'no-contained-workshop-frontage', examined: site.lots.filter(lot => lot.side === side).length } as const;
  const { lot, buildable, bounds, facingEdge, edge, id } = candidate;
  const body = lot.footprint({ x: buildable.x, z: buildable.z, sx: workshopBody.depth, sz: workshopBody.frontage }, 0.005);
  const envelope = workshopEnvelope(body, side);
  assert(envelope.bounds.minX >= bounds.minX && envelope.bounds.maxX <= bounds.maxX
    && envelope.bounds.minZ > bounds.minZ && envelope.bounds.maxZ < bounds.maxZ);
  assert(lot.marks.some(mark => mark.k === '@pegada' && mark.r === body));
  const lane = road.lanes.filter(lane => Math.sign(lane.offset) === side).reduce((a,b) => Math.abs(a.offset) > Math.abs(b.offset) ? a : b);
  const frontage = atWorldZ(edge, body.z);
  const approach = sampleCorridorLane(road, lane.id, frontage.station);
  assert(approach && projectCorridorPoint(road, approach)!.y === 0);
  assert(lane.direction === side && Math.sign(approach.tangent.z) === side);
  const { len, wid } = CONFIG.VEHICLES.sedan;
  const vehicleClearance = Math.min(...[-len / 2, len / 2].flatMap(along => [-wid / 2, wid / 2].map(across => {
    const { x, z } = approach.tangent;
    const corner = projectCorridorPoint(road, { x: approach.x + along * x + across * z, z: approach.z + along * z - across * x });
    assert(corner && corner.y === 0 && corner.station > candidate.interval[0] && corner.station < candidate.interval[1]);
    return lane.width / 2 - Math.abs(corner.offset - lane.offset);
  })));
  assert(vehicleClearance > 0);
  const path = span(side * road.sidewalk.offset, frontage.station - 3, frontage.station + 3);
  const start = atWorldZ(path, body.z);
  assert(projectCorridorPoint(road, start)!.y === road.sidewalk.height);
  const visualFront = side === 1 ? envelope.bounds.minX : -envelope.bounds.maxX;
  const end = { x: side * (facingEdge + visualFront) / 2, z: body.z };
  const edgeZ = [body.z - studyAccessWidth / 2, body.z + studyAccessWidth / 2];
  const walkEdge = edgeZ.map(z => atWorldZ(path, z));
  assert(walkEdge.every(p => projectCorridorPoint(road, p)!.y === road.sidewalk.height));
  const connector = { minX: Math.min(end.x, ...walkEdge.map(p => p.x)), maxX: Math.max(end.x, ...walkEdge.map(p => p.x)),
    minZ: edgeZ[0], maxZ: edgeZ[1] };
  assert(!intersects(connector, envelope.bounds));
  assert(visualFront > facingEdge && connector.minZ >= bounds.minZ && connector.maxZ <= bounds.maxZ);
  return { requiredId: `${road.id}:program:workshop`, lotId: id, body, envelope,
    cellReferences: cellsFor(envelope.bounds, asks),
    walk: { start, end, width: studyAccessWidth, height: road.sidewalk.height },
    vehicleAnchor: { laneId: lane.id, direction: lane.direction, width: lane.width, x: approach.x, z: approach.z, station: frontage.station,
      sedanCornerClearance: vehicleClearance } };
}

function cellsFor(bounds: Bounds, asks: readonly [number, number][]): string[] {
  const size = CONFIG.CHUNK;
  return asks.filter(([i,j]) => intersects(bounds, { minX: (i - 0.5) * size, maxX: (i + 0.5) * size,
    minZ: (j - 0.5) * size, maxZ: (j + 0.5) * size })).map(([i,j]) => `${i},${j}`).sort();
}

const asks: [number,number][] = [-1, 0, 1].flatMap(i => [12, 13, 14, 15].map(j => [i,j] as [number,number]));
const baseline = candidateLots(0);
const inset = candidateLots(2);
assert.notEqual(baseline.descriptor, inset.descriptor);
assert.deepEqual(baseline.lots.map(lot => lot.id), inset.lots.map(lot => lot.id));
assert(baseline.lots.some((lot, i) => lot.bounds.minZ !== inset.lots[i].bounds.minZ));
for (const site of [baseline, inset]) for (const [index, { bounds, facingEdge, side, edge }] of site.lots.entries()) {
  assert(edge.every(p => side*p.x <= facingEdge));
  assert(site.lots.slice(index + 1).every(other => !intersects(bounds, other.bounds)));
  assert.deepEqual(cellsFor(bounds, asks), cellsFor(bounds, [...asks].reverse()));
}
const outputs = (site: typeof baseline) => ({ descriptor: site.descriptor, lots: site.lots.length,
  eligibleGeneral: site.lots.filter(lot => lot.generalFits).length,
  multiCell: site.lots.filter(lot => cellsFor(lot.bounds, asks).length > 1).length,
  witnesses: [witness(site, -1), witness(site, 1)] });
const primary = outputs(baseline);
const changed = outputs(inset);
assert.deepEqual(primary, outputs(candidateLots(0)));
assert(primary.witnesses.every(result => 'lotId' in result));
assert(changed.witnesses.every(result => 'lotId' in result));
assert(primary.witnesses.some(result => (result.cellReferences?.length ?? 0) > 1));
assert.notDeepEqual(primary.witnesses, changed.witnesses);
const rejected = witness(candidateLots(84), 1);
assert.deepEqual(rejected, { reason: 'no-contained-workshop-frontage', examined: slotsPerSide });
console.log(JSON.stringify({ proposedBlockDepth: studyBlockDepth, slotsPerSide, primary, changed, rejected }, null, 2));
