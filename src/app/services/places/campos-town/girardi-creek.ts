import { MathUtils } from 'three';

interface Station { x: number; z: number; level: number; distance: number }

// Spring below the western crossing, then riffles down to the surveyed channel.
const profile = [
  [1580, -1440, 5.5], [1600, -1450, 4.4], [1620, -1461, 3.4],
  [1640, -1467, 1.8], [1650, -1473, 1.5], [1660, -1476, .45],
  [1680, -1484, -.2], [1700, -1488, -1.1], [1720, -1491.5, -1.35],
  [1740, -1494.5, -1.55], [1760, -1498.5, -1.8], [1780, -1502, -2.05],
  [1800, -1505.5, -2.8], [1820, -1510, -4.3], [1840, -1514, -6.7],
  [1860, -1519, -8.2], [1870, -1521.5, -10], [1880, -1526, -11.2],
  [1890, -1533, -12.9],
] as const;

export function girardiCreek(stations: Station[]) {
  const start = stations.findIndex(s => s.x >= 1580 && s.x < 1590 && Math.abs(s.z+1440) < 5);
  const end = stations.findIndex(s => s.x > 1890 && s.x <= 1900 && Math.abs(s.z+1540) < 8);
  if (start < 1 || end <= start || stations[end].level > -12.9) return;
  const controls: Station[] = profile.map(([x,z,level]) => ({ x, z, level, distance: stations[start].distance + x - 1580 }));
  stations.splice(start, end-start, ...controls);
  return controls;
}

export function creekBank(x: number, z: number, level: number, edge: number, ground: number, clearance: number) {
  const width = .18*Math.sin(x*.29+z*.5) + .12*Math.sin(z*1.3);
  const cut = .82*MathUtils.smoothstep(x,1790,1850)*(1-MathUtils.smoothstep(edge,-1,1));
  const bed = -.85-.92*MathUtils.smoothstep(x,1790,1860);
  const bank = MathUtils.clamp((edge-.2+width)*.55-cut,bed,3.6);
  const run = 3.65 + 8*MathUtils.smoothstep(x,1790,1895);
  const weight = MathUtils.clamp((clearance-1.55)/run,0,1) * (1-MathUtils.smoothstep(edge,3,15));
  return MathUtils.lerp(ground,level+bank,weight);
}
