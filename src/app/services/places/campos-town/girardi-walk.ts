import type { TownTile } from './town-pack';

interface Point { x: number; z: number; y: number }
export interface WalkSpan {
  a: Point;
  b: Point;
  width: number;
  bridge: boolean;
}

const board = [
  [1606, -1466.35, 7.85], [1614, -1469.85, 7.23], [1623, -1473.85, 6.54],
  [1632, -1477.75, 5.86], [1641, -1481.25, 5.13], [1650, -1482.95, 4.48],
  [1660, -1484.95, 3.83], [1670, -1486.8, 3.2], [1680, -1488.76, 2.6],
  [1690, -1490.51, 2], [1700, -1492.26, 1.46], [1710, -1494.01, 1.14],
  [1720, -1495.76, 1], [1730, -1497.51, .98], [1740, -1499.26, 1.02],
  [1750, -1501.01, .97], [1760, -1502.74, .86], [1770, -1504.46, .7],
  [1780, -1506.18, .44], [1790, -1507.9, .09], [1800, -1509.62, -.38],
  [1810, -1511.38, -.95], [1820, -1514.4, -1.72], [1830, -1517.68, -2.79],
  [1840, -1520.96, -3.9], [1850, -1524.25, -5.01],
].map(([x,z,y]) => ({x,z,y}));

export const walk: WalkSpan[] = board.slice(1).map((b,i) => ({a: board[i], b, width: 3.6, bridge: false}));
walk.push({ a: {x:1641, z:-1480.15, y:5.13}, b: {x:1641, z:-1443.7, y:9.85}, width: 3, bridge:true });

export function ownsWalk(tile: TownTile) {
  return tile.j === -4 && (tile.i === 3 || tile.i === 4);
}

export function walkPoint({a,b,bridge}: WalkSpan, t: number, offset = 0) {
  return { x: a.x + (b.x-a.x)*t + (bridge ? offset : 0),
    z: a.z + (b.z-a.z)*t + (bridge ? 0 : offset), y: a.y + (b.y-a.y)*t };
}

export function walkHeight(x: number, z: number) {
  if (x < 1606 || x > 1850 || z < -1527 || z > -1443.69) return;
  for (const {a,b,width,bridge} of walk) {
    if (x < a.x - (bridge ? width/2 : 0) || x > b.x + (bridge ? width/2 : 0)) continue;
    const t = bridge ? (z-a.z)/(b.z-a.z) : (x-a.x)/(b.x-a.x);
    if (t < -1e-6 || t > 1+1e-6 || (!bridge && Math.abs(z-a.z-(b.z-a.z)*t) > width/2)) continue;
    return a.y + (b.y-a.y)*t;
  }
  return;
}
