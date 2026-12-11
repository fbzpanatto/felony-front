import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { planRegion, sharedRegionPortal, regionAtPosition } from '../../../src/app/models/regional-plan';

const seed = (n: number) => n.toString(16).padStart(32, '0');
type Coord = Parameters<typeof planRegion>[1];
type Plan = ReturnType<typeof planRegion>;

function walk(arcs: Map<string, string[]>, start: string): Set<string> {
  const visited = new Set<string>();
  const stack = [start];
  while (stack.length > 0) {
    const at = stack.pop()!;
    if (visited.has(at)) continue;
    visited.add(at);
    for (const to of arcs.get(at) ?? []) stack.push(to);
  }
  return visited;
}

function verifyConnected(plans: Plan[]): void {
  const forward = new Map<string, string[]>();
  const backward = new Map<string, string[]>();
  const positions = new Map<string, {x: number; z: number; level: number}>();
  const ids = new Set<string>();
  for (const plan of plans) {
    for (const {id, x, z, level} of plan.nodes) {
      if (positions.has(id)) assert.deepEqual(positions.get(id), {x, z, level});
      else positions.set(id, {x, z, level});
    }
  }
  const add = (from: string, to: string) => {
    assert(positions.has(from), from);
    assert(positions.has(to), to);
    forward.set(from, [...(forward.get(from) ?? []), to]);
    backward.set(to, [...(backward.get(to) ?? []), from]);
  };
  for (const plan of plans) {
    for (const edge of plan.edges) {
      assert(!ids.has(edge.id), edge.id);
      ids.add(edge.id);
      assert(edge.from !== edge.to);
      if (edge.directions !== 'reverse') add(edge.from, edge.to);
      if (edge.directions !== 'forward') add(edge.to, edge.from);
    }
  }
  const start = positions.keys().next().value!;
  assert.equal(walk(forward, start).size, positions.size);
  assert.equal(walk(backward, start).size, positions.size);
}

type Point = { x: number; z: number };
const cross = (a: Point, b: Point, c: Point) => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
const on = (a: Point, b: Point, c: Point) => cross(a,b,c) === 0 &&
  c.x >= Math.min(a.x,b.x) && c.x <= Math.max(a.x,b.x) &&
  c.z >= Math.min(a.z,b.z) && c.z <= Math.max(a.z,b.z);
function verifyNoHiddenCrossings(plan: Plan) {
  const same = (a: Point, b: Point) => a.x === b.x && a.z === b.z;
  for (let i = 0; i < plan.edges.length; i++) {
    const a = plan.edges[i];
    for (let j = i + 1; j < plan.edges.length; j++) {
      const b = plan.edges[j];
      const shareNode = a.from === b.from || a.from === b.to || a.to === b.from || a.to === b.to;
      for (let k = 1; k < a.points.length; k++) {
        const e = a.points[k-1], f = a.points[k];
        for (let l = 1; l < b.points.length; l++) {
          const g = b.points[l-1], h = b.points[l];
          assert(!(cross(e,f,g)*cross(e,f,h)<0 && cross(g,h,e)*cross(g,h,f)<0),
            `Strict crossing ${plan.id} ${a.id} ${b.id}`);
          for (const [p,q,r] of [[e,f,g],[e,f,h],[g,h,e],[g,h,f]]) {
            if (on(p,q,r)) assert(shareNode && (same(p,r) || same(q,r)),
              `Hidden touch/overlap ${plan.id} ${a.id} ${b.id}`);
          }
        }
      }
    }
  }
}


function validateLocalShape(world: string, plan: Plan) {
  const {i,j} = plan.coord;
  const x0 = 640*i-40, z0=640*j-40;
  const nodes = new Map(plan.nodes.map(n=>[n.id,n]));
  assert.equal(nodes.size,plan.nodes.length);
  const nodePositions = new Set<string>();
  const edgeIds = new Set<string>();
  for (const node of plan.nodes) {
    assert(Number.isSafeInteger(node.x) && Number.isSafeInteger(node.z));
    assert(node.x>=x0 && node.x<=x0+640 && node.z>=z0 && node.z<=z0+640);
    const key=JSON.stringify([node.x,node.z,node.level]);
    assert(!nodePositions.has(key));
    nodePositions.add(key);
  }
  for (const e of plan.edges) {
    for (const n of [e.from,e.to]) assert(nodes.has(n));
    const from=nodes.get(e.from)!, to=nodes.get(e.to)!;
    assert.deepEqual(e.points[0],{x:from.x,z:from.z});
    assert.deepEqual(e.points.at(-1),{x:to.x,z:to.z});
    for(let k=1;k<e.points.length;k++) assert(Math.hypot(e.points[k-1].x-e.points[k].x,e.points[k-1].z-e.points[k].z)>0);
    assert(!edgeIds.has(e.id));
    edgeIds.add(e.id);
  }
  for (const p of plan.portals) {
    const localApproaches=plan.edges.filter(e=>e.from===p.id||e.to===p.id);
    assert.equal(localApproaches.length,1);
    assert.equal(localApproaches[0].profile,p.profile);
    assert.equal(localApproaches[0].directions,p.directions);
    const local=localApproaches[0], next=local.from===p.id?local.points[1]:local.points.at(-2)!;
    const dx=next.x-p.x, dz=next.z-p.z;
    assert(dx*p.tangent.z-dz*p.tangent.x===0);
    const owned=p.owner.i===i&&p.owner.j===j;
    assert(owned ? dx*p.tangent.x+dz*p.tangent.z<0 : dx*p.tangent.x+dz*p.tangent.z>0);
    const other=owned?p.neighbor:p.owner;
    assert.deepEqual(p,sharedRegionPortal(world,plan.coord,other));
    const positiveSide=regionAtPosition(p.x,p.z);
    assert.deepEqual(positiveSide,p.neighbor);
  }
  for (const poi of plan.landmarks) {
    const district=plan.districts.find(d=>d.id===poi.districtId);
    assert(district);
    assert.equal(poi.accessNodeId,district.accessNodeId);
    assert(nodes.has(poi.accessNodeId));
  }
  if (!plan.water) return;
  const w=plan.water;
  assert.equal(w.minX,x0);
  assert.equal(w.maxX,x0+640);
  assert(w.minZ>z0 && w.maxZ<z0+640);
  assert(w.minZ<w.maxZ);
  const wet=plan.edges.filter(e=>e.points.some((p,k,a)=>k&&Math.min(p.z,a[k-1].z)<=w.maxZ&&Math.max(p.z,a[k-1].z)>=w.minZ));
  assert.deepEqual(wet.map(e=>e.id),[w.crossing.roadId]);
  assert.equal(wet[0].directions,'both');
  const approach=wet[0].points;
  assert.equal(approach[0].x,w.crossing.x);
  assert.equal(approach[1].x,w.crossing.x);
  assert(Math.min(approach[0].z,approach[1].z)<w.minZ);
  assert(Math.max(approach[0].z,approach[1].z)>w.maxZ);
}

