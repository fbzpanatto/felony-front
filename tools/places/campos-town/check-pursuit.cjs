const assert = require('node:assert/strict');

module.exports = function checkPursuit(world, { pursuitSteps, nearestOnPaths, CAMPOS_TOP: top }) {
  const build = pursuitSteps(world);
  let step = build.next();
  while (!step.done) step = build.next();
  const graph = step.value;
  for (const path of graph.traffic.paths) {
    for (let k = 0; k < path.xs.length; k++) {
      if (path.kind === 'connector' && path.turnRadius > 0) {
        assert(world.onRoad(path.xs[k], path.zs[k]), 'Connector outside pavement at ' + [path.id,k]);
      }
      const level = top.y + world.grade.at(path.xs[k]-top.x, path.zs[k]-top.z);
      assert(Math.abs(path.ys[k]-level) < .001, 'Traffic above or below pavement at ' + [path.id,k]);
    }
  }
  const hit = {};
  for (const path of graph.paths) {
    for (let i = 0; i < path.xs.length; i++) {
      const x = path.xs[i], z = path.zs[i];
      assert(world.onRoad(x,z), 'Police lane outside asphalt at ' + [x,z]);
      assert(Number.isFinite(path.ys[i]));
    }
    for (const id of path.succ) {
      const next = graph.paths[id];
      assert(Math.hypot(path.xs.at(-1)-next.xs[0],path.zs.at(-1)-next.zs[0]) < .01,
        'Disconnected police route at ' + path.id);
    }
  }
  for (const [x,z] of [[0,30],[510,-1103],[2067,-2285],[4061,-3626],[669,-1234]]) {
    const u = top.x+x, v = top.z+z;
    assert(nearestOnPaths(graph,u,v,true,12,0,0,hit,world.groundY(u,v)), 'Missing pursuit lane ' + [x,z]);
  }
};
