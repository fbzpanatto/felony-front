import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { _setCellMemoForTests, segX, segZ, stepNode, stepOrthogonalNode, type NodeRef } from '../../../src/app/models/road-grid';
import { advanceNode } from '../../../src/app/services/traffic/arm-nav';
import { TrafficRouting } from '../../../src/app/services/traffic/routing';
import { TrafficService } from '../../../src/app/services/traffic.service';

type Dir = readonly [number, number];
type Stop = 'invalid' | 'noOriginArm' | 'junction' | 'deadEnd' | 'cap';
const cardinal = [[1, 0], [0, -1], [-1, 0], [0, 1]] as const;
const unusual = [[0, 0], [-0, 0], [7, 1], [-Infinity, 2], [NaN, NaN], [NaN, 0], [0, NaN],
  [7, 0], [0, -.25], [Infinity, 0], [0, -Infinity], [-Infinity, 0], [0, Infinity], [NaN, 2], [-1, NaN]] as const;
const anchor: NodeRef = { i: 1, j: 2 };
function axisMagnitude(value: number): -1 | 0 | 1 {
  return value === 0 || Number.isNaN(value) ? 0 : value < 0 ? -1 : 1;
}
function seam(i: number, j: number, di: number, dj: number): boolean {
  return di !== 0 ? segZ(Math.min(i, i + di), j) : segX(i, Math.min(j, j + dj));
}
function crossing(i: number, j: number): boolean {
  return (segZ(i, j) || segZ(i - 1, j)) && (segX(i, j) || segX(i, j - 1));
}

