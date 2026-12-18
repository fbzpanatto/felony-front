import assert from 'node:assert/strict';
import { Ray, Vector3, type BufferGeometry, type Color } from 'three';
import { followOrigin, renderOrigin } from '../../../src/app/services/graphics/render-origin';

export type Face = [Vector3, Vector3, Vector3];
export type Sample = (x: number, z: number) => number | null;
const ray = new Ray(new Vector3(), new Vector3(0, -1, 0));
const hit = new Vector3();
const local: Face = [new Vector3(), new Vector3(), new Vector3()];

export function* triangles(geometry: BufferGeometry, tone?: Color): Generator<Face> {
  const index = geometry.getIndex();
  assert(index);
  const p = geometry.getAttribute('position'), color = geometry.getAttribute('color');
  const rgb = tone?.toArray().map(Math.fround);
  for (let k = 0; k < index.count; k += 3) {
    const i = index.getX(k);
    if (rgb && (color.getX(i) !== rgb[0] || color.getY(i) !== rgb[1] || color.getZ(i) !== rgb[2])) continue;
    yield [new Vector3().fromBufferAttribute(p, i),
      new Vector3().fromBufferAttribute(p, index.getX(k+1)),
      new Vector3().fromBufferAttribute(p, index.getX(k+2))];
  }
}

export function intersect(face: Face, x: number, z: number, ox = 0, oz = 0): number | null {
  for (let i = 0; i < 3; i++) {
    const v = face[i];
    local[i].set(v.x - ox, v.y, v.z - oz);
  }
  ray.origin.set(x - ox, Math.max(face[0].y, face[1].y, face[2].y) + 10, z - oz);
  return ray.intersectTriangle(...local, true, hit)?.y ?? null;
}

type Issue = 'height' | 'missing' | 'seam' | 'origin' | 'noFace';
export class Audit {
  samples = 0;
  seams = 0;
  backfaces = 0;
  shifts = 0;
  readonly failures: Record<Issue, number> = { height: 0, missing: 0, seam: 0, origin: 0, noFace: 0 };
  readonly worst = new Map<Issue, { id: string; x: number; z: number; expected: number | null; actual: number | null; error: number }>();
  private readonly origin = { x: 0, z: 0 };

  constructor(readonly route: string, readonly sample: Sample, readonly tolerance: number) {}

  private fail(kind: Issue, id: string, x: number, z: number, expected: number | null, actual: number | null, error = 0) {
    this.failures[kind]++;
    if ((this.worst.get(kind)?.error ?? -1) >= error) return;
    this.worst.set(kind, { id, x, z, expected, actual, error });
  }

  // The emitting span identifies the deck, including when a second road covers it.
  point(id: string, face: Face, x: number, z: number) {
    this.samples++;
    const y = intersect(face, x, z);
    if (y === null) {
      if (intersect([face[0],face[2],face[1]], x, z) !== null) this.backfaces++;
      return this.fail('noFace', id, x, z, null, null);
    }
    const actual = this.sample(x, z);
    if (actual === null || !Number.isFinite(actual)) this.fail('missing', id, x, z, y, null);
    else if (Math.abs(actual-y) > this.tolerance) this.fail('height', id, x, z, y, actual, Math.abs(actual-y));
    if (!followOrigin(this.origin, x, z)) return;
    this.shifts++;
    const before = { ...renderOrigin };
    try {
      Object.assign(renderOrigin, this.origin);
      const shifted = intersect(face, x, z, renderOrigin.x, renderOrigin.z);
      const after = this.sample(x,z);
      if (shifted === null || Math.abs(shifted-y) > 1e-7) this.fail('origin', id, x, z, y, shifted);
      else if (!Object.is(actual,after)) this.fail('origin', id, x, z, actual, after);
    } finally {
      Object.assign(renderOrigin, before);
    }
  }

  center(id: string, face: Face) {
    const [a,b,c] = face;
    this.point(id, face, (a.x+b.x+c.x)/3, (a.z+b.z+c.z)/3);
  }

  edge(id: string, face: Face) {
    const [a,b,c] = face;
    this.point(id, face, .499*(a.x+b.x)+.002*c.x, .499*(a.z+b.z)+.002*c.z);
  }

  seam(id: string, end: Vector3, start: Vector3) {
    this.seams++;
    const gap = end.distanceTo(start);
    if (gap > 1e-5) this.fail('seam', id, end.x, end.z, end.y, start.y, gap);
  }

  report() {
    assert(this.samples > 0, this.route);
    return { route: this.route, samples: this.samples, backfaces: this.backfaces, seams: this.seams, shifts: this.shifts,
      failures: this.failures, worst: Object.fromEntries(this.worst) };
  }
}

export function selfTest() {
  const bottom: Face = [new Vector3(4800,1,0), new Vector3(4800,3,4), new Vector3(4804,1,0)];
  const top = bottom.map(p => p.clone().setY(p.y+6)) as Face;
  const correct = new Audit('lower', (_,z) => 1+z/2, 0.001);
  correct.center('under', bottom);
  assert.equal(correct.shifts, 1);
  assert.equal(correct.worst.size, 0);
  const misplaced = new Audit('shift', (_,z) => 1+z/2+renderOrigin.x, 0.001);
  misplaced.center('translated', bottom);
  assert.equal(misplaced.failures.origin, 1);
  const wrong = new Audit('highest', (_,z) => 7+z/2, 0.001);
  wrong.center('over', top);
  wrong.center('under', bottom);
  assert.equal(wrong.failures.height, 1);
  assert.equal(wrong.worst.get('height')?.id, 'under');
  wrong.seam('broken', bottom[0], bottom[0].clone().setX(4800.1));
  assert.equal(wrong.failures.seam, 1);
  const missing = new Audit('missing', () => null, 0.001);
  missing.center('unloaded', bottom);
  assert.equal(missing.failures.missing, 1);
  wrong.point('gap', bottom, 4805, 0);
  assert.equal(wrong.failures.noFace, 1);
}
