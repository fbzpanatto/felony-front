const assert = require('node:assert/strict');

module.exports = function yieldCases({ api, paths, setup, place, dt }) {
  const impacts = process.argv.includes('--impacts');
  const lane = paths.find(p => p.edgeId === 'campos|941' && p.kind === 'lane');
  assert(lane?.length > 610 && lane.turnRadius !== undefined, 'Expected the Campos physical driving fixture');
  for (const [mode, roll] of [['team', 0], ['team', 0.999], ['solo', 0], ['solo-air', 0]]) {
    for (const traffic of [false, true]) {
      const results = [];
      for (const start of [60, 130, 190, 240, 290, 340, 390, 440]) {
        for (const gap of [19, 27, 38]) results.push(run(mode, traffic, start, gap, roll));
      }
      const passes = results.filter(r => r.passed).length;
      const clean = results.filter(r => r.passed && !r.contact).length;
      const contacts = results.filter(r => r.contact).length;
      const yielded = results.filter(r => r.shift > 0.5).length;
      const progress = results.reduce((sum, r) => sum + r.travel, 0) / results.length;
      console.log({ mode, type: roll ? 'interceptor-c5' : 'interceptor', traffic, runs: results.length, passes, clean, contacts, yielded, progress });
      if (impacts && traffic) {
        const hits = results.filter(r => r.contact);
        console.log({ damaged: hits.filter(r => r.damage > 0).length,
          totalDamage: hits.reduce((sum, r) => sum + r.damage, 0),
          maxDamage: Math.max(0, ...hits.map(r => r.damage)),
          maxClosing: Math.max(0, ...hits.map(r => r.closing)),
          maxOverlap: Math.max(0, ...hits.map(r => r.overlap)) });
      }
      assert(progress > 0);
      assert(traffic ? yielded > 0 && clean > contacts : !yielded && !contacts);
    }
  }

  function run(mode, traffic, start, gap, roll) {
    const { ctx, police, player } = setup(roll);
    const recorder = new api.PoliceRecorder();
    recorder.mode = mode;
    police.setRecorder(recorder);
    police.spawnTimer = 100;
    ctx.patrol = true;
    ctx.heat = 5;
    place(player, lane, start + 74, 19);
    police.report(player.pos.x, player.pos.y);
    police.startPilot = false;
    const civil = new api.Vehicle('traffic', 'sedan', 0);
    const seg = place(civil, lane, start, 22);
    police.makeCop(civil.pos.x, civil.pos.y, lane, start, seg, 5);
    const unit = police.list[0], cop = unit.car;
    assert.equal(cop.type, roll ? 'interceptor-c5' : 'interceptor');
    unit.onRail = true;
    unit.direct = false;
    unit.mode = 'chase';
    place(cop, lane, start, 22);
    const flight = mode === 'solo-air' ? require('./pilot-air.cjs')(api, police) : null;
    const street = new api.StreetTraffic({
      graph: police.deps.graph, city: police.deps.city, sensors: new api.TrafficSensors(),
      cars: traffic ? [civil] : [], graphics: { inView: () => false, sparks() {} },
      audio: { horn() {} }, inView: () => true,
    });
    Math.random = api.mulberry32(0x5151);
    civil.cruise = 8;
    civil.temper = 0.4;
    const k = place(civil, lane, start + gap, 8);
    const state = traffic ? street.register(civil) : null;
    if (traffic) street.bind(civil, state, lane.id, start + gap, k);
    const cars = traffic ? [cop, player, civil] : [cop, player];
    ctx.isActiveVehicle = v => cars.includes(v);
    ctx.forEachVehicle = (x, z, visit, radius) => {
      for (const car of cars) if (Math.hypot(car.pos.x - x, car.pos.y - z) <= radius) visit(car);
    };
    ctx.forEachVehicleInto = (x, z, out, radius) => ctx.forEachVehicle(x, z, v => out.push(v), radius);
    ctx.traffic = { enabled: traffic, forecast: (car, time) => street.forecast(car, time) };

    const gfx = { impact() {}, sparks() {}, debris() {}, explosion() {} };
    const physics = impacts && traffic ? new api.VehicleCollisions({player}, {}, ctx, {}, gfx, {crash() {}},
      {list: () => [cop]}, {list: () => [civil], panicNear() {}}, {}, () => ({})) : null;
    const health = cop.hp;
    let closing = 0, overlap = 0;
    let travel = 0, shift = 0, passed = false, contact = false;
    for (let tick = 0; tick * dt < 5; tick++) {
      ctx.time = tick * dt;
      place(player, lane, start + 74 + ctx.time * 19, 19);
      if (traffic) {
        street.index();
        assert(!street.step(civil, dt, ctx));
        assert(police.deps.city.isOnRoad(civil.pos.x, civil.pos.y));
        shift = Math.max(shift, state.yieldGoal);
      }
      police.update(dt, ctx);
      flight?.check(ctx, recorder, dt);
      police.navigation.field.pump(Infinity);
      assert(cop.alive && Number.isFinite(cop.speed));
      travel += cop.speed * dt;
      if (!traffic) continue;
      passed ||= unit.path === lane.id && unit.s > state.s + 6;
      const hit = api.checkOBBCollision(cop.pos, cop.halfLen, cop.spec.wid / 2, cop.angle,
        civil.pos, civil.halfLen, civil.spec.wid / 2, civil.angle);
      if (hit.collide) {
        contact = true;
        closing = Math.max(closing, (civil.vel.x - cop.vel.x) * hit.nx + (civil.vel.y - cop.vel.y) * hit.nz);
        overlap = Math.max(overlap, hit.overlap);
      }
      if (physics) {
        physics.buildAllVehicles();
        physics.grid.clear();
        for (const car of cars) physics.grid.insert(car, car.pos.x, car.pos.y);
        physics.collideVehicles(dt);
        physics.separateVehicles();
      }
    }
    return { travel, shift, passed, contact, closing, overlap, damage: health - cop.hp };
  }
};
