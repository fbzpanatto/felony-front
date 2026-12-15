import { MeshoptSimplifier as S } from 'meshoptimizer';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
await S.ready;
function resize(jpeg) {
  const temp = fs.mkdtempSync(join(tmpdir(), 'forest-texture-'));
  const input = join(temp, 'source.jpg'),
    output = join(temp, 'map.jpg');
  try {
    fs.writeFileSync(input, jpeg);
    execFileSync('convert', [input, '-resize', '512x512', '-quality', '90', output], { timeout: 10000 });
    return fs.readFileSync(output);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}
const source = 'output/vegetacao-glb/';
const output = 'public/assets/places/campos-town/forest/';
for (const [name, goal, scale, offset] of [
  ['rocha-granitica', 236, 1, 0.12],
  ['conjunto-rochas', 236, 1.08, 0.15],
  ['samambaia', 2050, 1, 0.165],
  ['capim-serrano', 1444, 0.83, 0.17],
]) {
  const root = source + name + '/';
  const files = fs.readdirSync(root).filter((x) => x.endsWith('.glb'));
  assert.equal(files.length, 1, name);
  const file = fs.readFileSync(root + files[0]);
  const end = 20 + file.readUInt32LE(12),
    g = JSON.parse(file.subarray(20, end)),
    b = file.subarray(end + 8);
  function data(a) {
    const v = g.bufferViews[a.bufferView];
    return new (a.componentType === 5126 ? Float32Array : a.componentType === 5125 ? Uint32Array : Uint16Array)(
      b.buffer,
      b.byteOffset + (v.byteOffset || 0),
      v.byteLength / (a.componentType === 5123 ? 2 : 4)
    );
  }
  assert.equal(g.meshes.length, 1);
  assert.equal(g.meshes[0].primitives.length, 1);
  assert.deepEqual(g.meshes[0].primitives[0].attributes, { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 });
  assert.equal(g.meshes[0].primitives[0].indices, 3);
  assert.equal(g.images[0].mimeType, 'image/jpeg');
  const [pos, nor, uv, ind] = g.accessors.map(data);
  for (let j = 0; j < pos.length; j++) pos[j] = pos[j] * scale + (j % 3 === 1 ? offset : 0);
  const [idx, err] = S.simplifyWithAttributes(
    Uint32Array.from(ind),
    pos,
    3,
    uv,
    2,
    [0.12, 0.12],
    null,
    goal * 3,
    0.3,
    name === 'samambaia' ? ['Permissive', 'Regularize', 'Prune'] : []
  );
  const [remap, n] = S.compactMesh(idx);
  assert(idx.length > 0 && idx.length <= goal * 3 && n < 65536, name);
  console.log(name, ind.length / 3, idx.length / 3, n, err);
  const bins = [];
  let size = 0;
  function push(ar) {
    let buf = Buffer.from(ar.buffer, ar.byteOffset, ar.byteLength);
    let v = { buffer: 0, byteLength: buf.length, byteOffset: size };
    bins.push(buf, Buffer.alloc((4 - (buf.length % 4)) % 4));
    size += Math.ceil(buf.length / 4) * 4;
    return v;
  }
  const img = g.bufferViews[g.images[0].bufferView];
  const jpeg = b.subarray(img.byteOffset || 0, (img.byteOffset || 0) + img.byteLength);
  const tex = resize(jpeg);
  g.bufferViews = [pos, nor, uv].map((ar, i) => {
    let k = i === 2 ? 2 : 3;
    let out = new Float32Array(k * n);
    for (let j = 0; j < remap.length; j++) if (remap[j] < n) out.set(ar.subarray(j * k, j * k + k), remap[j] * k);
    const a = g.accessors[i];
    a.count = n;
    a.bufferView = i;
    delete a.min;
    delete a.max;
    if (!i)
      for (const key of ['min', 'max'])
        a[key] = [0, 1, 2].map((d) => Math[key](...out.filter((_, j) => j % 3 === d)));
    return push(out);
  });
  g.bufferViews.push(push(Uint16Array.from(idx)), push(tex));
  g.accessors[3] = { bufferView: 3, componentType: 5123, count: idx.length, type: 'SCALAR' };
  g.images[0].bufferView = 4;
  g.buffers = [{ byteLength: size }];
  g.materials[0].doubleSided = true;
  g.asset.generator = 'meshoptimizer';
  let json = Buffer.from(JSON.stringify(g));
  json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 32)]);
  const hdr = new Uint32Array([0x46546c67, 2, 28 + json.length + size, json.length, 0x4e4f534a]);
  fs.writeFileSync(
    output + name + '.glb',
    Buffer.concat([
      Buffer.from(hdr.buffer),
      json,
      Buffer.from(new Uint32Array([size, 0x004e4942]).buffer),
      ...bins,
    ])
  );
}
