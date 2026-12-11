const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createHash, randomUUID } = require('node:crypto');
const { fork } = require('node:child_process');
const rollback = process.connected ? once(process, 'message') : null;
if (!rollback) process.env.RUN_START_V1 = '1';
require('reflect-metadata');
const { AppDataSource } = require('./src/services/typeorm_db.ts');
const { connectionPool: db } = require('./src/services/mysql_db.ts');
const { runSeeds } = require('./src/services/seed.service.ts');
const { carregarLookups } = require('./src/services/lookup.cache.ts');
const { carregarCatalogos } = require('./src/services/catalog.service.ts');
const { createApp } = require('./src/app.ts');
const { GameRun } = require('./src/model/GameRun.ts');
const { guestWorldForStart, chunkRecipeSeed } = require(process.env.FG_RECIPE_CONTRACT);

const auth = {
  username: 'world_fixture', email: 'world@example.test', password: 'fixture-only-password',
};
const goldenSeed = '00112233445566778899aabbccddeeff';
const frontendWorld = guestWorldForStart(true, '?organicPilot=1&worldSeed=' + goldenSeed, 1);

function oracle(seed, x, z) {
  const input = Buffer.alloc(25);
  input[0] = 1;
  Buffer.from(seed, 'hex').copy(input, 1);
  input.writeInt32LE(x, 17);
  input.writeInt32LE(z, 21);
  let hash = 0x811c9dc5n;
  for (const byte of input) hash = ((hash ^ BigInt(byte)) * 0x01000193n) & 0xffffffffn;
  return Number(hash);
}

function checkRecipe(descriptor) {
  assert.match(descriptor.worldSeed, /^[a-f0-9]{32}$/);
  assert.deepEqual({ ...descriptor, worldSeed: goldenSeed }, frontendWorld.descriptor);
  const world = { ...frontendWorld, descriptor };
  for (const [x, z, expected] of [
    [0, 0, 1051367116], [-2, 3, 2176256858], [8, 7, 57892531], [-2147483648, 2147483647, 2915159656],
  ]) {
    assert.equal(oracle(goldenSeed, x, z), expected);
    assert.equal(chunkRecipeSeed(frontendWorld, x, z), expected);
    assert.equal(chunkRecipeSeed(world, x, z), oracle(descriptor.worldSeed, x, z));
  }
}

