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

function checkTranchesi(world, { CONFIG, BUS_WHEELBASE_RATIO, CAMPOS_TOP, TownBarriers, townRoad, drain }) {
  const tile = world.pack.tile(6,-4);
  const road = drain(townRoad(world.pack,tile,new TownBarriers(),world.route.sections[1]));
  const paint = new TownBarriers();
  for (const i of road.spans) {
    const a = road.sections[i], b = road.sections[i+1];
    if (a.layout.lanes === 2) paint.add(a.p.x,a.p.z,b.p.x,b.p.z);
    for (const side of [-1,1]) {
      if (road.skipEdge(a,side)) continue;
      const u = road.edgeLine(a,side), v = road.edgeLine(b,side);
      paint.add(a.p.x+a.tz*u,a.p.z-a.tx*u,b.p.x+b.tz*v,b.p.z-b.tx*v);
    }
  }

  // Tangent entry and circular sweep between the two junctions, in local metres.
  const paths = [
    { x:3066.75, z:-1408, radius:14.1, angle:.61, reverse:true },
    { x:3067.25, z:-1407.25, radius:19.9, angle:.55, reverse:false },
  ];
  const normal = new Vector2(), pos = new Vector2();
  for (const { x,z,radius,angle,reverse } of paths) {
    for (const type of ['truck','bus']) {
      const spec = CONFIG.VEHICLES[type];
      const ratio = type === 'bus' ? BUS_WHEELBASE_RATIO : CONFIG.WHEELBASE_RATIO;
      assert(radius >= spec.len*ratio/Math.tan(spec.steerMax));
      const length = radius*(angle+Math.PI/2);
      const steps = Math.ceil((length+26)*8);
      for (let i=0; i<=steps; i++) {
        const s = (reverse ? steps-i : i)*(length+26)/steps-26;
        const a = angle-Math.max(0,s)/radius;
        const tx = Math.cos(a), tz = Math.sin(a);
        const px = x-radius*tz+Math.min(0,s)*tx;
        const pz = z+radius*tx+Math.min(0,s)*tz;
        for (let k=-8; k<=8; k++) for (const side of [-1,1]) {
          const u = px+tx*k*spec.len/16-tz*side*spec.wid/2;
          const v = pz+tz*k*spec.len/16+tx*side*spec.wid/2;
          pos.set(CAMPOS_TOP.x+u,CAMPOS_TOP.z+v);
          assert(!paint.push(u,v,.2,normal), type+' touches Tranchesi markings at '+[u,v]);
          assert(world.onRoad(pos.x,pos.y) && !world.collide(pos,.15,normal), type+' leaves Tranchesi at '+[u,v]);
        }
      }
    }
  }
}

function checkNeighborhoods(world, { CONFIG, BUS_WHEELBASE_RATIO, CAMPOS_TOP }) {
  const nodes = [2377098171,2377098339,2734830540,2724396335,2376435104,3773388398];
  const pack = world.pack;
  const offsets = [pack.widths.avenueLane/2,2.4,1.7,3.75,4.5];
  let checked = 0;
  for (const node of nodes) {
    const arms = pack.connections.get(node);
    assert.equal(arms.length, node === 2376435104 || node === 3773388398 ? 3 : 4);
    for (const incoming of arms) for (const outgoing of arms) {
      if (incoming === outgoing) continue;
      const [x,z] = point(incoming,node);
      const turns = [];
      for (const reach of [15,11,19,8]) {
        const [a,b] = approach(pack,incoming,node,reach);
        const [g,h,run] = approach(pack,outgoing,node,reach);
        const angle = Math.atan2(b*g-a*h,-a*g-b*h);
        if (Math.abs(angle) < .65) continue;
        turns.push({ x,z,u:-a,v:-b,g,h,angle,run });
      }
      if (!turns.length) continue;
      for (const type of ['bus','truck']) {
        const spec = CONFIG.VEHICLES[type];
        const ratio = type === 'bus' ? BUS_WHEELBASE_RATIO : CONFIG.WHEELBASE_RATIO;
        const radius = spec.len*ratio/Math.tan(spec.steerMax);
        const clear = turns.some(turn => offsets.some(s => offsets.some(e =>
          [.1,2,4].some(r => fits(world,CAMPOS_TOP,spec,turn,s,e,radius+r)))));
        assert(clear, [type,node,incoming.road.name,outgoing.road.name].join(' '));
        checked++;
      }
    }
  }
  console.log('Neighborhood heavy vehicle sweeps', checked);
}

function checkLookout(world, { CONFIG, CAMPOS_TOP, BUS_WHEELBASE_RATIO }) {
  const pack = world.pack, normal = new Vector2(), pos = new Vector2();
  let node = 7979942241;
  let span = pack.connections.get(node).find(s => s.b === node);
  const path = [new Vector2(...point(span,node))];
  while (node !== 7981156357) {
    node = node === span.a ? span.b : span.a;
    path.push(new Vector2(...point(span,node)));
    const links = pack.connections.get(node);
    assert.equal(links.length,2);
    span = links.find(s => s !== span);
    assert(path.length < 100);
  }
  for (const side of [-1,1]) {
    let lane = path.map((p,i) => {
      const d = path[Math.min(i+1,path.length-1)].clone().sub(path[Math.max(i-1,0)]).normalize();
      return p.clone().addScaledVector(new Vector2(-d.y,d.x),side*span.laneWidth/2);
    });
    for (let k=0; k<2; k++) lane = lane.map((p,i) => !i || i===lane.length-1 ? p :
      p.clone().multiplyScalar(.5).addScaledVector(lane[i-1],.25).addScaledVector(lane[i+1],.25));
    if (side<0) lane.reverse();
    for (const type of ['truck','bus']) {
      const spec = CONFIG.VEHICLES[type];
      const ratio = type==='bus' ? BUS_WHEELBASE_RATIO : CONFIG.WHEELBASE_RATIO;
      const minimum = spec.len*ratio/Math.tan(spec.steerMax);
      let min = Infinity, hits = 0;
      for (let i=1;i<lane.length-1;i++) {
        const a = lane[i].clone().sub(lane[i-1]), b = lane[i+1].clone().sub(lane[i]);
        min = Math.min(min,(a.length()+b.length())/(2*a.angleTo(b)));
        const tangent = lane[i+1].clone().sub(lane[i-1]).normalize();
        for (let k=-8;k<=8;k++) for (const flank of [-1,1]) {
          const u = k*spec.len/16, v = flank*spec.wid/2;
          pos.set(CAMPOS_TOP.x+lane[i].x+u*tangent.x-v*tangent.y,CAMPOS_TOP.z+lane[i].y+u*tangent.y+v*tangent.x);
          if (!world.onRoad(pos.x,pos.y) || world.collide(pos,.15,normal)) hits++;
        }
      }
      assert(min >= minimum, type+' cannot steer through Monte Rosa');
      assert.equal(hits,0,type+' leaves Monte Rosa on side '+side);
    }
  }
}

module.exports = function checkHeavy(world, api) {
  const { CONFIG, BUS_WHEELBASE_RATIO, CAMPOS_TOP } = api;
  checkTranchesi(world,api);
  checkNeighborhoods(world,api);
  checkLookout(world,api);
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
