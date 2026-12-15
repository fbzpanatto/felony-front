const assert = require('node:assert/strict');

module.exports = function checkTransition(lib, assets) {
  const scene = new lib.Scene();
  const root = new lib.Scene();
  let camera = new lib.OrthographicCamera(-100, 100, 100, -100, -300, 2000);
  const cull = new lib.ChunkViewCull();
  root.userData[lib.STATIC_SHADOW] = true;
  root.position.set(3840, 982, -45360);
  scene.position.set(-3800, 0, 45360);
  scene.add(root);
  const plants = new lib.ForestPlanting();
  for (let i = 0; i < 24; i++) {
    plants.place({ quad() {} }, i % 3, i * 10, 4, 0, 0.3, 8, 10);
  }
  const { near, far } = lib.forestSector(root, root, plants, assets);
  scene.updateMatrixWorld(true);
  const focus = root.position.clone();
  function step(distance) {
    focus.set(root.position.x - distance, root.position.y + 4, root.position.z);
    const target = focus.clone().add(scene.position);
    camera.position.copy(target);
    camera.position.y += 70;
    camera.lookAt(target);
    cull.hide(scene, camera, focus);
    const hits = [];
    for (const m of [...near, far]) {
      if (!root.visible || !m.visible) continue;
      const a = m.instanceMatrix.array;
      for (let j = 0; j < m.count * 16; j += 16) {
        if (a[j + 12] !== 0) continue;
        const base = a[j + 13] - (m === far ? a[j + 5] / 2 : 0);
        assert(Math.abs(base - 4) < 1e-4);
        hits.push({ print: m === far, coverage: a[j + 3] });
      }
    }
    cull.show();
    if (distance > 150) return assert.equal(hits.length, 0);
    if (hits.length === 2) {
      assert.notEqual(hits[0].print, hits[1].print);
      assert.equal(hits[0].coverage, hits[1].coverage);
      assert(hits[0].coverage > 0 && hits[0].coverage < 1);
      return hits[0].coverage;
    }
    assert.equal(hits.length, 1, 'Tree doubled or vanished at ' + distance);
    return hits[0].print ? 'print' : 'glb';
  }
  const travel = Array.from({ length: 161 }, (_, i) => Math.abs(80 - i));
  for (const distance of travel) assert.equal(step(distance), 'print');
  step(200);
  assert.equal(step(0), 'glb');
  for (const distance of travel) assert.equal(step(distance), 'glb');
  camera = new lib.MountainCamera(110, 1, 0.1, 2000);
  for (const distance of travel) assert.equal(step(distance), 'glb');
  step(200);
  for (const distance of travel) assert.equal(step(distance), 'print');
  camera = new lib.PerspectiveCamera(110, 1, 0.1, 2000);
  const fade = Array.from({ length: 53 }, (_, i) => step(38 - i / 4));
  assert.equal(fade.shift(), 'print');
  assert.equal(fade.pop(), 'glb');
  assert(fade.every((value, i) => Number.isFinite(value) && (!i || value > fade[i - 1])));
  for (let i = 0; i < fade.length; i++) assert.equal(step(25.25 + i / 4), fade[fade.length - 1 - i]);
  assert.equal(step(38), 'print');
};