async function check() {
  assert.equal(process.env.DB_NAME, 'frontier_fixture');
  await AppDataSource.initialize();
  const migrationName = 'PinRunWorldDescriptor1795699666844';
  const [migration] = rollback ? [] : AppDataSource.migrations.splice(
    AppDataSource.migrations.findIndex(entry => entry.name === migrationName), 1,
  );
  assert.ok(rollback || migration?.name === migrationName);
  await AppDataSource.runMigrations();
  await runSeeds(db);
  await carregarLookups();
  await carregarCatalogos();
  const server = createApp().listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    let token;
    async function request(path, status, body) {
      const headers = { 'content-type': 'application/json' };
      if (token) headers.authorization = 'Bearer ' + token;
      const response = await fetch('http://127.0.0.1:' + server.address().port + path, {
        method: body ? 'POST' : 'GET', headers, body: body && JSON.stringify(body),
      });
      assert.equal(response.status, status, path);
      return response.json();
    }
    const start = (body, status = 201) => request('/runs', status, body);
    if (rollback) {
      const [{ firstIntent, first }] = await rollback;
      ({ token } = await request('/auth/login', 200, { email: auth.email, password: auth.password }));
      assert.deepEqual(await start(firstIntent), { ...first, state: 'ended' });
      const disabled = await start({ ...firstIntent, requestId: randomUUID(), expectedGeneration: 3 }, 403);
      assert.equal(disabled.codigo, 'RUN_ADMISSAO_DESATIVADA');
      assert.equal((await request('/player/state', 200)).runStartGeneration, 3);
      assert.deepEqual(Object.keys(await start({})), ['runId']);
      assert.equal((await request('/player/state', 200)).runStartGeneration, 4);
      return;
    }

    const { token: loginToken, usuario } = await request('/auth/register', 201, auth);
    token = loginToken;
    const intent = generation => ({ admissionVersion: 1, requestId: randomUUID(), expectedGeneration: generation });
    const oldIntent = intent(0);
    const oldRunId = randomUUID();
    const historicalId = randomUUID();
    const oldHash = createHash('sha256').update(JSON.stringify([0, null, 'normal'])).digest('hex');
    const [states] = await db.query("SELECT id, code FROM run_states WHERE code IN ('active', 'ended')");
    const stateId = code => states.find(state => state.code === code).id;
    await db.query(
      'INSERT INTO game_runs (id,user_id,state_id,mode,origin_chunk_x,origin_chunk_y,start_generation,start_request_id,start_request_hash) VALUES (?,?,?,?,?,?,?,?,?),(?,?,?,?,?,?,?,?,?)',
      [historicalId, usuario.id, stateId('ended'), 'normal', -4, 5, null, null, null,
        oldRunId, usuario.id, stateId('active'), 'normal', 0, 0, 1, oldIntent.requestId, oldHash],
    );

    AppDataSource.migrations.push(migration);
    assert.deepEqual((await AppDataSource.runMigrations()).map(entry => entry.name), [migrationName]);
    await AppDataSource.undoLastMigration();
    assert.deepEqual((await AppDataSource.runMigrations()).map(entry => entry.name), [migrationName]);
    const [history] = await db.query(
      'SELECT world_descriptor FROM game_runs WHERE id IN (?, ?) ORDER BY id', [historicalId, oldRunId],
    );
    assert.deepEqual(history.map(row => row.world_descriptor), [null, null]);
    assert.deepEqual(await start(oldIntent), {
      runId: oldRunId, generation: 1, state: 'active', worldSchema: 'legacy', originChunk: { x: 0, y: 0 },
    });

    const setCash = cents => db.query('UPDATE wallets SET cash_cents=? WHERE user_id=?', [cents, usuario.id]);
    const unchanged = async (generation, cash) => {
      const state = await request('/player/state', 200);
      assert.equal(state.runStartGeneration, generation);
      assert.equal(state.wallet.cash, cash);
    };
    const firstIntent = { ...intent(1), worldRecipe: 'guest-chunks-v1' };
    await setCash(1700);
    await start({ ...firstIntent, worldRecipe: 'future' }, 400);
    await start({ ...firstIntent, worldSeed: goldenSeed }, 400);
    await start({ ...firstIntent, originChunk: { x: -9, y: 4 } }, 400);
    await start({ worldRecipe: 'guest-chunks-v1' }, 400);
    assert.equal((await start({ ...oldIntent, worldRecipe: 'guest-chunks-v1' }, 409)).codigo, 'RUN_PEDIDO_CONFLITO');
    await unchanged(1, 17);

    const [first, replay] = await Promise.all([start(firstIntent), start(firstIntent)]);
    assert.deepEqual(replay, first);
    assert.equal(first.generation, 2);
    assert.equal(first.worldSchema, 'legacy');
    assert.deepEqual(first.originChunk, { x: 0, y: 0 });
    checkRecipe(first.worldDescriptor);
    const [rows] = await db.query('SELECT world_descriptor FROM game_runs WHERE id=?', [first.runId]);
    assert.deepEqual(rows[0].world_descriptor, first.worldDescriptor);
    const entity = await AppDataSource.getRepository(GameRun).findOneByOrFail({ id: first.runId });
    assert.deepEqual(entity.worldDescriptor, first.worldDescriptor);
    const [forfeits] = await db.query(
      `SELECT COUNT(*) AS n FROM wallet_transactions l JOIN transaction_kinds k ON k.id=l.kind_id
       WHERE l.user_id=? AND k.code='run_cash_forfeit'`, [usuario.id]);
    assert.equal(Number(forfeits[0].n), 1);
    assert.equal((await start({ ...firstIntent, worldRecipe: undefined }, 409)).codigo, 'RUN_PEDIDO_CONFLITO');

    await setCash(900);
    const incompatible = async value => {
      await db.query('UPDATE game_runs SET world_descriptor=? WHERE id=?', [value, first.runId]);
      const error = await start(firstIntent, 409);
      assert.equal(error.codigo, 'RUN_MUNDO_INCOMPATIVEL');
      await unchanged(2, 9);
    };
    await incompatible(null);
    await incompatible(JSON.stringify({ ...first.worldDescriptor, hash: 'future' }));
    await db.query('UPDATE game_runs SET world_descriptor=? WHERE id=?',
      [JSON.stringify(first.worldDescriptor), oldRunId]);
    assert.equal((await start(oldIntent, 409)).codigo, 'RUN_MUNDO_INCOMPATIVEL');
    await unchanged(2, 9);
    await db.query('UPDATE game_runs SET world_descriptor=NULL WHERE id=?', [oldRunId]);
    await db.query('UPDATE game_runs SET world_descriptor=? WHERE id=?',
      [JSON.stringify(first.worldDescriptor), first.runId]);
    const second = await start({ ...intent(2), worldRecipe: 'guest-chunks-v1' });
    checkRecipe(second.worldDescriptor);
    assert.notEqual(second.runId, first.runId);
    assert.notEqual(second.worldDescriptor.worldSeed, first.worldDescriptor.worldSeed);
    assert.deepEqual(await start(firstIntent), { ...first, state: 'ended' });
    await assert.rejects(AppDataSource.undoLastMigration(), /Keep pinned world history/);
    assert.deepEqual(await start(firstIntent), { ...first, state: 'ended' });

    const child = fork(__filename, [], { env: { ...process.env, RUN_START_V1: '0' } });
    child.send({ firstIntent, first });
    assert.equal((await once(child, 'exit'))[0], 0);
    console.log(JSON.stringify({
      recipeGoldens: 4, historicalNullRows: 2, preUpgradeV1HashRetained: true,
      concurrentReplay: 'one seed', successiveSeedsDiffer: true, corruptReplayRejected: true,
      downgradeWithPinnedHistoryRejected: true, flagOffKeepsKnownReplay: true,
    }));
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

check().catch(error => { console.error(error.message); process.exitCode = 1; })
  .finally(async () => {
    if (AppDataSource.isInitialized) await AppDataSource.destroy();
    await db.end();
    if (process.connected) process.disconnect();
  });