function expected(i: number, j: number, dx: number, dz: number): {success: boolean; end: NodeRef; walked: number; stop: Stop} {
  const di = axisMagnitude(dx), dj = axisMagnitude(dz);
  if ((di === 0) === (dj === 0)) return { success: false, end: { i, j }, walked: 0, stop: 'invalid' };
  if (!seam(i, j, di, dj)) return { success: false, end: { i, j }, walked: 0, stop: 'noOriginArm' };
  for (let walked = 1; walked <= 3; walked++) {
    i += di; j += dj;
    const junction = crossing(i, j);
    const forward = seam(i, j, di, dj);
    if (junction || !forward || walked === 3) return { success: true, end: { i, j }, walked,
      stop: junction ? 'junction' : !forward ? 'deadEnd' : 'cap' };
  }
  throw new Error('Unreachable');
}
function runTest(orthogonal: boolean) {
  const visited: NodeRef[] = [];
  const routing = new TrafficRouting(null!, null!, {
    has(i: number, j: number) { visited.push({i, j}); return false; },
  } as ConstructorParameters<typeof TrafficRouting>[2], b => b);
  const noOp = () => {};
  const stubService = {
    routing, ems: {reset: noOp}, arbiter: {clear: noOp}, congestion: {clear: noOp},
    bus: {riders: []}, pool: {clear: noOp}, cars: [],
    pedLoop: {pedRenderer: {dispose: noOp}, initPeds: noOp},
  } as unknown as TrafficService;
  const trafficReset = (dev: boolean, query: string) => TrafficService.prototype.reset.call(stubService, null!, dev, query);

  assert.equal(routing.stepRoadNode, stepNode);
  trafficReset(false, '?orthogonalTraffic=1');
  assert.equal(routing.stepRoadNode, stepNode);
  trafficReset(true, '?orthogonalTraffic=0');
  assert.equal(routing.stepRoadNode, stepNode);
  let query = orthogonal ? '?organicPilot=1&orthogonalTraffic=1' : '?organicPilot=1';
  trafficReset(true, query);
  const step = routing.stepRoadNode;
  assert.equal(step, orthogonal ? stepOrthogonalNode : stepNode);
  query = orthogonal ? '?organicPilot=1' : '?orthogonalTraffic=1';
  assert.equal(routing.stepRoadNode, step);
  trafficReset(true, query);
  assert.equal(routing.stepRoadNode, orthogonal ? stepNode : stepOrthogonalNode);
  trafficReset(true, orthogonal ? '?orthogonalTraffic=1' : '');
  assert.equal(routing.stepRoadNode, step);

  const hash = createHash('sha256');
  const counts = {invalid: 0, noOriginArm: 0, junction: 0, deadEnd: 0, cap: 0, multiSeam: 0, reversePairs: 0, straightLookahead: 0, tStemLookahead: 0};
  function assertApproach(i: number, j: number, d: Dir, endpoints: readonly NodeRef[]) {
    visited.length = 0;
    const originalRandom = Math.random;
    try {
      Math.random = () => .5;
      const car = { node: {i, j}, dir: [...d], nextDir: null, turnActive: false, spec: {len: 4.4} } as Parameters<typeof routing.approachChoice>[0];
      routing.approachChoice(car, 25, 14);
      assert.equal(visited.length, 1);
      assert(endpoints.some(endpoint => endpoint.i === visited[0].i && endpoint.j === visited[0].j));
    } finally {
      Math.random = originalRandom;
    }
  }

  function check(i: number, j: number, d: Dir, reverse = false) {
    const model = expected(i, j, d[0], d[1]);
    const out = { i: 0x47, j: -0x41 };
    assert.equal(routing.stepRoadNode(i, j, d[0], d[1], out), model.success);
    assert.deepEqual(out, model.end, `[${i},${j}] [${d[0]},${d[1]}]`);
    const axis = [axisMagnitude(d[0]), axisMagnitude(d[1])];
    const ai = routing.advanceRoadNode({i, j}, d);
    assert.deepEqual(ai, model.success ? model.end : null);
    if (ai) {
      let x = i, z = j;
      for (let n = 0; n < model.walked; n++) {
        assert(seam(x, z, axis[0], axis[1]));
        assert(seam(x + axis[0], z + axis[1], -axis[0], -axis[1]));
        x += axis[0]; z += axis[1];
      }
    }
    if (i >= -11 && i <= 3 && j >= -11 && j <= 3 && crossing(i, j) && cardinal.includes(d as typeof cardinal[number])) {
      if (model.success && cardinal.some(other => (other[0] * d[0] + other[1] * d[1]) === 0 && seam(i, j, other[0], other[1]))) {
        assertApproach(i, j, d, [model.end]);
        counts.straightLookahead++;
      } else if (!model.success && seam(i, j, -d[0], -d[1])) {
        const options = cardinal.filter(other => (other[0] * d[0] + other[1] * d[1]) === 0 && seam(i, j, other[0], other[1]));
        if (options.length === 2) {
          assertApproach(i, j, d, options.map(([di, dj]) => expected(i, j, di, dj).end));
          counts.tStemLookahead++;
        }
      }
    }
    counts[model.stop]++;
    if (model.walked > 1) counts.multiSeam++;
    hash.update(`${i},${j},${d[0]},${d[1]},${Number(model.success)},${out.i},${out.j}\n`);
    if (reverse && ai && crossing(i, j) && crossing(ai.i, ai.j)) {
      const rev = routing.advanceRoadNode(ai, axis.map(n => -n));
      assert.deepEqual(rev, {i, j});
      counts.reversePairs++;
    }
  }

  for (let i = -96; i <= 96; i++) for (let j = -96; j <= 96; j++) {
    for (const dir of cardinal) check(i, j, dir, true);
  }
  const coordinates = [-2147483649, -2147483648, -2147483647, -100000000, -1000001, -11, -4, -0, 0, 1, 3, 252, 1000001, 100000000, 2147483646, 2147483647, 2147483648];
  for (const i of coordinates) for (const j of coordinates) {
    for (const dir of [...cardinal, ...unusual]) check(i, j, dir);
  }
  assert(counts.multiSeam > 0 && counts.reversePairs > 0 && counts.noOriginArm > 0 && counts.invalid > 0 && counts.straightLookahead > 0 && counts.tStemLookahead > 0);
  return {digest: hash.digest('hex'), counts};
}

const named = process.argv[2];
if (named === 'legacy') console.log(JSON.stringify(runTest(false)));
else if (named === 'adapter') console.log(JSON.stringify(runTest(true)));
else {
  _setCellMemoForTests(false);
  const legacy = runTest(false);
  const adapterCold = runTest(true);
  _setCellMemoForTests(true);
  const adapter = runTest(true);
  assert.deepEqual(adapterCold, legacy);
  assert.deepEqual(adapter, legacy);
  assert(advanceNode(anchor, [0, 0]) === null);
  console.log(JSON.stringify({ ...legacy, lifecycle: 'initial default; release guard; missing flag; pinned dev reset; repin both ways' }));
}
