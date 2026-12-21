import { pacer } from '../../city/street-pacer';
import { RAIL_OFFSET, type RoadSection } from '../real-road/real-road';

const KERB_RADIUS = 4;
const REACH = 14;
const MAX_PUSH = 2;
const STEPS = 4;
const END_FADE = 8;
const HAIRPIN_SPAN = 6;
const HAIRPIN_COS = -.5;
const CLEAN = .15;
const BLEND = 3;
const smoothstep = (t: number) => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);

interface Link { s: RoadSection; dir: 1 | -1 }
interface End { run: number; start: boolean }

const key = (s: RoadSection) => Math.round(s.p.x * 1000) * 2 ** 26 + Math.round(s.p.z * 1000);

function chains(runs: readonly RoadSection[][]): Link[][] {
  const section = ({ run, start }: End) => start ? runs[run][0] : runs[run][runs[run].length - 1];
  const ends = new Map<number, End[]>();
  runs.forEach((run, i) => {
    for (const start of [true, false]) {
      const k = key(start ? run[0] : run[run.length - 1]);
      const list = ends.get(k) ?? [];
      list.push({ run: i, start });
      ends.set(k, list);
    }
  });
  // Through roads share one averaged tangent at the node, so match on it, junctions included.
  const next = (end: End) => {
    const a = section(end);
    const matches = ends.get(key(a))!.filter(o => o.run !== end.run && Math.abs(a.tx * section(o).tx + a.tz * section(o).tz) > .9999);
    return matches.length === 1 ? matches[0] : undefined;
  };
  const used = new Set<number>(), result: Link[][] = [];
  runs.forEach((_, i) => {
    if (used.has(i)) return;
    let head: End = { run: i, start: true };
    const seen = new Set([i]);
    for (let back = next(head); back && !seen.has(back.run); back = next(head)) {
      head = { run: back.run, start: !back.start };
      seen.add(back.run);
    }
    const out: Link[] = [];
    for (let at: End | undefined = head; at && !used.has(at.run); at = next({ run: at.run, start: !at.start })) {
      used.add(at.run);
      const list = runs[at.run], dir = at.start ? 1 : -1;
      for (let k = 0; k < list.length; k++) out.push({ s: list[at.start ? k : list.length - 1 - k], dir });
    }
    result.push(out);
  });
  return result;
}

