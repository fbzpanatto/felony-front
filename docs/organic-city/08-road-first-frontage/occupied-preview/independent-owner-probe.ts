import assert from 'node:assert/strict';
import * as THREE from 'three';
import { occupiedScene, previewCells } from '../../../../tools/curved-corridor/occupied-scene';
import { CONFIG } from '../../../../src/app/models/constants';
const material = new THREE.MeshBasicMaterial();
const materials = [material, material, material, material] as const;
let tests = 0;
for (const margin of [0, 2] as const) {
  const scene = new THREE.Scene();
  const preview = occupiedScene(scene, margin, materials, () => ({ mesh: new THREE.Group(), dispose() {} }));
  const ref = preview.inspect();
  const intersect = (b: typeof ref.lots[0]['bounds'], key: string) => {
    const [i,j] = key.split(',').map(Number), h = CONFIG.CHUNK / 2;
    return b.minX < i * CONFIG.CHUNK + h && b.maxX > i * CONFIG.CHUNK - h &&
      b.minZ < j * CONFIG.CHUNK + h && b.maxZ > j * CONFIG.CHUNK - h;
  };
  for (const key of [...previewCells, ...previewCells.toReversed()]) {
    preview.setCells([key, key]);
    const now = preview.inspect();
    assert.deepEqual(now.cells, [key]);
    const [i, j] = key.split(',').map(Number);
    assert.deepEqual(now.mounted.filter(id => /^(road|pad):/.test(id)), [i === 0 ? 'road:' + j : 'pad:' + i + ':' + j]);
    assert.deepEqual(scene.children.map(mesh => mesh.name).sort(), now.mounted);
    for (const { id, bounds, collider, anchors } of ref.props) {
      const union = { minX: Math.min(bounds.minX, collider.minX, ...anchors.map(a => a.x)),
        minZ: Math.min(bounds.minZ, collider.minZ, ...anchors.map(a => a.z)),
        maxX: Math.max(bounds.maxX, collider.maxX, ...anchors.map(a => a.x)),
        maxZ: Math.max(bounds.maxZ, collider.maxZ, ...anchors.map(a => a.z)) };
      assert.equal(now.mounted.includes(id), intersect(union, key));
    }
    for (const { id, bounds } of ref.lots) assert(!intersect(bounds, key) || now.mounted.includes(id), id);
    const x = i === 0 ? 0 : (i * CONFIG.CHUNK / 2 + ref.padEdges.find(pad => pad.side === i)!.x) / 2;
    const { hits } = preview.support([{ x, z: j * CONFIG.CHUNK + (j === 15 ? -1.666 : 1.666) }])[0];
    assert(hits.length && hits.every(hit => hit.id.startsWith(i === 0 ? 'road:' : 'pad:')), JSON.stringify({ key, x, hits, padEdges: ref.padEdges }));
    const off = preview.support([{x: i === 0 ? x + (40 + ref.padEdges.find(pad => pad.side === 1)!.x) / 2 : 0, z: j * CONFIG.CHUNK + (j === 15 ? -1.666 : 1.666)}])[0];
    assert.equal(off.hits.length, 0);
    tests++;
  }
  preview.setCells([...previewCells].reverse());
  assert(preview.seams().every(seam => seam.count > 1 && seam.exact));
  preview.setCells([]);
  assert.deepEqual(scene.children, []);
}
console.log('PASS: ' + tests + ' repeated single-cell owner transitions across two margins, expected reference/intersection sets, supported ground, absent unmounted hits and complete release');
