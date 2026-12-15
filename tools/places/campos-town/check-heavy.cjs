const assert = require('node:assert/strict');
const { Vector2 } = require('three');

function point(span, n) {
  return n === span.a ? [span.x, span.z] : [span.x + span.dx, span.z + span.dz];
}

function approach(pack, span, node, length) {
  const [x,z] = point(span,node);
  for (;;) {
    node = span.a === node ? span.b : span.a;
    const [u,v] = point(span,node);
    const run = Math.hypot(u-x,v-z);
    const arms = pack.connections.get(node);
    if (arms.length !== 2 || run >= length) return [(u-x)/run,(v-z)/run,run];
    span = arms[0] === span ? arms[1] : arms[0];
  }
}

// Sweep the same three collision probes as place-support, including both overhangs.
function fits(world, top, spec, turn, start, end, radius) {
  const { x,z,u,v,g,h,angle,run } = turn;
  const side = Math.sign(angle);
  const trim = radius * Math.tan(Math.abs(angle)/2);
  const offset = (start * (u*g + v*h) - end) / Math.sin(angle) - trim;
  const X = x-v*start + u*offset, Z = z+u*start + v*offset;
  const half = spec.wid / 2, reach = spec.len/2 - half;
  const normal = new Vector2();
  const pos = new Vector2();
  for (let i = -12; i <= 92; i++) {
    const a = angle*Math.min(1,Math.max(0,i/80));
    const c = Math.cos(a), d = Math.sin(a);
    const tx = u*c-v*d, tz = v*c+u*d;
    const extra = i < 0 ? i/2 : Math.max(0,i-80)/2;
    const px = X+side*radius*(tz-v)+extra*tx;
    const pz = Z+side*radius*(u-tx)+extra*tz;
    // A short link ends at the next intersection, where a new steering input is needed.
    if (i > 80 && (px-x)*g+(pz-z)*h > run) break;
    for (let front = -1; front <= 1; front += .125) for (const side of [-1,1]) {
      const along = spec.len/2 * front, across = half * side;
      pos.set(top.x+px+tx*along-tz*across, top.z+pz+tz*along+tx*across);
      if (world.collide(pos,.15,normal) || !world.onRoad(pos.x,pos.y)) return false;
    }
    for (const k of [-1,0,1]) {
      pos.set(top.x+px+tx*reach*k,top.z+pz+tz*reach*k);
      if (!world.onRoad(pos.x,pos.y) || world.collide(pos,half,normal)) return false;
    }
  }
  return true;
}

module.exports = function checkHeavy(world, { CONFIG, BUS_WHEELBASE_RATIO, CAMPOS_TOP }) {
  const pack = world.pack;
  const failed = [];
  let turns = 0;
  for (const [node, arms] of pack.connections) {
    if (arms.length < 3) continue;
    const axis = arms.filter(s => s.corridor === pack.manifest.capivariAxis[0] && s.road.lanes === 4);
    if (axis.length !== 2) continue;
    for (const incoming of axis) for (const outgoing of arms) {
      if (outgoing.road.oneWay || outgoing.road.lanes !== 2) continue;
      const [x,z] = point(incoming,node);
      const [a,b] = approach(pack,incoming,node,16);
      const [g,h,run] = approach(pack,outgoing,node,26);
      const angle = Math.atan2(b*g-a*h,-a*g-b*h);
      if (Math.abs(Math.abs(angle)-Math.PI/2) > 25*Math.PI/180) continue;
      const turn = { x,z,u:-a,v:-b,g,h,angle,run };
      // Reverse traversal uses the opposite lane centres on the same two arms.
      for (const direction of [1,-1]) {
        turns++;
        for (const type of ['sedan','truck','bus']) {
          const spec = CONFIG.VEHICLES[type];
          const ratio = type === 'bus' ? BUS_WHEELBASE_RATIO : CONFIG.WHEELBASE_RATIO;
          const radius = spec.len * ratio / Math.tan(spec.steerMax);
          const start = direction * incoming.laneWidth * (angle * direction > 0 ? 1.5 : .5);
          const end = direction * outgoing.laneWidth / 2;
          const lines = [[start,end], [start,end-direction], [start-.6*direction,end-direction]];
          if (angle * direction > 0) {
            lines.push([start-1.2*direction,end-direction], [start-1.2*direction,end]);
          }
          if (!lines.some(([s,e]) => [.5,2,4].some(r => fits(world,CAMPOS_TOP,spec,turn,s,e,radius+r)))) {
            failed.push([type,node,direction,Math.round(angle*180/Math.PI)]);
          }
        }
      }
    }
  }
  console.log({turns,failed});
  assert.equal(turns,144);
  assert.deepEqual(failed,[]);
};
