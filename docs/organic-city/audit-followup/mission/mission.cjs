const assert = require('node:assert/strict');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
require('reflect-metadata');
const { AppDataSource } = require('./src/services/typeorm_db.ts');
const { connectionPool } = require('./src/services/mysql_db.ts');
const { runSeeds } = require('./src/services/seed.service.ts');
const { carregarLookups } = require('./src/services/lookup.cache.ts');
const { carregarCatalogos } = require('./src/services/catalog.service.ts');
const { createApp } = require('./src/app.ts');

async function check() {
  assert.equal(process.env.DB_NAME, 'frontier_fixture');
  await AppDataSource.initialize();
  try {
    await AppDataSource.runMigrations();
  } finally {
    await AppDataSource.destroy();
  }
  await runSeeds(connectionPool);
  await carregarLookups();
  await carregarCatalogos();
  const server = createApp().listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    async function request(path, status, body, token) {
      const headers = { 'content-type': 'application/json' };
      if (token) headers.authorization = 'Bearer ' + token;
      const response = await fetch('http://127.0.0.1:' + server.address().port + path, {
        method: body ? 'POST' : 'GET', headers, body: body && JSON.stringify(body)
      });
      assert.equal(response.status, status, path);
      return response.json();
    }
    const auth = { username: 'frontier_fixture', email: 'frontier@example.test', password: 'fixture-password' };
    const { token } = await request('/auth/register', 201, auth);
    const state = () => request('/player/state', 200, undefined, token);
    const initial = await state();
    const first = initial.missions.find(m => m.id === 'pf_1');
    assert.equal(first.state, 'active');
    const vehicleInstanceId = initial.garage.activeVehicleId;
    assert.ok(vehicleInstanceId);
    const start = { vehicleInstanceId, mode: 'normal', originChunk: { x: 8, y: 7 } };
    const { runId } = await request('/runs', 201, start, token);
    const tick = (distance, onFoot = false) => request('/runs/' + runId + '/tick', 200, {
      x: 640 + distance, z: 560, vehicleInstanceId, onFoot
    }, token);
    assert.deepEqual((await tick(0)).missionsCompleted, []);
    for (let distance = 100; distance <= 1000; distance += 100) {
      await delay(3000);
      const result = await tick(distance, distance === 1000);
      assert.deepEqual(result.missionsCompleted, []);
    }
    assert.equal((await state()).missions.find(m => m.id === first.id).state, 'active');
    const earned = await tick(1000);
    assert.deepEqual(earned.missionsCompleted, [{ id: first.id, km: 1, reward: first.reward }]);
    assert.deepEqual((await tick(1000)).missionsCompleted, []);
    await request('/runs/' + runId + '/end', 200, { reason: 'restart' }, token);
    const login = await request('/auth/login', 200, { email: auth.email, password: auth.password });
    const saved = await request('/player/state', 200, undefined, login.token);
    assert.equal(saved.wallet.banked, initial.wallet.banked + first.reward);
    const mission = saved.missions.find(m => m.id === first.id);
    assert.equal(mission.state, 'completed');
    assert.ok(mission.completedAt);
    assert.equal(saved.missions.find(m => m.id === 'pf_2').state, 'active');
    console.log(JSON.stringify({ mission: first.id, origin: [8, 7], traveledMeters: 1000,
      belowThreshold: 'active', onFootAtThreshold: 'active', vehicleAtThreshold: mission.state,
      awardsAfterRepeatedTick: 1, reward: first.reward, persistedAfterLogin: true }));
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}
check().catch(error => { console.error(error.message); process.exitCode = 1; })
  .finally(() => connectionPool.end());
