import { CONFIG } from '../../../src/app/models/constants';
import { buildCorridorReservation } from '../../../src/app/models/corridor-reservation';
import { buildCurvedCorridor, corridorCellFaces } from '../../../src/app/models/curved-corridor';
import { CROSSWALK, STOP_BAR } from '../../../src/app/services/graphics/signal-lamp-geometry';

const road = buildCurvedCorridor();
const base = buildCorridorReservation({ crosswalk: CROSSWALK, stopBar: STOP_BAR, frontageMargin: 0 });
const inset = buildCorridorReservation({ ...base.descriptor, frontageMargin: 2 });
const extents = ({ from, to }: { from: number; to: number }) => [from, to];
const seams = [];
for (let row = road.start.j; row < road.end.j; row++) {
  const z = (row + 0.5) * CONFIG.CHUNK;
  const edges = corridorCellFaces(road, road.start.i, row).flatMap(face => face.vertices)
    .filter(vertex => vertex.z === z && Math.abs(vertex.offset) === road.reservationHalfWidth)
    .map(({ offset, station, x }) => ({ offset, station, x }));
  seams.push({ z, edges });
}

console.log(JSON.stringify({
  descriptor: base.descriptor,
  corridorLength: road.length,
  carriagewayWidth: road.carriagewayWidth,
  reservationWidth: 2 * road.reservationHalfWidth,
  walk: road.sidewalk,
  mouths: base.mouths.map(({ towardCorridor, junctionId, junction, crosswalk, stopBar, frontageExclusion }) => ({
    towardCorridor, junctionId, junction: extents(junction), crosswalk: extents(crosswalk),
    stopBar: extents(stopBar), frontageExclusion: extents(frontageExclusion),
  })),
  frontage: base.sidewalks.map(sidewalk => extents(sidewalk.frontage)),
  insetDescriptor: inset.descriptor.id,
  insetFrontage: inset.sidewalks.map(sidewalk => extents(sidewalk.frontage)),
  seams,
}, null, 2));
