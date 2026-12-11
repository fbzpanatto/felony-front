import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { legacyRoadEdge } from '../../../src/app/models/legacy-road-edge';

const digest = createHash('sha256');
let open = 0;
let checked = 0;
const visit = (i: number, j: number, di: number, dj: number) => {
  const a = { i, j };
  const b = { i: i + di, j: j + dj };
  const edge = legacyRoadEdge(a, b);
  assert.deepEqual(edge, legacyRoadEdge(b, a));
  if (!edge) return;
  const { id, axis, owner, neighbor, center, road } = edge;
  const selected = road && {
    level: road.level,
    grade: road.grade,
    width: road.width,
    laneWidth: road.laneWidth,
    lanes: road.lanes.map(lane => [lane.id, lane.direction, lane.index, lane.x, lane.y, lane.z]),
    sidewalkPavingWidth: road.sidewalkPavingWidth,
    sidewalkPaths: road.sidewalkPaths,
  };
  checked++;
  if (selected) open++;
  digest.update(JSON.stringify([id, axis, owner, neighbor, center, selected])+'\n');
};
for (let i = -128; i <= 128; i++) {
  for (let j = -128; j <= 128; j++) {
    visit(i, j, 1, 0);
    visit(i, j, 0, 1);
  }
}
for (const i of [-2147483648, -2147483647, -2147483646, -1, 0, 1, 2147483645, 2147483646, 2147483647]) {
  for (const j of [-2147483648, -2147483647, -2147483646, -1, 0, 1, 2147483645, 2147483646, 2147483647]) {
    visit(i, j, 1, 0);
    visit(i, j, 0, 1);
  }
}
console.log(JSON.stringify({checked, open, sha256:digest.digest('hex')}));
