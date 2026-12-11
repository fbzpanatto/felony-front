import { buildStreetGeometry } from '../../models/organic-street-geometry';
import { generateStreetNetwork } from '../../models/organic-street-network';
import { buildStreetLaneGraph, type StreetLaneGraph, type StreetPath } from '../traffic/street/lane-graph';
import { streetWrongWay } from './street-wrong-way';

const SEED = 'deadbeefdeadbeefdeadbeefdeadbeef';
const SPEED = 20;

function graph(): StreetLaneGraph {
  const generated = generateStreetNetwork(SEED);
  if (generated.status !== 'ok') throw new Error(generated.status);
  const geometry = buildStreetGeometry(generated.network);
  if ('status' in geometry) throw new Error(geometry.reason);
  return buildStreetLaneGraph(generated.network, geometry);
}

function lanes(g: StreetLaneGraph): { path: StreetPath; k: number }[] {
  return g.paths.filter(p => p.kind === 'lane' && p.level === 0 && p.length > 40)
    .map(path => ({ path, k: Math.floor((path.xs.length - 1) / 2) }));
}

describe('street wrong way', () => {
  const g = graph();
  const samples = lanes(g).slice(0, 40);

  it('reads driving with the lane as legal and against it as wrong way', () => {
    expect(samples.length).toBeGreaterThan(10);
    let wrong = 0;
    for (const { path, k } of samples) {
      const x = (path.xs[k]! + path.xs[k + 1]!) / 2, z = (path.zs[k]! + path.zs[k + 1]!) / 2;
      const fx = path.fx[k]!, fz = path.fz[k]!;
      expect(streetWrongWay(g, x, z, fx * SPEED, fz * SPEED)).withContext(`path ${path.id} along`).toBeFalse();
      if (streetWrongWay(g, x, z, -fx * SPEED, -fz * SPEED)) wrong++;
    }
    expect(wrong).toBe(samples.length);
  });

  it('never flags a stopped car or a point away from every lane', () => {
    const { path, k } = samples[0]!;
    expect(streetWrongWay(g, path.xs[k]!, path.zs[k]!, 0, 0)).toBeFalse();
    expect(streetWrongWay(g, path.xs[k]! + 100000, path.zs[k]! + 100000, SPEED, 0)).toBeFalse();
  });
});