const coordinates: Coord[] = [];
for (let i=-8;i<=8;i++) for (let j=-8;j<=8;j++) coordinates.push({i,j});
const maxSize = {nodes:0, edges:0, districts:0, landmarks:0, portals:0};
let observations=0;
const shapeDigests = new Set<string>();
const topologyDigests = new Set<string>();
const landmarkDigests = new Set<string>();
const landUses = new Set<string>();
const directions = new Set<string>();
let waterObservations = 0;
const digests: string[] = [];
for (let n=1;n<=12;n++) {
  const world = seed(n);
  const plans: Plan[] = [];
  for (const coord of coordinates) {
    const plan = planRegion(world,coord);
    for (const k of Object.keys(maxSize) as (keyof typeof maxSize)[]) maxSize[k] = Math.max(maxSize[k], plan[k].length);
    for (const to of [{i:coord.i+1,j:coord.j},{i:coord.i,j:coord.j+1}]) {
      const portal = sharedRegionPortal(world,coord,to);
      assert(portal);
      assert.deepEqual(sharedRegionPortal(world,to,coord),portal);
    }
    for(const district of plan.districts) landUses.add(district.use);
    for(const edge of plan.edges) directions.add(edge.directions);
    waterObservations+=Number(!!plan.water);
    verifyNoHiddenCrossings(plan);
    validateLocalShape(world,plan);
    assert.deepEqual(regionAtPosition(coord.i*640-40,coord.j*640-40),coord);
    plans.push(plan);
    observations++;
  }
  verifyConnected(plans);
  verifyConnected(plans.map(plan => {
    const edges=plan.edges.filter(e=>e.profile==='arterial');
    const ids=new Set(edges.flatMap(e=>[e.from,e.to]));
    return {...plan,edges,nodes:plan.nodes.filter(n=>ids.has(n.id))};
  }));
  for (const limits of [[-2147483648,-2147483648],[-2147483648,2147483647],[2147483647,-2147483648],[2147483647,2147483647]]) {
    const neighbors = [limits, [limits[0] + (limits[0] > 0 ? -1 : 1),limits[1]], [limits[0], limits[1] + (limits[1] > 0 ? -1 : 1)]]
      .map(([i,j])=>planRegion(world,{i,j}));
    verifyConnected(neighbors);
    for (const p of neighbors) {
      validateLocalShape(world,p);
      verifyNoHiddenCrossings(p);
    }
  }
  const reversed = [...coordinates].reverse().map(c=>planRegion(world,c)).reverse();
  assert.deepEqual(plans, reversed);
  const digest = createHash('sha256').update(JSON.stringify(plans)).digest('hex');
  digests.push(digest);
  shapeDigests.add(JSON.stringify(plans.map(p=>p.edges.map(e=>[e.from,e.to,e.directions,e.profile]))));
  topologyDigests.add(JSON.stringify(plans.map(p=>p.edges.map(e=>[e.from,e.to]))));
  landmarkDigests.add(JSON.stringify(plans.map(p=>p.landmarks.map(l=>[l.kind,l.districtId]))));
}
assert.equal(shapeDigests.size,12);
assert.equal(topologyDigests.size,12);
assert.equal(landmarkDigests.size,12);
assert.equal(directions.size,3);
assert.equal(landUses.size,6);
assert(waterObservations>0);
console.log(JSON.stringify({observations,maxSize,uniqueDirectedGraphSignatures:shapeDigests.size,uniqueNondirectionalGraphSignatures:topologyDigests.size,uniqueLandmarkArrangements:landmarkDigests.size,waterObservations,landUses:[...landUses],directions:[...directions],aggregate:createHash('sha256').update(digests.join('')).digest('hex')}));
