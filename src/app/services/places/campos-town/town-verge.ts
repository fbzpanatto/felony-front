import { markingGaps } from './town-markings';
import { hash2, hash3 } from '../../../models/utils';
import type { RoadRect, RoadVerge } from '../real-road/road-landscape';
import type { TownPack, TownSpan, TownTile } from './town-pack';
import type { plantingArea } from './town-vegetation';

type Bank = { x: number; y: number; z: number; size: number; rank: number };

export function townVerge(pack: TownPack, tile: TownTile, allow: ReturnType<typeof plantingArea>,
                          floor: (x: number, z: number) => number) {
  const spans = pack.spans(tile);
  return ({ ix, iz, sizeX, sizeZ }: RoadRect): RoadVerge => {
    const left = ix * sizeX, top = iz * sizeZ;
    const spots: Bank[] = [];
    const saplings: Bank[] = [];
    const used = new Set<number>();

    function cluster(s: TownSpan, side: number) {
      const cx = s.x + s.dx / 2, cz = s.z + s.dz / 2;
      const a = Math.round(cx * 10), b = Math.round(cz * 10);
      const rank = hash3(a,b,side);
      if (rank > Math.min(.85, .16 / Math.sqrt(s.invLengthSq))) return;
      const tx = s.dx * Math.sqrt(s.invLengthSq), tz = s.dz * Math.sqrt(s.invLengthSq);
      const radius = (s.radius + s.endRadius) / 2;
      const offset = 5.5 + hash3(a,b,side*5) * 6;
      const count = 2 + Math.floor(hash3(a,b,side*3) * 3);
      for (let k = 0; k <= count; k++) {
        const tree = k === count;
        const across = side * (radius + (tree ? 12 + hash3(a,b,side*31)*2.5 : offset + 4 * hash3(a,b,side*(11+k)) - 2));
        const along = tree ? 0 : (k - (count-1)/2) * 2.35;
        const x = cx + across*tz + along*tx, z = cz - across*tx + along*tz;
        if (x < left+2 || x > left+sizeX-2 || z < top+2 || z > top+sizeZ-2) continue;
        const cell = Math.floor(x/2)*8192 + Math.floor(z/2);
        if (used.has(cell) || !allow(x,z,tree ? 11.5 : 4.8)) continue;
        const y = floor(x,z), rise = y - (s.y + s.dy/2);
        if (rise > 1.6 || Math.abs(floor(x+1,z)-floor(x-1,z)) > 1.4 ||
            Math.abs(floor(x,z+1)-floor(x,z-1)) > 1.4) continue;
        used.add(cell);
        (tree ? saplings : spots).push({ x, y, z, size: .38 + .48 * hash3(a,b,side*(20+k)), rank });
      }
    }

    for (const s of spans) {
      if (s.z > -60 || markingGaps(pack).has(s.a) || markingGaps(pack).has(s.b)) continue;
      if (s.x < left-32 || s.x > left+sizeX+32 || s.z < top-32 || s.z > top+sizeZ+32) continue;
      cluster(s, -1);
      cluster(s, 1);
    }
    // Only redistribute existing donors within their own instancing sector.
    spots.sort((a,b) => a.rank - b.rank);
    saplings.sort((a,b) => a.rank - b.rank);
    return (x,z,kind) => {
      if (kind === 'sapling') {
        if (z > -60 || hash2(Math.round(x*11),Math.round(z*13)) > .38) return;
        return saplings.pop();
      }
      if (!spots.length || z > -60 || hash2(Math.round(x*7),Math.round(z*7)) < .3) return;
      const spot = spots.pop()!;
      return kind === 'rock' ? { ...spot, size: spot.size * .73 } : spot;
    };
  };
}
