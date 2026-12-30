// node tools/street-police/campos.cjs --world --view-fill [--cams 1,2,3,4] [--zooms 1] [--kmh 40,120,200] [--roads sp070,sp123]
//   [--seconds 40] [--hour 14] [--police 0] [--turn] [--brake] [--switch [--to 3]] [--pitch -0.5] [--trace]
// Roads: sp070, sp123, sp070-back, sp123-down, campos, sao-paulo.
// Drives the real SP-070 and SP-123 with the game's own cameras and counts the civil cars on screen against the
// cars the road should carry there. --turn swings the camera without a pause, --brake slows down after 30 s, --switch goes from
// view 1 to view 3 at 20 s.
module.exports = ({ api, graph, atlas, world, road, cityWorld }) => {
  const { CONFIG, Vehicle } = api;
  globalThis.window ??= { innerWidth: 1920, innerHeight: 1080, matchMedia: () => ({ matches: false }), addEventListener() {} };
  globalThis.matchMedia ??= window.matchMedia;
  const value = (name, fallback) => {
    const at = process.argv.indexOf('--' + name);
    return at < 0 ? fallback : process.argv[at + 1];
  };
  const list = (name, fallback) => value(name, fallback).split(',');
  const flag = name => process.argv.includes('--' + name);
  const seconds = Number(value('seconds', 40)), hour = Number(value('hour', 14)), WARM = 8;
  const dt = CONFIG.FIXED_DT, NEAR = 100, FAR = 200, HALF = 40;
  const { paths } = graph;

  const roadAt = (x, z) => world.covers(x, z) ? world : cityWorld.covers(x, z) ? cityWorld : road;
  api.setPlaceRoad({ roadAt });
  const city = {
    isOnRoad: (x, z) => roadAt(x, z).onRoad(x, z), collideBuildings: () => null, collideSignals: () => null, smashProps: () => 0,
    wheelSurface: (x, z, y) => {
      const at = roadAt(x, z);
      if (y !== undefined) at.atHeight?.(y);
      return { y: at.groundY(x, z) ?? 0, absoluteY: true, grass: false, finish: 'asphalt' };
    },
  };

  const end = dir => paths.find(p => p.edgeId.startsWith('sp070|' + dir + '|r') && p.zs[0] < -15000 && p.zs[0] > -15600 && p.length > 100 && p.laneSlot?.fromLeft === 0);
  const hit = {}, home = api.CAMPOS_HOME;
  api.nearestOnPaths(graph, home.x, home.z, true, 18, Math.sin(home.yaw), Math.cos(home.yaw), hit, home.y);
  function trip(from, to) {
    const field = new api.StreetRouteField(graph), seq = [from];
    field.build(to.id, 0, Infinity);
    while (seq.at(-1) !== to) seq.push(paths[field.next(seq.at(-1).id)]);
    return seq;
  }
  const isClimb = p => p.edgeId.endsWith('sp123') || p.edgeId.startsWith('campos|');
  /** Goes straight on through a town for as long as it can. */
  function wander(inside) {
    let best = [], length = 0;
    for (const from of paths.filter(p => p.kind === 'lane' && p.length > 60 && inside(p)).filter((_, i) => i % 9 === 0)) {
      const seq = [], used = new Set();
      let path = from, total = 0;
      while (path && total < 6000) {
        seq.push(path);
        used.add(path.id);
        total += path.length;
        const fx = path.fx.at(-1), fz = path.fz.at(-1), along = p => p.fx.at(-1) * fx + p.fz.at(-1) * fz;
        path = [...path.succ].map(id => paths[id]).filter(p => p.succ.length && p.kind !== 'uturn' && !used.has(p.id) && (p.kind !== 'lane' || inside(p))).sort((a, b) => along(b) - along(a))[0];
      }
      if (total > length) { best = seq; length = total; }
      if (length >= 6000) break;
    }
    return best;
  }
  const up = trip(end('e'), paths[hit.path]), down = trip(paths[hit.path], end('w'));
  const top = up.findIndex(isClimb), foot = down.findLastIndex(isClimb) + 1;
  const slabOf = p => atlas.slabOf(p.id)?.key;
  const routes = {
    sp070: () => line(up.slice(0, top)), sp123: () => line(up.slice(top)), 'sp070-back': () => line(down.slice(foot)), 'sp123-down': () => line(down.slice(0, foot)),
    campos: () => line(wander(p => slabOf(p) === api.CAMPOS_LANE_KEY && p.zs[0] < api.CAMPOS_TOP.z - 100)),
    'sao-paulo': () => line(wander(p => slabOf(p) === api.SAO_PAULO_LANE_KEY && !p.edgeId.startsWith('sp/'))),
  };

  function line(lanes) {
    const at = [];
    let base = 0;
    for (const p of lanes) {
      for (let k = 0; k < p.xs.length - 1; k++) at.push({ x: p.xs[k], z: p.zs[k], y: p.ys[k], fx: p.fx[k], fz: p.fz[k], s: base + p.cum[k] });
      base += p.length;
    }
    return { at, length: base };
  }

  const slots = [];
  for (const p of paths) {
    if (p.kind !== 'lane' || p.terminal) continue;
    const slab = atlas.slabOf(p.id), key = slab?.lanes.keys[p.id - slab.base];
    if (!key || slab.lanes.flags[p.id - slab.base] & api.GHOST) continue;
    const spacing = api.populationSpacing(p.rank), first = api.firstTrafficStation(api.DEFAULT_STREET_SEED, key, p.rank);
    for (let bin = 0, k = 0; first + bin * spacing < p.length; bin++) {
      const s = first + bin * spacing, look = api.trafficAppearance(api.DEFAULT_STREET_SEED, key + ':' + bin);
      if (!api.trafficAvailable(look.type, look.availabilityRoll, hour)) continue;
      while (k < p.xs.length - 2 && p.cum[k + 1] < s) k++;
      slots.push({ x: p.xs[k] + (s - p.cum[k]) * p.fx[k], z: p.zs[k] + (s - p.cum[k]) * p.fz[k] });
    }
  }

  const quiet = new Proxy(() => undefined, { get: () => () => undefined });
  function rigFor(camera, zoom) {
    class Rig extends api.CameraRig {
      post = { setCamera() {} }; batchCull = new api.BatchCuller(); gameState = { speedBlur: () => 0 };
      fxY = 0; pixelRatio() { return 1; }
      sparks() {} explosion() {} engineSmoke() {} impact() {} debris() {} addShake() {}
      inView(x, z, m, y = this.camFocus.y, beforeCut = false) { return this.batchCull.inView(x, y, z, m, beforeCut); }
      draw(car) {
        this.followPlayer(dt, car.pos.x, car.pos.y, car.vel.x, car.vel.y, false, car.angle, car.roadY, 0, false, car);
        this.activeCamera.updateMatrixWorld();
        this.batchCull.tick({ shadowMap: { enabled: false } }, this.activeCamera, this.activeCamera, { x: 0, z: 0 });
        this.spawnViewReady = true;
      }
    }
    const rig = new Rig();
    rig.speed = quiet;
    rig.initCamera();
    if (camera > 1) rig.setDriveCamera(camera - 1);
    rig.zoom = () => {
      rig.camThirdPerson?.zoomBy(zoom);
      rig.userZoomMult = rig.userZoomTarget = zoom;
    };
    return rig;
  }

  function run(name, camera, zoom, kmh) {
    Math.random = api.mulberry32(0x5eed + kmh);
    const route = routes[name](), cars = [], scene = new api.Scene();
    const player = new Vehicle('player', 'bavarian', 0);
    player.mesh = new api.Group();
    player.body = new api.Mesh(new api.BoxGeometry(2, 1.4, 4.6), new api.MeshBasicMaterial());
    player.body.position.y = 0.7;
    player.mesh.add(player.body);
    const MIX = ['sedan'], factory = { randomTrafficType: () => MIX[0], colorFor: () => 0x888888, variantFor: () => 0,
      createMesh(c) { c.mesh = new api.Group(); }, createTrailerMesh(c) { c.mesh = new api.Group(); }, lampMatTail: null, lampMatBrake: null, bavarianPrewarm: { approach() {} } };
    const graphics = rigFor(camera, zoom), pool = new api.VehiclePool(), spawner = new api.TrafficSpawner(factory, pool, cars);
    spawner.setScene(scene);
    const each = (x, z, visit, r = 24) => { for (const v of [player, ...cars]) if ((v.pos.x - x) ** 2 + (v.pos.y - z) ** 2 <= r * r) visit(v); };
    const traffic = new api.StreetTraffic({ seed: api.DEFAULT_STREET_SEED, graph: atlas, spawner, pool, cars, sensors: new api.TrafficSensors(city),
      graphics, vehicleFactory: factory, city, audio: { explosion() {}, horn() {} }, scene, inView: (x, z) => graphics.inView(x, z, 12) });
    traffic.hour = hour;
    const ctx = { player, heat: 0, time: 0, hour, policeCount: 0, isActiveVehicle: v => v === player, forEachVehicle: each,
      forEachVehicleInto: (x, z, out, r) => each(x, z, v => out.push(v), r) };
    const rush = api.rushFactor(hour), budget = api.civilBudget(rush, Number(value('police', 0))), rate = CONFIG.TRAFFIC_SPAWN_RATE * api.lerp(CONFIG.RUSH_SPAWN_FLOOR, 1, rush);
    let k = 0, s = 300, speed = kmh / 3.6;
    const pose = () => {
      while (k < route.at.length - 2 && route.at[k + 1].s < s) k++;
      const p = route.at[k], u = s - p.s;
      player.pos.set(p.x + p.fx * u, p.z + p.fz * u);
      player.angle = Math.atan2(p.fx, p.fz);
      player.speed = speed;
      player.vel.set(p.fx * speed, p.fz * speed);
      if (!Number.isFinite(player.roadY) || Math.abs(player.roadY - p.y) > 2.5) player.roadY = p.y;
      player.mesh.position.set(player.pos.x, player.roadY, player.pos.y);
      player.mesh.rotation.y = player.angle;
      player.mesh.updateMatrixWorld(true);
      return p;
    };
    pose();
    graphics.draw(player);
    graphics.zoom();
    if (value('pitch')) graphics.rotateCamera(0, Number(value('pitch')));
    for (let i = 0; i < 120; i++) graphics.draw(player);
    traffic.initialSpawn(player, (x, z) => graphics.inView(x, z, 12));
    const row = { road: name, cam: camera, zoom, kmh, budget, cars: 0, near: 0, nearDue: 0, far: 0, farDue: 0, empty: 0, reach: 0, ghosts: 0, born: 0, bornAt: 0, popped: 0, offscreen: 0 };
    const known = new Map(), timeline = [];
    let samples = 0;
    for (let tick = 0; tick * dt < seconds + WARM && s < route.length - 400; tick++) {
      ctx.time = tick * dt;
      if (flag('brake') && ctx.time > 30) speed = Math.max(40 / 3.6, speed - 9 * dt);
      s += speed * dt;
      const p = pose();
      if (flag('turn')) graphics.rotateCamera(Math.sin(ctx.time) * 0.004, 0);
      if (flag('switch') && tick === 1200) graphics.setDriveCamera(Number(value('to', 3)) - 1);
      traffic.update(dt, ctx, budget, rate);
      const steady = ctx.time >= WARM;
      for (const c of cars) if (c.streetId && known.get(c) !== c.streetId) {
        known.set(c, c.streetId);
        if (!steady) continue;
        row.born++;
        row.bornAt += c.pos.distanceTo(player.pos);
        if (graphics.inView(c.pos.x, c.pos.y, 0, c.roadY, flag('switch') && tick === 1201)) row.popped++;
      }
      for (const c of known.keys()) if (!cars.includes(c)) known.delete(c);
      graphics.draw(player);
      if (tick % 15 || !steady) continue;
      samples++;
      const ahead = (x, z) => (x - player.pos.x) * p.fx + (z - player.pos.y) * p.fz;
      const seen = (x, z, from, to) => { const a = ahead(x, z); return a > from && a <= to && graphics.inView(x, z, 0); };
      const near = cars.filter(c => !c.isTrailer && seen(c.pos.x, c.pos.y, 0, NEAR)).length, far = cars.filter(c => !c.isTrailer && seen(c.pos.x, c.pos.y, NEAR, FAR)).length;
      row.cars += cars.length; row.near += near; row.far += far;
      row.nearDue += slots.filter(c => seen(c.x, c.z, 0, NEAR)).length;
      row.farDue += slots.filter(c => seen(c.x, c.z, NEAR, FAR)).length;
      if (!(near + far)) row.empty++;
      row.offscreen += cars.filter(c => !graphics.inView(c.pos.x, c.pos.y, 0)).length;
      const ghosts = traffic.populationRecords.filter(c => !c.car);
      row.ghosts += ghosts.length;
      row.reach += Math.max(0, ...ghosts.map(c => ahead(c.x, c.z)).filter(a => a > 0));
      if (flag('brake') || flag('switch') || flag('trace')) timeline.push(ctx.time.toFixed(0) + 's ' + (speed * 3.6).toFixed(0) + 'km/h ' + near + '+' + far);
    }
    const mean = key => +(row[key] / samples).toFixed(1);
    const out = { road: name, cam: camera, zoom, kmh, budget, cars: mean('cars'), offscreen: mean('offscreen'), 'near<100': mean('near'), due: mean('nearDue'), 'far<200': mean('far'), dueFar: mean('farDue'),
      'empty%': Math.round(row.empty / samples * 100), ghosts: mean('ghosts'), ghostReach: Math.round(row.reach / samples), 'born/s': +(row.born / (samples * 15 * dt)).toFixed(1), bornAt: Math.round(row.bornAt / Math.max(1, row.born)), popped: row.popped };
    if (timeline.length) console.log(name, 'cam', camera, timeline.filter((_, i) => i % 4 === 0).join(' | '));
    return out;
  }

  const rows = [];
  for (const name of list('roads', 'sp070,sp123')) for (const cam of list('cams', '1,2,3,4')) for (const zoom of list('zooms', '1')) for (const kmh of list('kmh', '40,120,200')) {
    rows.push(run(name, Number(cam), Number(zoom), Number(kmh)));
  }
  console.table(rows);
};
