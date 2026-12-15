const assert = require('node:assert/strict');

module.exports = function checkGround(lib, assets) {
  const { ForestPlanting, forestSector, Scene, ChunkViewCull, STATIC_SHADOW, OrthographicCamera } = lib;
  const scene = new Scene();
  const camera = new OrthographicCamera(-80, 80, 80, -80, -300, 2000);
  const cull = new ChunkViewCull();
  for (const [index, limit] of [
    [3, 237],
    [4, 2103],
    [5, 237],
    [6, 1445],
  ]) {
    assert(assets.models[index].geometry.index.count <= 3 * limit);
  }

  // Compare identical placements to the previous rock, fern and broadleaf batches.
  const previous = { 2: 2, 3: 3, 4: 2, 5: 3, 6: 4 };
  const oldCosts = { 2: 2103, 3: 237, 4: 1445 };
  function sample(enabled, types, distance) {
    const root = new Scene();
    root.userData[STATIC_SHADOW] = true;
    const plants = new ForestPlanting(enabled);
    for (const [i, type] of types.entries()) {
      plants.low(i * 2, 0, 0, 1, 0.3);
      plants.trees.at(-1).model = enabled ? type : previous[type];
    }
    plants.triangles = 20000;
    const { near, far } = forestSector(root, root, plants, assets);
    scene.add(root);
    camera.position.set(0, 50, distance);
    camera.lookAt(0, 0, distance);
    scene.updateMatrixWorld(true);
    cull.hide(scene, camera, camera.position.clone().setY(0));
    cull.show();
    const meshes = [...near, far];
    const active = meshes.filter((m) => m.visible);
    const calls = active.length;
    const triangles = active.reduce((sum, m) => {
      const cost = enabled || m === far ? m.geometry.index.count / 3 : oldCosts[near.indexOf(m)];
      return sum + cost * m.count;
    }, 0);
    assert.equal(
      active.reduce((sum, m) => sum + m.count, 0),
      types.length
    );
    if (enabled && types.length === 1) {
      if (distance < 12) assert.equal(near[types[0]].count, 1);
      else assert.equal(far.instanceMatrix.array[4], 3 * types[0]);
    }
    for (const mesh of meshes) mesh.dispose();
    scene.remove(root);
    return { calls, triangles };
  }

  for (const types of [[3], [4], [5], [6], [3, 5], [4, 6], [3, 4, 2], [4, 3, 4, 5, 2, 3, 6, 2]]) {
    for (const distance of [0, 8, 20]) {
      const before = sample(false, types, distance);
      const after = sample(true, types, distance);
      assert(after.calls <= before.calls && after.triangles <= before.triangles);
    }
  }
};
