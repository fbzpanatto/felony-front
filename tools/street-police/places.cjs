// node tools/street-police/campos.cjs --release --world --places campos,serra,sp070,sao-paulo
//   [--facing] one cruiser at a time stands nose to nose with a stopped car; reports the time to get past it
//   [--seeds 1,2,3] [--seconds 90] [--heat 3] [--type ronin] [--traffic 0|1] [--trace [--fine]]
// A physically limited player drives random routes with live traffic. Seconds lost are the time a cruiser needs
// for a stretch minus the time the player needed for it, charged to the limit that held the cruiser.
module.exports = ({ api, graph, atlas, world, road, cityWorld }) => {
  const { CONFIG, Vehicle, CAMPOS_TOP, CAMPOS_LANE_KEY, SAO_PAULO_LANE_KEY } = api;
  const value = (name, fallback) => {
    const at = process.argv.indexOf('--' + name);
    return at < 0 ? fallback : process.argv[at + 1];
  };
  const places = value('places', 'campos,serra,sp070,sao-paulo').split(',');
  const seeds = value('seeds', '1,2,3').split(',').map(Number);
  const seconds = Number(value('seconds', 90)), heat = Number(value('heat', 3));
  const facing = process.argv.includes('--facing');
  const type = value('type', 'ronin'), withTraffic = !facing && value('traffic', '1') !== '0';
  const trace = process.argv.includes('--trace');
  const dt = 1 / 60, SAMPLE = 6;
  const TOP = { campos: 24, serra: 36, sp070: 48, 'sao-paulo': 27 };

  const { pack: ground, levels, origin } = cityWorld;
  const packs = [ground, ...levels], grades = new Map(levels.map(l => [l, new api.TownGrade(l)]));
  const mounted = new Set(), W = 480, D = 360;
  function mount(i, j) {
    const id = i + ',' + j, tile = ground.tile(i, j);
    if (!tile || mounted.has(id)) return;
    mounted.add(id);
    const floor = (x, z) => ground.height(ground.tile(Math.round(x / W), Math.round(z / D)) ?? tile, x, z);
    for (const pack of packs) {
      const own = pack.tile(i, j), others = packs.filter(p => p !== pack);
      if (pack.level && !pack.spans(own).size) continue;
      const rails = new api.SeamBarriers(pack, others), deck = new api.TownDeck();
      const built = api.openSeams(pack, own, api.drain(api.townRoad(pack, own, rails, undefined, pack.level ? grades.get(pack) : cityWorld.grade)), api.onOtherLanes(pack, others));
      api.carry(deck, built);
      api.drain(api.townPavementMeshes(built, deck));
      cityWorld.barriers.set(own, rails);
      cityWorld.decks.set(own, deck);
    }
    const site = api.tunnelSite(ground, levels, i, j, floor), edges = api.drain(api.tunnelEdges(site));
    for (const layer of levels) if (layer.level < 0 && layer.spans(layer.tile(i, j)).size) api.tunnelWalls(layer, site, edges, cityWorld.barriers.get(tile));
  }
  function mountAround(x, z) {
    if (!cityWorld.covers(x, z)) return;
    const i = Math.round((x - origin.x) / W), j = Math.round((z - origin.z) / D);
    for (let u = i - 1; u <= i + 1; u++) for (let v = j - 1; v <= j + 1; v++) mount(u, v);
  }

  const roadAt = (x, z) => world.covers(x, z) ? world : cityWorld.covers(x, z) ? cityWorld : road;
  api.setPlaceRoad({ roadAt });
  const city = {
    isOnRoad: (x, z) => roadAt(x, z).onRoad(x, z),
    collideBuildings: () => null, collideSignals: () => null, smashProps: () => 0,
    wheelSurface: (x, z, y) => {
      const at = roadAt(x, z);
      if (y !== undefined) at.atHeight?.(y);
      const paved = at.onRoad(x, z);
      return { y: at.groundY(x, z) ?? 0, absoluteY: true, grass: !paved, finish: paved ? 'asphalt' : 'grass' };
    },
  };

  const { paths } = graph;
  const inPlace = {
    campos: p => atlas.slabOf(p.id)?.key === CAMPOS_LANE_KEY && p.zs[0] < CAMPOS_TOP.z - 100,
    serra: p => atlas.slabOf(p.id)?.key !== SAO_PAULO_LANE_KEY && world.covers(p.xs[0], p.zs[0]) && p.zs[0] > CAMPOS_TOP.z + 300,
    sp070: p => /^sp070\|[ew]\|r/.test(p.edgeId) && !(atlas.flags[p.id] & api.GHOST) && !world.covers(p.xs[0], p.zs[0]),
    'sao-paulo': p => atlas.slabOf(p.id)?.key === SAO_PAULO_LANE_KEY && !p.edgeId.startsWith('sp/'),
  };

  /** Lane sequence of one random drive, with a speed the player's own tyres, engine and brakes can hold. */
  function plan(place, spec) {
    const starts = paths.filter(p => p.kind === 'lane' && p.length > 60 && !p.terminal && p.succ.length && inPlace[place](p));
    for (let attempt = 0; attempt < 400; attempt++) {
      let path = starts[Math.floor(Math.random() * starts.length)], length = 0;
      const seq = [], used = new Set(), need = TOP[place] * seconds + 200;
      while (path && length < need) {
        seq.push(path);
        used.add(path.id);
        length += path.length;
        const fx = path.fx.at(-1), fz = path.fz.at(-1);
        const open = [...path.succ].map(id => paths[id]).filter(p => p.succ.length && p.kind !== 'uturn' && !used.has(p.id) &&
          (p.kind !== 'lane' || inPlace[place](p)) && p.fx.at(-1) * fx + p.fz.at(-1) * fz > (p.kind === 'lane' ? -2 : -.8) && p.fx[0] * fx + p.fz[0] * fz > -.5);
        path = open[Math.floor(Math.random() * open.length)];
      }
      if (length >= need) return profile(seq, place, spec);
    }
    throw new Error('No long route in ' + place);
  }

  function profile(seq, place, spec) {
    const points = [];
    let base = 0;
    for (const p of seq) {
      for (let k = 0; k < p.xs.length - (p === seq.at(-1) ? 0 : 1); k++) points.push({ x: p.xs[k], z: p.zs[k], y: p.ys[k], s: base + p.cum[k], path: p });
      base += p.length;
    }
    const n = Math.floor(base), at = [];
    for (let s = 0, k = 0; s < n; s++) {
      while (k < points.length - 2 && points[k + 1].s < s) k++;
      const a = points[k], b = points[k + 1], u = Math.min(1, (s - a.s) / Math.max(1e-6, b.s - a.s));
      at.push({ x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u, y: a.y + (b.y - a.y) * u, path: a.path });
    }
    // The driver rounds the polyline corners over about six metres.
    const smooth = at.map((p, i) => {
      let x = 0, z = 0, c = 0;
      for (let k = Math.max(0, i - 4); k <= Math.min(n - 1, i + 4); k++) { x += at[k].x; z += at[k].z; c++; }
      return { ...p, x: x / c, z: z / c };
    });
    const v = smooth.map((p, i) => {
      const a = smooth[Math.max(0, i - 5)], b = smooth[Math.min(n - 1, i + 5)];
      const t0 = Math.atan2(p.x - a.x, p.z - a.z), t1 = Math.atan2(b.x - p.x, b.z - p.z);
      const bend = Math.abs(Math.atan2(Math.sin(t1 - t0), Math.cos(t1 - t0))) / 5;
      return Math.min(TOP[place], Math.sqrt(spec.maxLateralG * 9.81 * 0.8 / Math.max(bend, 1e-4)));
    });
    v[0] = Math.min(v[0], 12);
    for (let i = 1; i < n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * Math.min(spec.accel * .85, 170 / Math.max(5, v[i - 1]))));
    for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * spec.brake * .7));
    for (let i = 0; i < n; i++) {
      const a = smooth[Math.max(0, i - 1)], b = smooth[Math.min(n - 1, i + 1)], d = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      Object.assign(smooth[i], { v: v[i], fx: (b.x - a.x) / d, fz: (b.z - a.z) / d });
    }
    return smooth;
  }

  function run(place, seed) {
    Math.random = api.mulberry32(0x5eed + seed * 7919);
    const player = new Vehicle('player', type, 0);
    const route = plan(place, player.spec);
    const cops = [], cars = [], scene = new api.Scene();
    const near = (v, x, z, r) => (v.pos.x - x) ** 2 + (v.pos.y - z) ** 2 <= r * r;
    const seen = (x, z) => near(player, x, z, 88);
    const graphics = { spawnCamera: true, fxY: 0, inView: (x, z, r) => near(player, x, z, 88 + (r ?? 0)), sparks() {}, explosion() {}, engineSmoke() {}, impact() {}, debris() {}, addShake() {} };
    const audio = { explosion() {}, horn() {} };
    const MIX = ['sedan', 'sedan', 'sedan', 'hatch', 'muscle', 'pickup', 'van', 'taxi', 'bus', 'truck', 'semi'];
    const factory = { randomTrafficType: () => MIX[Math.floor(Math.random() * MIX.length)], colorFor: () => 0x888888, variantFor: () => 0,
      createMesh(c) { c.mesh = new api.Group(); }, createTrailerMesh(c) { c.mesh = new api.Group(); }, lampMatTail: null, lampMatBrake: null, bavarianPrewarm: { approach() {} } };
    const pool = new api.VehiclePool(), spawner = new api.TrafficSpawner(factory, pool, cars);
    spawner.setScene(scene);
    const traffic = new api.StreetTraffic({ seed: api.DEFAULT_STREET_SEED, graph: atlas, spawner, pool, cars, sensors: new api.TrafficSensors(city),
      graphics, vehicleFactory: factory, city, audio, scene, inView: (x, z) => graphics.inView(x, z, 12) });
    const each = (x, z, visit, r = 24) => {
      for (const list of [cars, cops]) for (const v of list) if (near(v, x, z, r)) visit(v);
      if (near(player, x, z, r)) visit(player);
    };
    const ctx = { player, heat, time: 0, hour: 12, playerBaseTop: player.spec.maxSpeed, patrol: true, onFoot: false, hidden: false, policeCount: 0,
      isActiveVehicle: v => v === player || cars.includes(v) || cops.includes(v), forEachVehicle: each,
      forEachVehicleInto: (x, z, out, r) => each(x, z, v => out.push(v), r),
      traffic: { enabled: withTraffic, list: () => cars, forecast: (car, time) => traffic.forecast(car, time) } };
    const police = new api.StreetPolice({ graph: atlas, cops, pool: [], scene, city, graphics, audio,
      vehicleFactory: factory, hidden: (x, z) => !seen(x, z), esc: () => api.escalationFor(1), pit: new api.StreetPit(graphics, () => 0.5) });
    const recorder = new api.PoliceRecorder(false);
    police.setRecorder(recorder);
    const collisions = new api.VehicleCollisions({ player }, {}, ctx, {}, graphics, { crash() {} },
      { list: () => cops }, { list: () => cars, panicNear() {} }, {}, () => ({}));

    let s = 60, offset = 0, speed = route[60].v;
    const passed = new Float64Array(route.length).fill(NaN);
    function pose() {
      const k = Math.min(route.length - 2, Math.floor(s)), p = route[k], u = s - k;
      player.pos.set(p.x + p.fx * u - p.fz * offset, p.z + p.fz * u + p.fx * offset);
      player.angle = Math.atan2(p.fx, p.fz);
      player.speed = speed;
      player.vel.set(p.fx * speed, p.fz * speed);
      if (!Number.isFinite(player.roadY) || Math.abs(player.roadY - p.y) > 2.5) player.roadY = p.y;
      api.updateVehicleSupport(player);
    }
    mountAround(route[60].x, route[60].z);
    pose();
    police.useGraph(graph, true);
    police.report(player.pos.x, player.pos.y);
    if (withTraffic) traffic.initialSpawn(player, (x, z) => graphics.inView(x, z, 12));
    for (const back of [22, 44]) {
      const p = route[60 - back], hit = {};
      if (!api.nearestOnPaths(graph, p.x, p.z, false, 12, p.fx, p.fz, hit, p.y)) continue;
      police.makeCop(p.x, p.z, paths[hit.path], hit.s, hit.seg, heat);
      Object.assign(police.list.at(-1).car, { speed });
      police.list.at(-1).car.vel.set(p.fx * speed, p.fz * speed);
      police.list.at(-1).car.roadY = p.y;
    }

    const row = { place, seed, time: 0, near: 0, pair: 0, far: 0, sight: 0, metres: 0, playerHeld: 0, lost: {}, gained: {}, cops: 0, hits: 0, headOn: 0, copHits: 0, stalled: 0, faceOff: 0, faceOffs: 0, cars: 0 };
    const touched = new Map(), closings = new Map(), faced = new Map();
    const cursor = new Map(), blockers = [];
    const hit = police.driver.hitWorld, resolve = hit.resolve.bind(hit);
    hit.resolve = (...args) => {
      const v = args[0].speed, impact = resolve(...args);
      if (impact <= 2) return impact;
      row.hits++;
      const sc = police.list.find(one => one.car === args[0]);
      if (trace) console.log('HIT', place, seed, ctx.time.toFixed(1), args[0].type, 'impact', impact.toFixed(1), 'v', v.toFixed(1), sc?.mode, sc?.onRail ? 'rail' : sc?.direct ? 'direct' : 'off', sc?.passing ? 'passing' : '',
        'gap', args[0].pos.distanceTo(player.pos).toFixed(0), sc?.trace?.limits.map(l => l.cause + '=' + l.mps.toFixed(1)).join(' '), 'pos', args[0].pos.x.toFixed(0), args[0].pos.y.toFixed(0));
      return impact;
    };

    function dodge() {
      // A decent human: hold the pace through a free gap, or lift behind the car when there is none.
      const p = route[Math.floor(s)], reach = 12 + speed * 1.3;
      blockers.length = 0;
      each(player.pos.x, player.pos.y, v => { if (v !== player && v.role === 'traffic') blockers.push(v); }, reach + 8);
      const lanes = [0, 2.4, -2.4, 4.4, -4.4, 6.2, -6.2];
      let best = offset, cost = Infinity, lead = Infinity;
      for (const lane of lanes) {
        const px = p.x - p.fz * lane, pz = p.z + p.fx * lane;
        const q = route[Math.min(route.length - 1, Math.floor(s + reach * .5))];
        roadAt(px, pz).atHeight?.(player.roadY);
        if (lane && (!city.isOnRoad(px, pz) || !city.isOnRoad(q.x - q.fz * lane, q.z + q.fx * lane))) continue;
        let slow = Infinity;
        for (const v of blockers) {
          if (Math.abs(v.roadY - player.roadY) > 3) continue;
          const ahead = nearestStation(v, s, reach);
          if (!ahead || Math.abs(ahead.side - lane) > v.spec.wid / 2 + player.spec.wid / 2 + .25) continue;
          const gap = ahead.s - s - v.halfLen - player.halfLen;
          if (gap < -v.halfLen * 2 - 2) continue;
          const along = v.vel.x * p.fx + v.vel.y * p.fz;
          slow = Math.min(slow, Math.sqrt(Math.max(0, along * Math.abs(along) + 2 * player.spec.brake * .6 * Math.max(0, gap - 1.5))));
        }
        const c = Math.max(0, p.v - slow) * 3 + Math.abs(lane - offset) * .4 + Math.abs(lane) * .15;
        if (c < cost) { cost = c; best = lane; lead = slow; }
      }
      return { best, lead };
    }
    function nearestStation(v, from, reach) {
      let best = Infinity, at = -1;
      for (let k = Math.max(0, Math.floor(from) - 8); k < Math.min(route.length, from + reach + 8); k += 2) {
        const d = (route[k].x - v.pos.x) ** 2 + (route[k].z - v.pos.y) ** 2;
        if (d < best) { best = d; at = k; }
      }
      if (at < 0) return undefined;
      const p = route[at], dx = v.pos.x - p.x, dz = v.pos.y - p.z;
      return { s: at + dx * p.fx + dz * p.fz, side: -dx * p.fz + dz * p.fx };
    }
    function stationOf(sc) {
      const c = sc.car, known = cursor.get(sc);
      const head = Math.floor(s) + 60, from = known === undefined ? Math.max(0, head - 700) : Math.max(0, known - 40), to = known === undefined ? head : Math.min(head, known + 60);
      let best = Infinity, at = -1;
      for (let k = from; k < Math.min(route.length, to); k++) {
        const d = (route[k].x - c.pos.x) ** 2 + (route[k].z - c.pos.y) ** 2 + (Math.abs(route[k].y - c.roadY) > 4 ? 1e4 : 0);
        if (d < best) { best = d; at = k; }
      }
      if (best > 12 ** 2) { cursor.delete(sc); return undefined; }
      cursor.set(sc, at);
      const p = route[at];
      return at + (c.pos.x - p.x) * p.fx + (c.pos.y - p.z) * p.fz;
    }

    const last = new Map(), held = new Map(), mine = new Set(route.map(p => p.path.id)), why = new Map(), strayed = new Map();
    const nav = police.navigation, select = nav.selectExit.bind(nav);
    nav.selectExit = sc => {
      select(sc);
      if (sc.next < 0) return;
      const path = paths[sc.path];
      const reason = path.succ.length < 2 ? 'única saída' : nav.flank.unit === sc ? 'flanco' : sc.coverExit >= 0 ? 'cobertura' :
        nav.trailExit(sc, path) === sc.next ? 'rastro' : sc.path === nav.field.target ? 'previsão' : nav.field.next(path.id) === sc.next ? 'campo de rota' : sc.fieldSeq < 0 ? 'sorteio' : 'alternativa';
      why.set(sc.car.id + '/' + sc.next, reason + (sc.cls.followTrail ? '' : ' (swat)'));
    };
    // Side of the road the car stands on, turn of the cruiser, and a car right behind it or not.
    const STAGES = [0, 1, -1].flatMap(side => [0, .5, -.5].flatMap(turn => [false, true].map(boxed => ({ side, turn, boxed }))));
    const FACING_MAX = 15, stage = { at: -1, since: 0, unit: undefined, count: 0 };
    row.past = [];
    function stageFacing() {
      // Nobody drives these cars, so their brakes are applied here.
      for (const v of cars) { v.vel.set(0, 0); v.speed = 0; }
      const unit = stage.unit, one = STAGES[(stage.count - 1) % STAGES.length];
      if (unit) {
        const took = ctx.time - stage.since, free = unit.car.speed > 3 && !near(unit.car, route[stage.at].x, route[stage.at].z, 14);
        if (!free && took < FACING_MAX) {
          for (const sc of [...police.list]) if (sc !== unit) police.unlist(sc);
          return;
        }
        row.past.push(took);
        console.log('PAST', place, seed, stage.count, took.toFixed(1), JSON.stringify(one), 'pos', cars[0].pos.x.toFixed(0), cars[0].pos.y.toFixed(0));
        stage.unit = undefined;
      }
      if (s < 130) return;
      const next = STAGES[stage.count % STAGES.length], k = Math.floor(s) - 50, p = route[k], hit = {};
      if (p.path.kind !== 'lane' || Math.abs(route[k - 12].fx * p.fz - route[k - 12].fz * p.fx) > .1 ||
          !api.nearestOnPaths(graph, p.x, p.z, false, 6, p.fx, p.fz, hit, p.y)) return;
      for (const sc of [...police.list]) police.unlist(sc);
      police.makeCop(p.x, p.z, paths[hit.path], hit.s, hit.seg, heat);
      const sc = police.list.at(-1), c = sc.car, heading = Math.atan2(p.fx, p.fz) + next.turn;
      c.pos.set(p.x, p.z);
      c.angle = heading;
      c.roadY = p.y;
      c.speed = 0;
      c.vel.set(0, 0);
      cars.length = 0;
      const put = (ahead, side, angle) => {
        const v = new Vehicle('traffic', 'sedan', 0);
        v.mesh = new api.Group();
        v.pos.set(p.x + p.fx * ahead - p.fz * side, p.z + p.fz * ahead + p.fx * side);
        v.angle = angle;
        v.roadY = p.y;
        cars.push(v);
      };
      put(c.halfLen * 2 + .8, next.side, Math.atan2(-p.fx, -p.fz));
      if (next.boxed) put(-c.halfLen * 2 - 1.5, 0, Math.atan2(p.fx, p.fz));
      cursor.delete(sc);
      Object.assign(stage, { at: k, since: ctx.time, unit: sc });
      stage.count++;
    }
    let steer = { best: 0, lead: Infinity };
    for (let tick = 0; tick * dt < seconds && s < route.length - 60; tick++) {
      ctx.time = tick * dt;
      if (withTraffic && tick % 3 === 0) steer = dodge();
      const p = route[Math.floor(s)], want = Math.min(p.v, steer.lead);
      if (steer.lead < p.v - 1) row.playerHeld += dt;
      speed += Math.max(-player.spec.brake * .8 * dt, Math.min(Math.min(player.spec.accel * .85, 170 / Math.max(5, speed)) * dt, want - speed));
      speed = Math.max(0, facing ? Math.min(speed, 8) : speed);
      const before = Math.floor(s);
      s += speed * dt;
      for (let k = before; k <= Math.floor(s); k++) if (Number.isNaN(passed[k])) passed[k] = ctx.time;
      offset += Math.max(-5 * dt, Math.min(5 * dt, steer.best - offset));
      if (tick % (process.argv.includes('--fine') ? 6 : 30) === 0) mountAround(player.pos.x, player.pos.y);
      pose();
      ctx.policeCount = cops.length;
      if (facing) stageFacing();
      if (withTraffic) traffic.update(dt, ctx, 36, CONFIG.TRAFFIC_SPAWN_RATE);
      police.update(dt, ctx);
      police.navigation.field.pump(Infinity);
      collisions.buildAllVehicles();
      collisions.grid.clear();
      collisions._allVehicles.shift();
      for (const car of collisions._allVehicles) collisions.grid.insert(car, car.pos.x, car.pos.y);
      collisions.collideVehicles(dt);
      collisions.separateVehicles();

      const gaps = police.list.map(sc => sc.car.pos.distanceTo(player.pos)).sort((a, b) => a - b);
      row.time += dt;
      row.cops += gaps.length * dt;
      for (const c of cars) if (near(c, player.pos.x, player.pos.y, 60)) row.cars += dt;
      if (gaps[0] < 50) row.near += dt;
      if (gaps[1] < 50) row.pair += dt;
      if (!(gaps[0] <= 150)) row.far += dt;
      if (police.seesPlayer()) row.sight += dt;
      for (const { car: c } of police.list) for (const o of cars) {
        if (!o.alive || Math.abs(o.roadY - c.roadY) > 3 || c.pos.distanceToSquared(o.pos) > 150) continue;
        if (!api.checkOBBCollision(c.pos, c.halfLen, c.spec.wid / 2, c.angle, o.pos, o.halfLen, o.spec.wid / 2, o.angle).collide) continue;
        const key = c.id + o.id, fresh = !(ctx.time - touched.get(key) < 1);
        touched.set(key, ctx.time);
        if (fresh && Math.cos(o.angle - c.angle) < -0.5 && c.vel.distanceTo(o.vel) > 3) row.headOn++;
      }
      for (let i = 0; i < police.list.length; i++) for (let j = i + 1; j < police.list.length; j++) {
        const a = police.list[i], b = police.list[j], p = a.car, q = b.car;
        if (Math.abs(p.roadY - q.roadY) > 3 || p.pos.distanceToSquared(q.pos) > 150) continue;
        if (!api.checkOBBCollision(p.pos, p.halfLen, p.spec.wid / 2, p.angle, q.pos, q.halfLen, q.spec.wid / 2, q.angle).collide) continue;
        const key = 'cop' + p.id + '/' + q.id, fresh = !(ctx.time - touched.get(key) < 1), closing = closings.get(key) ?? p.vel.distanceTo(q.vel);
        touched.set(key, ctx.time);
        if (!fresh || closing < 2) continue;
        row.copHits++;
        if (trace) console.log('COPS', place, seed, ctx.time.toFixed(1), 'closing', closing.toFixed(1), 'gap', gaps[0].toFixed(0), ...[a, b].flatMap(sc => ['|', sc.car.type, 'v', sc.car.speed.toFixed(1), sc.wakeS >= 0 ? sc.wakeClear ? 'wake' : 'wake-blocked' : sc.turnSide ? 'turn' : sc.onRail ? 'rail' : sc.direct ? 'direct' : 'off', sc.mode,
          sc.passing ? 'passing' : '', 'line', (sc.wakeLine ?? 0).toFixed(1), 'dist', sc.car.pos.distanceTo(player.pos).toFixed(0), 'want', sc.want.toFixed(1)]),
          'heading', Math.cos(p.angle - q.angle).toFixed(2), 'along', ((q.pos.x - p.pos.x) * Math.sin(p.angle) + (q.pos.y - p.pos.y) * Math.cos(p.angle)).toFixed(1), 'pos', p.pos.x.toFixed(0), p.pos.y.toFixed(0));
      }
      closings.clear();
      for (let i = 0; i < police.list.length; i++) for (let j = i + 1; j < police.list.length; j++) {
        const p = police.list[i].car, q = police.list[j].car;
        closings.set('cop' + p.id + '/' + q.id, p.vel.distanceTo(q.vel));
      }
      for (const sc of police.list) {
        const c = sc.car, fx = Math.sin(c.angle), fz = Math.cos(c.angle);
        if (stage.unit === sc) faced.set(sc, stage.since);
        else if (c.speed > 3 || sc.mode === 'patrol' || c.pos.distanceTo(player.pos) < 15) { faced.delete(sc); continue; }
        const o = cars.find(v => {
          const dx = v.pos.x - c.pos.x, dz = v.pos.y - c.pos.y, along = dx * fx + dz * fz;
          return v.speed < 2 && Math.abs(v.roadY - c.roadY) < 3 && Math.cos(v.angle - c.angle) < -.3 && along > 0 && along < c.halfLen + v.halfLen + 5 && Math.abs(dx * fz - dz * fx) < (c.spec.wid + v.spec.wid) / 2 + .3;
        });
        // Backing off does not end it; only driving on does.
        if (!o && !faced.has(sc)) continue;
        row.faceOff += dt;
        const since = faced.get(sc) ?? ctx.time;
        if (!faced.has(sc)) { faced.set(sc, since); row.faceOffs++; }
        if (trace && tick % 12 === 0) console.log('FACE', place, seed, c.id, ctx.time.toFixed(1), 'for', (ctx.time - since).toFixed(1), c.type, sc.mode, sc.wakeS >= 0 ? sc.wakeClear ? 'wake' : 'wake-blocked' : sc.turnSide ? 'turn' : sc.onRail ? 'rail' : sc.direct ? 'direct' : 'off', sc.queueRecovery ? 'queue' : '',
          'v', c.speed.toFixed(1), 'want', sc.want.toFixed(1), sc.trace?.limits.map(l => l.cause + '=' + l.mps.toFixed(1)).join(' '), 'stuck', sc.stuckT.toFixed(1), 'rev', sc.reverseT.toFixed(1), 'line', sc.wakeLine.toFixed(1), 'offset', sc.offset.toFixed(1), sc.passing ? 'passing' : '', 'rear', police.driver.passing.scan.rearGap.toFixed(1),
          'pos', c.pos.x.toFixed(1), c.pos.y.toFixed(1), 'ang', c.angle.toFixed(2), 'aim', ((sc.aimX - c.pos.x) * fx + (sc.aimZ - c.pos.y) * fz).toFixed(0) + ',' + ((sc.aimZ - c.pos.y) * fx - (sc.aimX - c.pos.x) * fz).toFixed(1),
          'around', [...cars, ...cops].filter(v => v !== c && near(v, c.pos.x, c.pos.y, 13)).map(v => { const dx = v.pos.x - c.pos.x, dz = v.pos.y - c.pos.y; return (v === o ? '*' : '') + v.role[0] + v.id.slice(0, 3) + '(' + (dx * fx + dz * fz).toFixed(1) + ',' + (dz * fx - dx * fz).toFixed(1) + ' v' + v.speed.toFixed(0) + ' h' + Math.cos(v.angle - c.angle).toFixed(1) + ')'; }).join(' '));
      }
      for (const sc of police.list) {
        const c = sc.car;
        if (Math.abs(c.speed) >= 3 || speed <= 8 || c.pos.distanceTo(player.pos) <= 25) continue;
        row.stalled += dt;
        if (trace && tick % 60 === 0) console.log('STALL', place, seed, ctx.time.toFixed(0), c.id, c.type, sc.mode, sc.wakeS >= 0 ? sc.wakeClear ? 'wake' : 'wake-blocked' : sc.turnSide ? 'turn' : sc.onRail ? 'rail' : sc.direct ? 'direct' : 'off',
          'want', sc.want.toFixed(1), sc.trace?.limits.map(l => l.cause + '=' + l.mps.toFixed(1)).join(' '), 'line', sc.wakeLine.toFixed(1), 'stuck', sc.stuckT.toFixed(1), sc.queueRecovery ? 'queue' : '', 'gap', c.pos.distanceTo(player.pos).toFixed(0), 'pos', c.pos.x.toFixed(0), c.pos.y.toFixed(0),
          'around', [...cars, ...cops].filter(o => o !== c && near(o, c.pos.x, c.pos.y, 9)).map(o => { const dx = o.pos.x - c.pos.x, dz = o.pos.y - c.pos.y, fx = Math.sin(c.angle), fz = Math.cos(c.angle); return o.role[0] + o.id + '(' + (dx * fx + dz * fz).toFixed(1) + ',' + (dz * fx - dx * fz).toFixed(1) + ' v' + o.speed.toFixed(0) + ' h' + Math.cos(o.angle - c.angle).toFixed(1) + ')'; }).join(' '));
      }
      if (tick % SAMPLE) continue;
      for (const sc of police.list) {
        if (sc.mode !== 'chase' && sc.mode !== 'reverse') { last.delete(sc); continue; }
        const at = stationOf(sc), prev = last.get(sc), span = SAMPLE * dt;
        last.set(sc, at);
        const limit = sc.trace?.limits.at(-1), c = sc.car;
        let cause = sc.mode === 'reverse' ? 'ré' : limit ? limit.cause : '?';
        if (cause === 'veículo à frente') cause += ' · ' + (sc.trace.leader?.role ?? '?');
        if (cause === 'terreno') cause = sc.trace.limits.at(-2)?.cause ?? cause;
        if (limit && sc.mode !== 'reverse' && c.speed < limit.mps - 1.5) cause = 'retomada após ' + (held.get(sc) ?? 'surgir');
        else held.set(sc, cause);
        const tag = c.type + ' · ' + cause;
        if (at === undefined || prev === undefined) {
          if (at !== undefined) { strayed.delete(sc); continue; }
          if (!strayed.has(sc)) {
            const reason = !sc.onRail ? (sc.turnSide ? 'retorno' : sc.direct ? 'direto' : 'sem faixa') : mine.has(sc.path) ? 'faixa vizinha' : why.get(c.id + '/' + sc.path) ?? 'faixa trocada';
            strayed.set(sc, reason);
            if (trace) console.log(place, seed, ctx.time.toFixed(1), c.type, 'strays', reason, 'gap', c.pos.distanceTo(player.pos).toFixed(0), 'path', sc.path, 'target', nav.field.target, 'player path', route[Math.floor(s)].path.id, 'pos', c.pos.x.toFixed(0), c.pos.y.toFixed(0));
          }
          if (c.pos.distanceTo(player.pos) > 40) charge(c.type + ' · outra rua · ' + strayed.get(sc), span);
          continue;
        }
        if (at > s - 25 || at < 0) continue;
        const from = passed[Math.max(60, Math.floor(prev))], to = passed[Math.max(60, Math.floor(at))];
        if (Number.isNaN(from) || Number.isNaN(to)) continue;
        charge(tag, span - (to - from));
        if (trace && span - (to - from) > .05 && (tick % (process.argv.includes('--fine') ? 6 : 30) === 0)) console.log(place, seed, ctx.time.toFixed(1), tag, 'gap', (s - at).toFixed(0), 'v', c.speed.toFixed(1), 'player there', route[Math.floor(at)].v.toFixed(1),
          'path', sc.path, sc.onRail ? 'rail' : sc.direct ? 'direct' : 'off', 'limits', sc.trace.limits.map(l => l.cause + '=' + l.mps.toFixed(1)).join(' '), 'pos', c.pos.x.toFixed(0), c.pos.y.toFixed(0), c.roadY.toFixed(1), leaderOf(sc));
      }
    }
    function leaderOf(sc) {
      const id = sc.trace?.leader?.id, c = sc.car, v = [...cars, ...cops].find(o => o.id === id);
      if (!v) return '';
      const dx = v.pos.x - c.pos.x, dz = v.pos.y - c.pos.y, fx = Math.sin(c.angle), fz = Math.cos(c.angle);
      return ['leader', v.type, 'heading', Math.cos(v.angle - c.angle).toFixed(2), 'v', v.speed.toFixed(1), 'gap', sc.trace.leader.gap.toFixed(1), 'side', (dx * fz - dz * fx).toFixed(1),
        'offset', sc.offset.toFixed(1), sc.passing ? 'passing' : '', sc.queueRecovery ? 'queue' : ''].join(' ');
    }
    function charge(tag, amount) {
      const side = amount > 0 ? row.lost : row.gained;
      side[tag] = (side[tag] ?? 0) + Math.abs(amount);
    }
    row.metres = s - 60;
    return row;
  }

  for (const place of places) {
    const rows = seeds.map(seed => {
      const row = run(place, seed);
      if (facing) console.log(place, seed, 'past', row.past.length, 'mean', (row.past.reduce((a, b) => a + b, 0) / row.past.length).toFixed(2), 'over 6 s', row.past.filter(t => t > 6).length, 'never', row.past.filter(t => t >= 14.9).length);
      console.log(JSON.stringify({ place, seed, type, traffic: withTraffic, time: +row.time.toFixed(0), kmh: +(row.metres / row.time * 3.6).toFixed(0), near: +row.near.toFixed(1), pair: +row.pair.toFixed(1),
        far: +row.far.toFixed(1), sight: +row.sight.toFixed(1), cops: +(row.cops / row.time).toFixed(1), cars60: +(row.cars / row.time).toFixed(1), held: +row.playerHeld.toFixed(1), hits: row.hits, headOn: row.headOn, copHits: row.copHits, stalled: +row.stalled.toFixed(1), faceOff: +row.faceOff.toFixed(1), faceOffs: row.faceOffs }));
      return row;
    });
    const total = {};
    for (const row of rows) for (const [side, sign] of [['lost', 1], ['gained', -1]]) for (const [tag, amount] of Object.entries(row[side])) {
      const e = total[tag] ??= { lost: 0, gained: 0 };
      e[sign > 0 ? 'lost' : 'gained'] += amount;
    }
    for (const [tag, e] of Object.entries(total).sort((a, b) => b[1].lost - b[1].gained - a[1].lost + a[1].gained).slice(0, 14))
      console.log('  ' + tag.padEnd(48), 'lost', e.lost.toFixed(1), 'gained', e.gained.toFixed(1));
  }
};
