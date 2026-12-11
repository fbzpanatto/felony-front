import { connectRoadLanes, directedRoadLanes } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/models/road-lanes';

const points: Record<string, readonly [number, number]> = {
  a: [0, 0], b: [60, 0], c: [60, 80], d: [0, 80], e: [30, 0], f: [30, 80],
};
const choices = {
  twoWay: ['ab','bc','cd','da'],
  replacedEdge: ['ab1','bc','cd','da'],
  attachedLink: ['ae','eb','bc','cf','fd','da','ef1'],
};
for (const [name, ids] of Object.entries(choices)) {
  const lanes = ids.flatMap(id => {
    const [startNodeId, endNodeId] = id;
    const start = points[startNodeId], end = points[endNodeId];
    const tangent = {x: end[0]-start[0], z: end[1]-start[1]};
    return directedRoadLanes({id, startNodeId, endNodeId, startTangent: tangent, endTangent: tangent, profileId: id.length === 3 ? 'local-one-way-v1' : 'local-two-way-v1'});
  });
  const junctions = Object.keys(points).map(nodeId => connectRoadLanes({nodeId, kind:'junction', connectors:lanes.filter(l => l.toNodeId===nodeId).flatMap(from=>
    lanes.filter(to => to.fromNodeId===nodeId && from.roadId!==to.roadId).map(to=>{
      const cross = from.toTangent.x*to.fromTangent.z-from.toTangent.z*to.fromTangent.x;
      return {fromLaneId:from.id,toLaneId:to.id,movement:cross===0?'through':cross>0?'left':'right',crossesMedian:false};
    }))}, lanes));
  const broken = junctions.flatMap(j => j.links.filter(link => {
    const lane = lanes.find(l => l.id === link.laneId)!;
    return ((lane.toNodeId===j.nodeId && !link.successors.length)||(lane.fromNodeId===j.nodeId && !link.predecessors.length));
  }).map(link => [j.nodeId,link.laneId]));
  const reachable = lanes.map(l => {
    const seen = new Set([l.id]);
    const queue = [l.id];
    while (queue.length) {
      const id=queue.shift();
      for (const j of junctions) for (const c of j.connectors) if(c.fromLaneId===id&&!seen.has(c.toLaneId)){seen.add(c.toLaneId);queue.push(c.toLaneId);}
    }
    return seen.size;
  });
  console.log(JSON.stringify({name, lanes:lanes.length, broken, minLaneReachability:Math.min(...reachable), maxLaneReachability:Math.max(...reachable)}));
}
