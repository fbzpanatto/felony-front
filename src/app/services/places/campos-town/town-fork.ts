import { Color, Vector3 } from 'three';
import type { RoadSection } from '../real-road/real-road';
import { surface } from '../real-road/road-mesh';

export function forkMarkings(forks: RoadSection[][]) {
  if (!forks.every(leg => leg.length)) return;
  const vertices: number[] = [], indices: number[] = [], colors: number[] = [];
  const asphalt = new Color(0x45494a), white = new Color(0xe7e3d6), yellow = new Color(0xf1bf50);
  const vertex = (p: Vector3, color: Color) => {
    color.toArray(colors, colors.length);
    return vertices.push(p.x, p.y, p.z) / 3 - 1;
  };
  function quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3, color: Color) {
    const k = vertex(a, color);
    vertex(b, color);
    vertex(c, color);
    vertex(d, color);
    if ((b.z - a.z) * (c.x - a.x) > (b.x - a.x) * (c.z - a.z)) indices.push(k,k+1,k+2,k+2,k+1,k+3);
    else indices.push(k,k+2,k+1,k+2,k+3,k+1);
  }
  function at(leg: RoadSection[], d: number, offset: number, lift = .025) {
    const i = leg.findIndex(s => -s.p.z >= d);
    const a = leg[Math.max(0,i - 1)], b = leg[i];
    const t = a === b ? 0 : (d + a.p.z) / (a.p.z - b.p.z);
    const point = (s: RoadSection) => new Vector3(s.p.x + s.tz * offset, s.p.y + lift, s.p.z - s.tx * offset);
    return point(a).lerp(point(b), t);
  }
  for (const leg of forks) {
    leg.sort((a,b) => b.p.z - a.p.z);
    const direction = Math.sign(-leg[0].tz);
    const arrow = (length: number, x: number) => at(leg, 83 + direction * length, x);
    quad(arrow(-3,-.22), arrow(-3,.22), arrow(1,-.22), arrow(1,.22), white);
    quad(arrow(1,-1), arrow(1,1), arrow(3,-.01), arrow(3,.01), white);
  }
  const [right, left] = forks;
  const inside = (leg: RoadSection[], d: number, inset: number, lift = .025) => {
    const s = leg.find(section => -section.p.z >= d)!;
    return at(leg, d, s.radius - inset, lift);
  };
  for (let d = 51.63; d < 73; d += 1) {
    const end = Math.min(73, d + 1);
    quad(inside(left,d,.35,-.015), inside(right,d,.35,-.015),
      inside(left,end,.35,-.015), inside(right,end,.35,-.015), asphalt);
    for (const leg of forks) {
      quad(inside(leg,d,.06), inside(leg,d,.18), inside(leg,end,.06), inside(leg,end,.18), yellow);
    }
  }
  for (let d = 60; d < 72; d += 2) {
    quad(inside(left,d,.06), inside(right,d+1,.06), inside(left,d+.16,.06), inside(right,d+1.16,.06), yellow);
  }
  return surface(vertices,indices,colors);
}
