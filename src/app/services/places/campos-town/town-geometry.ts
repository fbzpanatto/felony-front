import * as T from 'three';

// Compact only identical vertex tuples. UV seams, split normals and triangle order must survive.
export function compactLevels(levels: T.BufferGeometry[]) {
  const source = levels[0];
  if (!source.index || source.morphAttributes.position) return;
  const entries = Object.entries(source.attributes);
  const attrs: T.BufferAttribute[] = [];
  for (const [name,attr] of entries) {
    if (!(attr instanceof T.BufferAttribute) || !(attr.array instanceof Float32Array) ||
        levels.some(g => !g.index || g.getAttribute(name) !== attr)) return;
    attrs.push(attr);
  }
  const count = source.getAttribute('position').count;
  const heads = new Int32Array(count).fill(-1), links = new Int32Array(count);
  const remap = new Uint32Array(count);
  const bits = attrs.map(a => new Uint32Array(a.array.buffer,a.array.byteOffset,a.array.length));
  let size = 0;
  for (let i=0; i<count; i++) {
    let hash = 2166136261;
    for (let j=0; j<attrs.length; j++) {
      const width = attrs[j].itemSize;
      for (let k=0; k<width; k++) hash = Math.imul(hash ^ bits[j][i*width+k],16777619);
    }
    const bucket = (hash >>> 0) % count;
    let match = heads[bucket];
    search: for (; match >= 0; match = links[match]) {
      for (let j=0; j<attrs.length; j++) {
        const width = attrs[j].itemSize;
        for (let k=0; k<width; k++) if (bits[j][i*width+k] !== bits[j][match*width+k]) continue search;
      }
      break;
    }
    if (match >= 0) {
      remap[i] = remap[match];
      continue;
    }
    links[i] = heads[bucket];
    heads[bucket] = i;
    remap[i] = size++;
  }
  if (size < count) {
    attrs.forEach((attr,j) => {
      const width = attr.itemSize;
      const compact = new T.BufferAttribute(new Float32Array(size*width),width,attr.normalized);
      for (let i=0; i<count; i++) compact.copyAt(remap[i],attr,i);
      for (const level of levels) level.setAttribute(entries[j][0],compact);
    });
  }
  for (const level of levels) {
    const old = level.index!;
    if (size === count && (size >= 65535 || old.array instanceof Uint16Array)) continue;
    const index = size < 65535 ? new Uint16Array(old.count) : new Uint32Array(old.count);
    for (let i=0; i<index.length; i++) index[i] = remap[old.getX(i)];
    level.setIndex(new T.BufferAttribute(index,1));
  }
}
