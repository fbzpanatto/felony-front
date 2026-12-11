import '@angular/compiler';
import assert from 'node:assert/strict';
import { Vector2 } from 'three';
import { CONFIG } from '../../src/app/models/constants';
import { buildTurnArc, DIRS, laneForTurn, turnKind } from '../../src/app/models/grid-nav';
import { nodeDegree, ROAD_SEED } from '../../src/app/models/road-grid';
import { gridServiceAt, nearestGridService } from '../../src/app/models/service-grid';
import { RoadQuery } from '../../src/app/services/city/road-query';
import { Signals } from '../../src/app/services/city/signals';
import { advanceNode, armChoices, ownLightHolds } from '../../src/app/services/traffic/arm-nav';

function firstFourWay() {
  for (let i = 0; i < 10; i++) {
    for (let j = 0; j < 10; j++) {
      if (nodeDegree(i, j) === 4) return { i, j };
    }
  }
  throw new Error('No four-way junction in fixture bounds');
}

const node = firstFourWay();
const x = node.i * CONFIG.CHUNK;
const z = node.j * CONFIG.CHUNK;
const incoming = DIRS[0];
const movements = armChoices(node, incoming, null, []).map(next => {
  const kind = turnKind(incoming, next);
  const successor = advanceNode(node, next);
  assert.ok(successor);
  const arc = kind === 0 ? null : buildTurnArc(x, z, incoming, next, laneForTurn(kind));
  return { next, kind, successor, arc };
});
assert.deepEqual(movements.map(m => m.kind).sort(), [-1, 0, 1]);

// Signal queries never render. Supplying a renderer would hide an accidental render dependency.
const signals = Reflect.construct(Signals, []) as Signals;
const changes: { time: number; ns: string; ew: string; holdsEastbound: boolean }[] = [];
for (let tick = 0; tick <= 1200; tick++) {
  const time = tick / 20;
  signals.reportDemand(node.i, node.j, tick % 2 === 0, time);
  const state = signals.lightState(node.i, node.j, time);
  assert.ok(state.ns !== 'green' || state.ew !== 'green');
  const previous = changes.at(-1);
  if (previous?.ns === state.ns && previous.ew === state.ew) continue;
  changes.push({ time, ...state, holdsEastbound: ownLightHolds(incoming, state) });
}
for (const axis of ['ns', 'ew'] as const) {
  assert.deepEqual(new Set(changes.map(s => s[axis])), new Set(['green', 'yellow', 'red']));
}
assert.ok(changes.some(s => s.ns === 'red' && s.ew === 'red'));

const road = new RoadQuery(() => CONFIG.ROAD_W / 2);
const collisions = [0, 10, 20, 30].map(offset => {
  const position = new Vector2(x + offset, z + offset);
  const onRoad = road.isOnRoad(position.x, position.y);
  const normal = road.collide(position, 1.2, new Vector2());
  return { offset, onRoad, position: position.toArray(), normal: normal?.toArray() ?? null };
});
assert.ok(collisions.some(p => p.normal) && collisions.some(p => p.normal === null));

const targets = (['safe', 'repair'] as const).map(kind => {
  const target = { cx: 0, cy: 0 };
  nearestGridService(kind, x, z, 0, 0, CONFIG.CHUNK, target);
  assert.equal(gridServiceAt(target.cx, target.cy, 0, 0), kind);
  return { kind, ...target };
});
console.log(JSON.stringify({ roadSeed: ROAD_SEED, node, incoming, movements, changes, collisions, targets }, null, 2));
