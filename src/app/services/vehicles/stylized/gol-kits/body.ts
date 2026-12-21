import { graphite, Panels, Point, Profile } from './surface';

const white = 0xffffff;

function arch(p: Panels, side: number, hub: number): void {
  const { width, paint, trim, floor } = p;
  const front = hub > 0;
  const span = 74;
  const angles = Array.from({length: 33}, (_,i) => Math.PI*i/32);
  const path = [-1,...angles,4];
  const position = (angle: number, offset: number, x: number): Point => {
    const a = Math.min(Math.PI,Math.max(0,angle));
    const reach = 367 + offset * (front && a < .7 ? .59 : 1);
    const y = a === angle ? 315 + Math.sin(a)*(356+offset) : floor+18;
    const z = hub + Math.cos(a)*reach;
    return [side*x,y,z];
  };
  const section: Profile = [[0,866],[0,width-14],[13,width],[31,width-3],[50,width-19],[span,884],[span+2,833]];
  paint.loft(white,path.map(a => section.map(([offset,x]) => position(a,offset,x))));
  trim.loft(graphite,path.map(a => [[-5,855],[-5,width-9],[2,width-3],[2,855]].map(([d,x]) => position(a,d,x))));
}

function sill(p: Panels, s: number): void {
  const { width, paint, trim, floor, street } = p;
  const stations = [[-860,0,938],[-696,1,934],[-394,.2,929],[509,0,923],[860,.6,922],[1003,0,923]];
  const shape = (z: number, rise: number, flank: number): Point[] => {
    const x = width-(street ? 0 : 15)*(1-rise);
    const shoulder = (street ? 313 : 389)+25*rise;
    const end = z === -860 ? -21 : z === 1003 ? 33 : 0;
    const profile: Profile = [[849,450],[flank,450],[flank+6,434],[street ? 929 : flank+8,shoulder],
      [x-25,shoulder-21],[x-22,floor+90+rise*47],[x+3,floor+38],[x,floor+15],[840,floor+15]];
    return profile.map(([u,y]) => [s*u,y,z+end*Math.max(0,(y-315)/135)]);
  };
  paint.loft(white,stations.map(([z,r,flank]) => shape(z,r,flank)));
  const edge = width+6;
  trim.loft(graphite,stations.map(([z,r]) => {
    const x = edge + r*10;
    return [[846,floor+19],[x,floor+24],[x,floor],[844,floor]].map(([u,y]) => [s*u,y,z]);
  }));
  if (street) return;
  const vent = (d: number): Point[] => [
    [s*(width+d),floor+64,-777],[s*(width+d),floor+219,-702],
    [s*(width-28+d),floor+104,-271],[s*(width-27+d),floor+66,-393],
  ];
  trim.loft(graphite,[vent(-62),vent(9)]);
}

function spoiler(p: Panels): void {
  const { paint, trim, street } = p;
  if (street) {
    paint.loft(white,[-652,-564,0,564,652].map(x => {
      const d = Math.abs(x)*.06;
      return [[x,1380,-1170+d],[x,1437,-1190+d],[x,1455,-1465+d],[x,1426,-1474+d],[x,1368,-1298+d]];
    }));
    return;
  }
  const half = 768;
  const y = 1498;
  const rear = -1525;
  for (const s of [-1,1]) {
    trim.across(graphite,s*447,s*496,[[1378,-1120],[1427,-1156],[y+13,rear+195],[y+5,rear+85],[1370,-1283]]);
  }

  paint.loft(white,[-half,-half*.84,0,half*.84,half].map(x => {
    const d = Math.abs(x)/half;
    return [[0,235],[28,202],[55,-10],[29,-17],[-9,148]].map(([v,z]) => [x,y+v+14*d,rear+z+68*d]);
  }));
  for (const s of [-1,1]) {
    paint.across(white,s*(half-7),s*(half+12),[[y-36,rear+72],[y+100,rear+24],[y+81,rear+209],[y+27,rear+332],[y-35,rear+260]]);
  }
}

export function body(p: Panels): void {
  for (const side of [-1,1]) {
    sill(p,side);
    if (!p.street) {
      arch(p,side,1371);
      arch(p,side,-1230);
    }
  }
  spoiler(p);
}
