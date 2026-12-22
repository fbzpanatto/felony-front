import * as T from 'three';

export const enum Joint { Torso, Helmet, Thigh, Shin, Boot, Arm, Forearm, Glove }
export const SIDE_JOINTS = Joint.Glove - Joint.Thigh + 1;
export const JOINT_COUNT = Joint.Thigh + 2 * SIDE_JOINTS;

type Ring = [y: number, width: number, depth: number, z: number, textureY: number];
type Patch = [x: number, width: number];
let cached: T.BufferGeometry | undefined;

export function riderGeometry(): T.BufferGeometry {
  if (cached) return cached;
  const vertices: number[] = [], uv: number[] = [], indices: number[] = [];
  const joints: number[] = [], weights: number[] = [];
  const seams: number[][] = [];

  function shell(joint: Joint, n: number, [u, w]: Patch, rows: Ring[]): void {
    const start = vertices.length / 3, stride = n + 1;
    rows.forEach(([y, rx, rz, z, v], i) => {
      const base = start + stride * i;
      seams.push([base, base + n]);
      for (let j = 0; j <= n; j++) {
        const a = 2 * Math.PI * (j % n) / n + (joint === Joint.Helmet ? Math.PI : 0);
        const s = Math.sin(a), c = Math.cos(a);
        const chin = joint === Joint.Helmet && i < 3 ? Math.max(c, 0) : 0;
        vertices.push(rx * s, y - 25 * chin, z + rz * c + 14 * chin);
        uv.push((u + 2 + (w - 4) * j / n) / 1024, (v + 2) / 1024);
        joints.push(joint, 0, 0, 0);
        weights.push(1, 0, 0, 0);
        if (i && j < n) {
          const b = base + j, a = b - stride;
          indices.push(a, a + 1, b, b, a + 1, b + 1);
        }
      }
    });
    const end = start + stride * (rows.length - 1);
    for (let j = 1; j < n - 1; j++) {
      indices.push(start, start + j + 1, start + j, end, end + j, end + j + 1);
    }
  }

  shell(Joint.Torso, 12, [0, 256], [
    [-99, 94, 62, -5, 166], [-55, 160, 118, -8, 151], [32, 179, 142, -8, 134],
    [130, 153, 119, -7, 113], [217, 157, 120, -15, 96], [327, 194, 151, -30, 68],
    [420, 210, 152, -32, 45], [490, 196, 122, -23, 30], [532, 102, 91, -12, 18],
    [550, 92, 86, 0, 14], [626, 69, 67, 0, 4],
  ]);
  shell(Joint.Helmet, 16, [256, 256], [
    [-121, 104, 126, 15, 166], [-103, 132, 158, 14, 151], [-62, 150, 174, 9, 127],
    [-29, 155, 177, 5, 111], [32, 156, 180, 1, 80], [67, 153, 173, -2, 63],
    [108, 137, 145, -8, 43], [142, 105, 111, -11, 26], [160, 60, 65, -12, 12],
    [168, 15, 16, -12, 4],
  ]);

  for (const offset of [0, SIDE_JOINTS]) {
    shell(Joint.Thigh + offset, 8, [0, 128], [
      [-63, 42, 42, 0, 260], [-12, 81, 81, 7, 250], [68, 85, 91, 4, 235],
      [235, 94, 105, 2, 205], [410, 110, 112, 0, 182], [505, 56, 58, 0, 174],
    ]);
    shell(Joint.Shin + offset, 8, [0, 128], [
      [-15, 51, 53, 0, 334], [93, 61, 68, -4, 314], [230, 79, 85, -6, 288],
      [353, 71, 74, 2, 265], [419, 46, 53, 2, 253],
    ]);
    shell(Joint.Boot + offset, 8, [384, 128], [
      [-98, 62, 140, 55, 334], [-74, 66, 150, 60, 306], [-23, 62, 141, 60, 272],
      [15, 60, 83, 4, 220], [70, 57, 58, -2, 174],
    ]);
    shell(Joint.Arm + offset, 7, [128, 128], [
      [-54, 39, 42, 0, 268], [12, 63, 68, 2, 248], [110, 70, 73, 5, 232],
      [245, 87, 89, 0, 206], [319, 84, 79, -4, 186], [373, 40, 43, -1, 174],
    ]);
    shell(Joint.Forearm + offset, 7, [128, 128], [
      [-14, 38, 39, 0, 334], [69, 49, 48, 0, 324], [111, 55, 55, 0, 307],
      [221, 66, 70, 0, 287], [324, 62, 64, 0, 268], [374, 37, 40, 0, 256],
    ]);
    shell(Joint.Glove + offset, 6, [256, 128], [
      [-48, 40, 34, 4, 334], [-14, 59, 54, 1, 273], [39, 61, 62, -5, 209], [62, 36, 34, -6, 174],
    ]);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  geometry.scale(.001, .001, .001);
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('skinIndex', new T.Uint16BufferAttribute(joints, 4));
  geometry.setAttribute('skinWeight', new T.Float32BufferAttribute(weights, 4));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const normals = geometry.getAttribute('normal');
  for (const [a, b] of seams) {
    const n = new T.Vector3().fromBufferAttribute(normals, a).add(new T.Vector3().fromBufferAttribute(normals, b)).normalize();
    normals.setXYZ(a, n.x, n.y, n.z);
    normals.setXYZ(b, n.x, n.y, n.z);
  }
  return cached = geometry;
}