// A tight bend pinches the inner kerb into a crease. Roll a disc of KERB_RADIUS along the land side
// and drop the kerb to where it can reach: the corner rounds off into the verge, never into the lanes.
export function* roundInnerKerbs(runs: readonly RoadSection[][]) {
  const pause = pacer();
  const widen = new Map<RoadSection, [number, number]>();
  const apply = ({ s, dir }: Link, side: number, push: number) => {
    const pair = widen.get(s) ?? [0, 0];
    const slot = side * dir > 0 ? 1 : 0;
    pair[slot] = Math.max(pair[slot], push);
    widen.set(s, pair);
  };
  const ends = new Map<number, number>();
  for (const run of runs) for (const s of [run[0], run[run.length - 1]]) ends.set(key(s), (ends.get(key(s)) ?? 0) + 1);
  for (const chain of chains(runs)) {
    if (pause()) yield;
    const n = chain.length;
    if (n < 3) continue;
    const along = new Float64Array(n);
    for (let i = 1; i < n; i++) {
      along[i] = along[i - 1] + Math.hypot(chain[i].s.p.x - chain[i - 1].s.p.x, chain[i].s.p.z - chain[i - 1].s.p.z);
    }
    // Junction returns are trimmed and arced from the original kerb, so the rounding fades out at every junction.
    const clear = new Float64Array(n).fill(Infinity);
    for (let i = 0; i < n; i++) if (i === 0 || i === n - 1 || (ends.get(key(chain[i].s)) ?? 0) > 2) clear[i] = 0;
    for (let i = 1; i < n; i++) clear[i] = Math.min(clear[i], clear[i - 1] + along[i] - along[i - 1]);
    for (let i = n - 2; i >= 0; i--) clear[i] = Math.min(clear[i], clear[i + 1] + along[i + 1] - along[i]);
    for (const side of [-1, 1] as const) {
      const x = new Float64Array(n), z = new Float64Array(n), ox = new Float64Array(n), oz = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const { s, dir } = chain[i], out = side * dir, r = s.radius + RAIL_OFFSET;
        ox[i] = s.tz * out;
        oz[i] = -s.tx * out;
        x[i] = s.p.x + ox[i] * r;
        z[i] = s.p.z + oz[i] * r;
      }
      // Disc centres follow the kerb's own normal: on a widening taper it leans off the section normal.
      const kx = new Float64Array(n), kz = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        let a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
        while (a > 0 && along[i] - along[a] < 1e-6) a--;
        while (b < n - 1 && along[b] - along[i] < 1e-6) b++;
        let dx = x[b] - x[a], dz = z[b] - z[a];
        const length = Math.hypot(dx, dz);
        if (length < 1e-6) {
          kx[i] = ox[i];
          kz[i] = oz[i];
          continue;
        }
        dx /= length;
        dz /= length;
        const sign = Math.sign(dz * ox[i] - dx * oz[i]) || 1;
        kx[i] = dz * sign;
        kz[i] = -dx * sign;
      }
      // Discs touching the kerb, also between samples, may stand on the verge only if no kerb point is inside.
      const discs: number[] = [];
      let lo = 0;
      for (let j = 0; j < n; j++) {
        if (!(j % 64) && pause()) yield;
        while (along[lo] < along[j] - REACH) lo++;
        for (let step = 0; step < (j < n - 1 ? STEPS : 1); step++) {
          const t = step / STEPS, k = Math.min(n - 1, j + 1);
          let nx = kx[j] + (kx[k] - kx[j]) * t, nz = kz[j] + (kz[k] - kz[j]) * t;
          const length = Math.hypot(nx, nz);
          if (length < 1e-6) continue;
          nx /= length;
          nz /= length;
          const cx = x[j] + (x[k] - x[j]) * t + nx * KERB_RADIUS, cz = z[j] + (z[k] - z[j]) * t + nz * KERB_RADIUS;
          let free = true;
          for (let m = lo; m < n && along[m] <= along[j] + REACH; m++) {
            if ((x[m] - cx) ** 2 + (z[m] - cz) ** 2 < (KERB_RADIUS - .01) ** 2) {
              free = false;
              break;
            }
          }
          if (free) discs.push(along[j], cx, cz);
        }
      }
      // Both arms of a hairpin would be pushed onto one point of the same disc.
      const hairpin = (i: number) => {
        let a = i, b = i;
        while (a > 0 && along[a] > along[i] - HAIRPIN_SPAN) a--;
        while (b < n - 1 && along[b] < along[i] + HAIRPIN_SPAN) b++;
        const u = chain[a], v = chain[b];
        return (u.s.tx * v.s.tx + u.s.tz * v.s.tz) * u.dir * v.dir < HAIRPIN_COS;
      };
      // A kerb already pinched to a point (inside of a hairpin) is left as built, and the rounding fades out before it.
      const fade = clear.slice();
      for (let i = 0, j = 1; j < n; j++) {
        if (along[j] - along[i] < 1e-6) continue;
        const tx = chain[i].s.tx * chain[i].dir, tz = chain[i].s.tz * chain[i].dir;
        if ((x[j] - x[i]) * tx + (z[j] - z[i]) * tz < CLEAN * (along[j] - along[i])) fade[i] = fade[j] = 0;
        i = j;
      }
      for (let i = 1; i < n; i++) fade[i] = Math.min(fade[i], fade[i - 1] + along[i] - along[i - 1]);
      for (let i = n - 2; i >= 0; i--) fade[i] = Math.min(fade[i], fade[i + 1] + along[i + 1] - along[i]);
      const pushes = new Float64Array(n);
      let first = 0;
      for (let i = 0; i < n; i++) {
        if (!(i % 64) && pause()) yield;
        while (first < discs.length && discs[first] < along[i] - REACH) first += 3;
        // The two copies of a section on a shared node must keep one kerb tip.
        if (i && along[i] - along[i - 1] < 1e-6) {
          pushes[i] = pushes[i - 1];
          continue;
        }
        if (hairpin(i)) continue;
        let push = Infinity;
        for (let d = first; d < discs.length && discs[d] <= along[i] + REACH; d += 3) {
          // First point of the outward ray inside this disc.
          const cx = discs[d + 1] - x[i], cz = discs[d + 2] - z[i];
          const b = cx * ox[i] + cz * oz[i], c = cx * cx + cz * cz - KERB_RADIUS * KERB_RADIUS;
          const root = b * b - c;
          if (root < 0 || b + Math.sqrt(root) < 0) continue;
          push = Math.min(push, Math.max(0, b - Math.sqrt(root)));
        }
        // No disc in reach: the verge is too thin to round here, leave the kerb alone.
        if (push === Infinity) continue;
        push = Math.min(push, MAX_PUSH) * smoothstep(fade[i] / END_FADE);
        if (push >= .01) pushes[i] = push;
      }
      // Raw pushes step between neighbouring discs; blend them along the kerb so the new edge stays fair.
      const raw = pushes.slice();
      for (let i = 0; i < n; i++) {
        if (!raw[i]) continue;
        let sum = 0, weight = 0;
        for (let k = i; k >= 0 && along[i] - along[k] <= BLEND; k--) {
          const w = 1 - (along[i] - along[k]) / BLEND;
          sum += raw[k] * w; weight += w;
        }
        for (let k = i + 1; k < n && along[k] - along[i] <= BLEND; k++) {
          const w = 1 - (along[k] - along[i]) / BLEND;
          sum += raw[k] * w; weight += w;
        }
        pushes[i] = Math.min(raw[i], sum / weight);
      }
      // A pushed kerb must still run forward, and a kerb already pinched near a fold stays to the junction code.
      for (let changed = true, pass = 0; changed && pass < 8; pass++) {
        changed = false;
        for (let i = 0, j = 1; j < n; j++) {
          if (along[j] - along[i] < 1e-6) continue;
          const tx = chain[i].s.tx * chain[i].dir, tz = chain[i].s.tz * chain[i].dir;
          const before = (x[j] - x[i]) * tx + (z[j] - z[i]) * tz;
          const after = (x[j] + ox[j] * pushes[j] - x[i] - ox[i] * pushes[i]) * tx
            + (z[j] + oz[j] * pushes[j] - z[i] - oz[i] * pushes[i]) * tz;
          if ((pushes[i] || pushes[j]) && (before < CLEAN * (along[j] - along[i]) || after < .02)) {
            let end = j;
            while (end < n - 1 && along[end + 1] - along[j] < 1e-6) end++;
            let start = i;
            while (start > 0 && along[i] - along[start - 1] < 1e-6) start--;
            for (let k = start; k <= end; k++) pushes[k] = 0;
            changed = true;
          }
          i = j;
        }
      }
      for (let i = 0; i < n; i++) if (pushes[i]) apply(chain[i], side, pushes[i]);
    }
  }
  // Run ends on one node share a kerb tip even when no chain links them; widen them alike.
  const nodes = new Map<number, RoadSection[]>();
  for (const run of runs) {
    for (const s of [run[0], run[run.length - 1]]) {
      const list = nodes.get(key(s)) ?? [];
      list.push(s);
      nodes.set(key(s), list);
    }
  }
  for (const list of nodes.values()) {
    if (list.length < 2) continue;
    const head = list[0];
    const same = list.filter(s => Math.abs(s.tx * head.tx + s.tz * head.tz) > .9999);
    const flip = (s: RoadSection) => s.tx * head.tx + s.tz * head.tz < 0;
    let left = 0, right = 0;
    for (const s of same) {
      const [l, r] = widen.get(s) ?? [0, 0];
      left = Math.max(left, flip(s) ? r : l);
      right = Math.max(right, flip(s) ? l : r);
    }
    if (!left && !right) continue;
    for (const s of same) widen.set(s, flip(s) ? [right, left] : [left, right]);
  }
  for (const [s, [left, right]] of widen) {
    const shift = (right - left) / 2;
    s.p.x += s.tz * shift;
    s.p.z -= s.tx * shift;
    s.radius += (left + right) / 2;
    s.divider -= shift;
    s.layout = { ...s.layout, radius: s.radius };
  }
}
