const assert = require('node:assert/strict');

// Compare sustained drops between surveyed nodes, independent of the number of arc samples.
const runs = [
  [268122219, 2734782614, 2734782701, .10],
  [740589256, 2377098291, 2377098457, .10],
  [384888780, 3882446229, 3882446192, .09],
];

module.exports = function checkTouge(pack, tiles) {
  for (const [way, start, end, minimum] of runs) {
    const rows = tiles.flatMap(tile => tile.roads.filter(row => row[0] === way));
    const graph = new Map();
    for (const [,a,b,x,y,z,u,v,w] of rows) {
      const distance = Math.hypot(u-x,w-z)/100;
      for (const [from,to,drop] of [[a,b,y-v],[b,a,v-y]]) {
        if (!graph.has(from)) graph.set(from,[]);
        graph.get(from).push({ to, distance, drop: drop/100 });
      }
    }
    const visited = new Set([start]);
    const queue = [{node: start, run: 0, fall: 0}];
    const name = pack.manifest.roads[way].name;
    for (const {node,run,fall} of queue) {
      if (node === end) break;
      for (const {to,distance,drop} of graph.get(node) ?? []) {
        if (visited.has(to)) continue;
        visited.add(to);
        queue.push({node: to, run: run+distance, fall: fall+drop});
      }
    }
    const descent = queue.find(item => item.node === end);
    assert(descent && descent.run > 500 && descent.fall/descent.run >= minimum,
      'Lost sustained descent on ' + name);
    console.log(name, Math.round(descent.run), 'm, drop', descent.fall.toFixed(1), 'm');
  }
};
