const assert = require('node:assert/strict');

module.exports = function checkStreaming(lib, assets) {
  const scene = new lib.Scene();
  const stage = new lib.Group();
  const view = new lib.ChunkViewCull();
  const camera = new lib.OrthographicCamera(-80, 80, 80, -80, .1, 300);
  stage.userData[lib.STATIC_SHADOW] = true;
  const levels = assets.models.slice(0, 3).map(() => [
    new lib.SphereGeometry(1, 12, 8), new lib.SphereGeometry(1, 7, 5), new lib.SphereGeometry(1, 4, 2),
  ]);
  const trees = { ...assets, levels, depth: new lib.MeshDepthMaterial() };
  const tiles = [0, 2000].map(x => {
    const tile = new lib.Group(), plants = new lib.ForestPlanting();
    for (let i = 0; i < 12; i++) plants.place({}, i % 3, x + i * 3, 0, 0, .7, 4, 10);
    lib.forestSector(tile, tile, plants, trees, 1);
    return tile;
  });
  scene.add(stage);
  let batch;
  for (const [i, origin] of [[0, 0], [1, 1850], [1, 2000], [0, 0]]) {
    stage.clear().add(tiles[i]);
    lib.refreshTileViews(stage);
    stage.position.set(3840, 982, -45360);
    scene.position.set(-3840 - origin, 0, 45360);
    const x = i * 2000 - origin;
    camera.position.set(x, 1032, 20);
    camera.lookAt(x, 982, 0);
    scene.updateMatrixWorld(true);
    view.hide(scene, camera, stage.position.clone().setX(3840 + i * 2000));
    const stats = lib.forestStats(scene);
    assert.equal(stats.total, 12);
    assert.equal(stats.levels.reduce((a, b) => a + b), 12);
    const parent = scene.getObjectByName('SP-123 / Campos forest');
    assert(parent.visible);
    const mesh = parent.children[0];
    if (batch) assert.equal(batch, mesh);
    batch = mesh;
    const geometry = mesh.geometry;
    assert(geometry.drawRange.count > 0);
    const positions = geometry.getAttribute('position');
    for (let k = 0; k < geometry.drawRange.count; k++) {
      const px = positions.getX(geometry.index.array[k]) + parent.position.x + scene.position.x;
      assert(Math.abs(px - x) < 50, 'Tree from an evicted stage tile');
    }
    view.show();
  }
  scene.remove(stage);
  view.hide(scene, camera);
  assert.equal(batch.parent.visible, false);
  view.show();
};
