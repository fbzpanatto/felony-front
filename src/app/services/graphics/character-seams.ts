import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { splitSkinEdges, type Join } from './character-edges';

type Stitch = readonly number[];
type Garment = { seams: readonly Stitch[]; joins: readonly Join[] };

// The passenger atlas concatenates the same UV islands as urban-man.
const shirt: Garment = {
  seams: [
    [172,173], [205,206,199,193], [198,211], [212,213], [207,208],
    [185,200], [164,165], [195,196], [147,148], [136,137], [40,92],
    [175,161,162], [135,146], [151,163], [131,142], [107,108], [93,94],
    [201,203], [197,209], [181,182], [170,184], [188,189], [174,179],
    [171,183,187], [190,191], [178,180], [139,158], [115,116], [126,127],
    [129,130], [119,97], [123,124], [102,103], [83,87], [8,14],
    [154,155], [156,157], [152,153], [166,167], [101,120,122], [117,118],
    [96,98], [4,78], [15,16], [75,88], [1,84], [2,18], [26,27],
    [6,7], [11,12,13], [77,81], [85,86], [20,21], [32,33], [17,22], [28,29], [34,35],
  ],
  joins: [[207,203,209,.54], [194,193,161,.5], [110,116,139,.6], [100,86,101,.52]],
};

const trousers: Garment = {
  seams: [
    [5,26], [34,43], [6,8], [7,84,97], [115,116], [173,181],
    [25,28,41], [27,72], [85,86,98], [110,144], [73,74], [20,22], [15,17],
    [92,93], [94,95], [138,139], [141,142], [123,129], [124,132], [125,126],
    [130,131], [159,160], [158,161], [156,157], [184,185,186,179], [188,189],
    [150,187], [182,183], [21,32], [48,51], [76,77],
  ],
  joins: [[6,43,7,.53], [119,98,110,.4], [15,16,76,.33], [20,21,74,.31]],
};

const cache = new WeakMap<BufferGeometry, BufferGeometry>();

function stitch(geometry: BufferGeometry, offset: number, garment: Garment): void {
  const joints = geometry.getAttribute('skinIndex'), weights = geometry.getAttribute('skinWeight');
  const morph = geometry.morphAttributes;
  const fields = [geometry.getAttribute('position'), geometry.getAttribute('normal'),
    ...(morph.position ?? []), ...(morph.normal ?? [])];
  if (geometry.hasAttribute('color')) {
    const colors = [geometry.getAttribute('color'), ...(morph.color ?? [])];
    fields.push(...colors);
    if (garment === shirt) {
      // The collar has one skin-coloured vertex inside the shirt island in every outfit.
      const collar = offset + 80;
      for (const c of colors) c.setXYZ(offset + 132, c.getX(collar), c.getY(collar), c.getZ(collar));
    }
  }
  const sum = new Vector3(), point = new Vector3();
  for (const seam of garment.seams) {
    const first = offset + seam[0];
    for (const field of fields) {
      sum.set(0, 0, 0);
      for (const i of seam) sum.add(point.fromBufferAttribute(field, offset + i));
      sum.divideScalar(seam.length);
      for (const i of seam) field.setXYZ(offset + i, sum.x, sum.y, sum.z);
    }
    if (!joints || !weights) continue;
    for (const field of [joints, weights]) {
      const x = field.getX(first), y = field.getY(first), z = field.getZ(first), w = field.getW(first);
      for (const i of seam) field.setXYZW(offset + i, x, y, z, w);
    }
  }
  for (const [i, a, b, t] of garment.joins) {
    const island = garment.seams.find(seam => seam.includes(i)) ?? [i];
    for (const field of fields) {
      sum.fromBufferAttribute(field, offset + a).lerp(point.fromBufferAttribute(field, offset + b), t);
      for (const vertex of island) field.setXYZ(offset + vertex, sum.x, sum.y, sum.z);
    }
  }
  if (joints && weights) splitSkinEdges(geometry, garment.joins);
}

export function characterGeometry(source: BufferGeometry, passengers: boolean): BufferGeometry {
  const cached = cache.get(source);
  if (cached) return cached;
  const vertices = source.getAttribute('position').count, indices = source.index?.count;
  const batch = passengers && vertices === 1395 && indices === 4197;
  const top = !passengers && vertices === 214 && indices === 738;
  const legs = !passengers && vertices === 190 && indices === 561;
  if (!batch && !top && !legs) return source;

  const geometry = source.clone();
  if (batch) {
    stitch(geometry, 478, shirt);
    stitch(geometry, 785, trousers);
    const cloth = new Float32Array(vertices);
    cloth.fill(1, 478, 692);
    cloth.fill(1, 785, 975);
    geometry.setAttribute('cloth', new Float32BufferAttribute(cloth, 1));
  } else {
    stitch(geometry, 0, top ? shirt : trousers);
  }
  cache.set(source, geometry);
  return geometry;
}
