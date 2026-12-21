import { Vector3 } from 'three';
import type { Figure } from './mesh';

type Section = readonly [y: number, radius: number, front: number, back: number,
  nose: number, breadth: number, sourceY: number, sourceRadius: number, lift: number];

// Horizontal sections register the bridge, nostrils, mouth and chin to the portrait.
const sections: readonly Section[] = [
  [1000, 1, -6, -8, 0, 1, 86, 4, 0],
  [996, 23, 20, -35, 0, 1, 115, 123, 0],
  [973, 49, 45, -60, 0, 1, 240, 254, 0],
  [960, 51, 50, -62, 0, 1, 329, 268, 0],
  [946, 51, 52, -63, 0, 1, 427, 274, 0],
  [940, 51, 53, -63, 1, 12, 470, 278, 0],
  [935, 51, 52, -62, 1, 10, 507, 279, 0],
  [933.5, 51, 51.7, -62, 1, 10, 517, 279, 0],
  [928, 51, 51, -61, 2, 9, 553, 279, 0],
  [922, 51.5, 52, -60, 3, 8, 597, 277, 0],
  [916, 52, 53, -59, 5, 8, 639, 274, 0],
  [911, 52, 54, -58, 7, 8, 674, 270, 0],
  [907, 51.5, 54, -57, 10, 9, 698, 266, 0],
  [904, 51, 54, -56, 11, 9, 719, 262, 0],
  [901, 50, 54, -55, 6, 10, 738, 259, 0],
  [898, 49, 54, -53, 2, 10, 758, 256, 0],
  [894, 48, 54, -51, 1, 12, 786, 252, 1],
  [887, 46.5, 55, -47, 0, 1, 834, 244, 3],
  [883, 45.5, 54, -44, 0, 1, 860, 239, 4],
  [878, 43, 52, -40, 0, 1, 893, 228, 6],
  [873, 39, 52, -35, 0, 1, 931, 203, 8],
  [868, 34, 52, -29, 0, 1, 963, 170, 9],
  [864, 29, 51, -24, 0, 1, 990, 141, 9],
  [861, 25, 49, -19, 0, 1, 1012, 115, 8],
  [858, 21, 46, -16, 0, 1, 1032, 90, 7],
  [858, .1, 10, 9.8, 0, 1, 1063, 1, 0],
];

function point(row: number, angle: number): Vector3 {
  const [y,w,front,back,nose,breadth,,,lift] = sections[row];
  const x = w*Math.sin(angle), c = Math.cos(angle);
  const mid = (front+back)*.5;
  const z = mid + c*(front-mid);
  const crown = Math.max(0,1-((y-937)/70)**2);
  const occiput = 18*crown*Math.max(0,-c);
  const cheek = Math.exp(-Math.pow((y-916)/13,2));
  const plane = Math.min(1,Math.max(0,(y-858)/26),Math.max(0,(987-y)/32));
  const side = x/w;
  const contour = c>0 ? c*side*side*plane*(17+cheek*9) : 0;
  const bridge = c>0 ? nose*Math.exp(-Math.pow(x/breadth,2)) : 0;
  return new Vector3(x, y+lift*(1-c)*.88, z+contour+bridge-occiput);
}

function normal(row: number, angle: number): Vector3 {
  if (row===0) return new Vector3(0,1,0);
  if (row===sections.length-1) return new Vector3(0,-1,0);
  const across = point(row,angle+.035).sub(point(row,angle-.035));
  const up = point(row-1,angle).sub(point(row+1,angle));
  return across.cross(up).normalize();
}

export function portrait(f: Figure, compact = false): void {
  const degrees = compact ? [0,10,24,41,63,90] : [0,4,8,13,19,26,34,43,53,64,76,90];
  const rows = compact ? [0,2,3,6,9,10,13,15,17,21,24,sections.length-1] : sections.map((_,i)=>i);
  const angles = [...degrees.slice(1).reverse().map(d=>-d),...degrees];
  f.surface('face',angles.length-1,rows.length-1,(i,row) => {
    const j = rows[row];
    const a = angles[i]*Math.PI/180;
    const [y,,,,,,py,r] = sections[j];
    const s = Math.sin(a);
    const chin = Math.min(1,Math.max(0,(921-y)/30));
    const uv = s*(1.058-.058*s*s) + chin*(a*2/Math.PI-s)*s**6;
    return {
      point: point(j,a), normal: normal(j,a),
      u: (627 + r*uv-340)/580, v: (py-76)/1000,
    };
  });
  const back = compact ? 4 : 8;
  f.surface('nape',back,rows.length-1,(i,row) => {
    const j = rows[row];
    const a = Math.PI*(.5+i/back);
    return {point:point(j,a),normal:normal(j,a),u:i/back,v:(1000-sections[j][0])/144};
  });
}
