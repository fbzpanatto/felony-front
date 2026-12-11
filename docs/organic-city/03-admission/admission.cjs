const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const { fork } = require('node:child_process');
const rollbackInput = process.connected ? once(process, 'message') : null;
if (!rollbackInput) process.env.RUN_START_V1 = '1';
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
    if (rollbackInput) {
      const [{ auth, a, first, latestGeneration }] = await rollbackInput;
      const { token } = await request('/auth/login', 200, { email: auth.email, password: auth.password });
      assert.deepEqual(await request('/runs', 201, a, token), { ...first, state: 'ended' });
      const before = await request('/player/state', 200, undefined, token);
      assert.equal(before.runStartGeneration, latestGeneration);
      const disabled = await request('/runs', 403, {
        ...a, requestId: randomUUID(), expectedGeneration: latestGeneration,
      }, token);
      assert.equal(disabled.codigo, 'RUN_ADMISSAO_DESATIVADA');
      const after = await request('/player/state', 200, undefined, token);
      assert.equal(after.runStartGeneration, latestGeneration);
      assert.deepEqual(after.wallet, before.wallet);
      const { runId } = await request('/runs', 201, {}, token);
      assert.ok(runId);
      assert.equal((await request('/player/state', 200, undefined, token)).runStartGeneration, latestGeneration + 1);
      console.log('Restart with RUN_START_V1=0: known replay retained, new admission rejected, legacy start allowed.');
      return;
    }

    const auth = { username: 'frontier_fixture', email: 'frontier@example.test', password: 'fixture-password' };
    const { token } = await request('/auth/register', 201, auth);
    const state = () => request('/player/state', 200, undefined, token);
    const initial = await state();
    assert.equal(initial.runStartGeneration, 0);
    const vehicleInstanceId = initial.garage.activeVehicleId;
    const { usuario } = await request('/auth/me', 200, undefined, token);
    const intent = generation => ({ admissionVersion: 1, requestId: randomUUID(),
      expectedGeneration: generation, vehicleInstanceId, mode: 'normal' });
    const start = (body, status = 201) => request('/runs', status, body, token);
    const readCash = async () => (await state()).wallet.cash;
    const setFixtureCash = async cents => connectionPool.query(
      'UPDATE wallets SET cash_cents = ? WHERE user_id = ?', [cents, usuario.id]);
    const countForfeits = async () => {
      const [rows] = await connectionPool.query(
        `SELECT COUNT(*) AS n FROM wallet_transactions l JOIN transaction_kinds k ON k.id=l.kind_id
         WHERE l.user_id=? AND k.code='run_cash_forfeit'`, [usuario.id]);
      return Number(rows[0].n);
    };

    assert.ok(vehicleInstanceId);
    const oldId = randomUUID();
    await connectionPool.query(
      `INSERT INTO game_runs (id,user_id,vehicle_instance_id,state_id,mode,origin_chunk_x,origin_chunk_y)
       SELECT ?,?,?,id,'normal',-8,7 FROM run_states WHERE code='active'`,
      [oldId, usuario.id, vehicleInstanceId],
    );
    assert.equal((await state()).runStartGeneration, 0);

    const a = intent(0);
    await request('/runs', 401, a);
    await setFixtureCash(5800);
    const [first, replay] = await Promise.all([start(a), start(a)]);
    assert.deepEqual(first, replay);
    assert.equal(first.worldSchema, 'legacy');
    assert.equal(first.generation, 1);
    assert.equal(first.state, 'active');
    assert.deepEqual(first.originChunk, { x: 0, y: 0 });
    assert.deepEqual(await start({ ...a, mode: undefined, requestId: a.requestId.toUpperCase() }), first);
    const [historic] = await connectionPool.query(
      `SELECT r.origin_chunk_x,r.origin_chunk_y,r.start_generation,s.code AS state
       FROM game_runs r JOIN run_states s ON r.state_id=s.id WHERE r.id=?`, [oldId]);
    assert.deepEqual({ ...historic[0] }, { origin_chunk_x: -8, origin_chunk_y: 7, start_generation: null, state: 'ended' });
    assert.equal(await readCash(), 0);
    assert.equal(await countForfeits(), 1);

    await setFixtureCash(900);
    const conflict = await start({ ...a, mode: 'survival' }, 409);
    assert.equal(conflict.codigo, 'RUN_PEDIDO_CONFLITO');
    await start({ ...intent(1), worldSeed: 'invented' }, 400);
    await start({ ...intent(1), originChunk: { x: 0, y: 0 } }, 400);
    await start({ ...intent(1), vehicleInstanceId: randomUUID() }, 400);
    assert.equal(await readCash(), 9);
    assert.equal((await state()).runStartGeneration, 1);

    const race = await Promise.all([intent(1), intent(1)].map(async body => {
      const r = await fetch('http://127.0.0.1:' + server.address().port + '/runs', {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
        body: JSON.stringify(body) });
      return { status: r.status, data: await r.json(), body };
    }));
    assert.deepEqual(race.map(r => r.status).sort(), [201, 409]);
    const won = race.find(r => r.status === 201);
    assert.equal(won.data.generation, 2);
    const lost = race.find(r => r.status === 409);
    assert.equal(lost.data.runStartGeneration, 2);
    assert.equal(lost.data.codigo, 'RUN_GERACAO_DESATUALIZADA');
    assert.equal(await countForfeits(), 2);

    const legacy = await start({ originChunk: { x: 8, y: 7 } });
    assert.deepEqual(Object.keys(legacy), ['runId']);
    assert.equal((await state()).runStartGeneration, 3);
    await setFixtureCash(1200);
    const old = await start(a);
    assert.deepEqual(old, { ...first, state: 'ended' });
    assert.equal((await start(won.body)).state, 'ended');
    assert.equal(await readCash(), 12);
    assert.equal((await state()).runStartGeneration, 3);
    assert.equal(await countForfeits(), 2);
    const [staleTick, restarted] = await Promise.all([
      fetch('http://127.0.0.1:' + server.address().port + '/runs/' + legacy.runId + '/tick', {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
        body: JSON.stringify({ x: 640, z: 560 }),
      }),
      start(intent(3)),
    ]);
    assert.ok(staleTick.status === 200 || staleTick.status === 409);
    assert.equal(restarted.generation, 4);
    const staleDeposit = await request('/wallet/deposit', 409, { runId: legacy.runId }, token);
    assert.equal(staleDeposit.codigo, 'RUN_INATIVA');

    const rollback = fork(__filename, [], { env: { ...process.env, RUN_START_V1: '0' } });
    rollback.send({ auth, a, first, latestGeneration: 4 });
    const [code] = await once(rollback, 'exit');
    assert.equal(code, 0);
    assert.equal(await countForfeits(), 3);
    console.log(JSON.stringify({ replayAfterSuperseded:old.state, concurrentSameIntent:'one run',
      distinctIntents:'one accepted, one stale', cashAfterReplays:12, forfeitsAfterRestart:3, generationAfterRollbackLegacyStart:5 }));

  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}
check().catch(error => { console.error(error.message); process.exitCode = 1; })
  .finally(async () => {
    await connectionPool.end();
    if (process.connected) process.disconnect();
  });
