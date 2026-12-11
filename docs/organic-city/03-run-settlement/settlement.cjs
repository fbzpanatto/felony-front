const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { fork } = require('node:child_process');

const rollbackInput = process.connected ? once(process, 'message') : null;
process.env.RUN_START_V1 = rollbackInput ? '0' : '1';
require('reflect-metadata');
const { AppDataSource } = require('./src/services/typeorm_db.ts');
const { connectionPool: db } = require('./src/services/mysql_db.ts');
const { runSeeds } = require('./src/services/seed.service.ts');
const { carregarLookups } = require('./src/services/lookup.cache.ts');
const { carregarCatalogos } = require('./src/services/catalog.service.ts');
const { createApp } = require('./src/app.ts');
const { GameRun } = require('./src/model/GameRun.ts');

const auth = {
  username: 'settlement_fixture', email: 'settlement@example.test', password: 'fixture-only-password',
};
const intent = generation => ({
  admissionVersion: 1, requestId: randomUUID(), expectedGeneration: generation, worldRecipe: 'guest-chunks-v1',
});

async function check() {
  assert.equal(process.env.DB_NAME, 'frontier_fixture');
  await AppDataSource.initialize();
  const migrationName = 'RecordRunSettlement1795699666845';
  const [migration] = rollbackInput ? [] : AppDataSource.migrations.splice(
    AppDataSource.migrations.findIndex(entry => entry.name === migrationName), 1,
  );
  assert.ok(rollbackInput || migration?.name === migrationName);
  await AppDataSource.runMigrations();
  await runSeeds(db);
  await carregarLookups();
  await carregarCatalogos();

  const server = createApp().listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    let token;
    async function request(path, status, body, authorization = token ?? null) {
      const headers = { 'content-type': 'application/json' };
      if (authorization) headers.authorization = 'Bearer ' + authorization;
      const response = await fetch('http://127.0.0.1:' + server.address().port + path, {
        method: body ? 'POST' : 'GET', headers, body: body && JSON.stringify(body),
      });
      if (status !== undefined) assert.equal(response.status, status, path);
      return { status: response.status, data: await response.json() };
    }
    const call = async (...args) => (await request(...args)).data;
    const start = (body, status = 201) => call('/runs', status, body);
    const end = (id, body, status = 200) => call('/runs/' + id + '/end', status, body);

    if (rollbackInput) {
      const [{ first, closing, receipt, live }] = await rollbackInput;
      ({ token } = await call('/auth/login', 200, { email: auth.email, password: auth.password }));
      assert.deepEqual(await end(first, closing), receipt);
      assert.equal((await start(intent(6), 403)).codigo, 'RUN_ADMISSAO_DESATIVADA');
      const payload = { settlementId: randomUUID(), reason: 'rollback' };
      const closed = await end(live, payload);
      assert.equal(closed.state, 'ended');
      assert.deepEqual(await end(live, payload), closed);
      return;
    }

    const { token: ownerToken, usuario } = await call('/auth/register', 201, auth);
    token = ownerToken;
    const outsider = await call('/auth/register', 201, {
      ...auth, username: 'settlement_outsider', email: 'outsider@example.test',
    });
    const historical = randomUUID();
    await db.query(
      `INSERT INTO game_runs (id,user_id,state_id,mode)
       SELECT ?,?,id,'normal' FROM run_states WHERE code='ended'`,
      [historical, usuario.id],
    );
    AppDataSource.migrations.push(migration);
    assert.deepEqual((await AppDataSource.runMigrations()).map(row => row.name), [migrationName]);
    await AppDataSource.undoLastMigration();
    assert.deepEqual((await AppDataSource.runMigrations()).map(row => row.name), [migrationName]);
    const [history] = await db.query('SELECT settlement_receipt FROM game_runs WHERE id=?', [historical]);
    assert.deepEqual(history, [{ settlement_receipt: null }]);

    const closing = { settlementId: randomUUID(), reason: ' PRESO ', x: 0, z: 0, events: [{ type: 'ped_hit', count: 1 }] };
    assert.equal((await end(historical, closing, 409)).codigo, 'RUN_INATIVA');
    const legacy = await start({});
    const setWallet = (cash, banked) => db.query(
      'UPDATE wallets SET cash_cents=?, banked_cents=? WHERE user_id=?', [cash, banked, usuario.id],
    );
    const wallet = async () => (await call('/player/state', 200)).wallet;
    const ledger = async run => {
      const [rows] = await db.query(
        `SELECT k.code, l.amount_cents FROM wallet_transactions l JOIN transaction_kinds k ON k.id=l.kind_id
         WHERE l.user_id=? AND l.run_id=? ORDER BY k.code`, [usuario.id, run],
      );
      return rows.map(({ code, amount_cents }) => [code, Number(amount_cents)]);
    };
    await setWallet(18000, 100000);
    assert.equal((await end(legacy.runId, closing, 409)).codigo, 'RUN_MUNDO_INCOMPATIVEL');
    assert.deepEqual(await wallet(), { cash: 180, banked: 1000 });
    assert.equal((await end(legacy.runId, { reason: 'legacy' })).state, 'ended');
    assert.deepEqual(await ledger(legacy.runId), [['run_cash_forfeit', -18000]]);

    const first = await start(intent(1));
    const closePath = '/runs/' + first.runId + '/end';
    await setWallet(18000, 100000);
    await call(closePath, 401, closing, null);
    assert.equal((await call(closePath, 404, closing, outsider.token)).codigo, 'RUN_404');
    await end(first.runId, { ...closing, settlementId: 'bad-id' }, 400);
    await end(first.runId, { ...closing, wallet: { cash: 9999 } }, 400);
    await end(first.runId, { ...closing, z: undefined }, 400);
    await end(first.runId, { ...closing, x: undefined, z: undefined }, 400);
    assert.deepEqual(await wallet(), { cash: 180, banked: 1000 });

    await db.query('ALTER TABLE game_runs ADD CONSTRAINT reject_settlement_fixture CHECK (settlement_receipt IS NULL)');
    try {
      await end(first.runId, closing, 500);
      assert.deepEqual(await wallet(), { cash: 180, banked: 1000 });
      assert.deepEqual(await ledger(first.runId), []);
      const [failed] = await db.query(
        `SELECT s.code, r.settlement_receipt FROM game_runs r JOIN run_states s ON s.id=r.state_id WHERE r.id=?`,
        [first.runId],
      );
      assert.deepEqual(failed, [{ code: 'active', settlement_receipt: null }]);
    } finally {
      await db.query('ALTER TABLE game_runs DROP CHECK reject_settlement_fixture');
    }

    const storedResult = { state: 'arrested', bail: 50, forfeited: 60, wallet: { cash: 0, banked: 950 } };
    const reordered = {
      events: [{ count: 1, type: 'ped_hit' }], z: 0, x: -0, reason: 'PRESO',
      settlementId: closing.settlementId.toUpperCase(),
    };
    const competing = { ...closing, settlementId: randomUUID() };
    const responses = await Promise.all([
      end(first.runId, closing), end(first.runId, reordered), end(first.runId, closing),
    ]);
    assert.deepEqual(responses, Array(3).fill(storedResult));
    assert.deepEqual(await end(first.runId, closing), storedResult);
    assert.deepEqual(await ledger(first.runId), [
      ['bail_fine', -5000], ['ped_hit_fine', -12000], ['run_cash_forfeit', -6000],
    ]);
    assert.equal((await end(first.runId, { ...closing, x: 1 }, 409)).codigo, 'RUN_ENCERRAMENTO_CONFLITO');
    assert.equal((await end(first.runId, competing, 409)).codigo, 'RUN_ENCERRAMENTO_CONFLITO');
    assert.equal((await end(first.runId, { reason: 'legacy replay' }, 409)).codigo, 'RUN_INATIVA');
    assert.equal((await call(closePath, 404, closing, outsider.token)).codigo, 'RUN_404');

    const entity = await AppDataSource.getRepository(GameRun).findOneByOrFail({ id: first.runId });
    const original = entity.settlementReceipt;
    assert.equal(original.version, 1);
    assert.equal(original.settlementId, closing.settlementId);
    assert.match(original.requestHash, /^[0-9a-f]{64}$/);
    assert.deepEqual(original.result, storedResult);
    for (const invalid of [
      { ...original, result: { ...original.result, bail: -1 } },
      { ...original, result: { ...original.result, state: 'ended' } },
    ]) {
      await db.query('UPDATE game_runs SET settlement_receipt=? WHERE id=?', [JSON.stringify(invalid), first.runId]);
      assert.equal((await end(first.runId, closing, 409)).codigo, 'RUN_RECIBO_INCOMPATIVEL');
    }
    await db.query('UPDATE game_runs SET settlement_receipt=? WHERE id=?', [JSON.stringify(original), first.runId]);
    assert.deepEqual(await wallet(), storedResult.wallet);

    const legacySeeded = await start(intent(2));
    const mix = { settlementId: randomUUID(), reason: 'mixed' };
    await setWallet(900, 95000);
    const mixedResponses = await Promise.all([
      request('/runs/' + legacySeeded.runId + '/end', undefined, { reason: 'mixed' }),
      request('/runs/' + legacySeeded.runId + '/end', undefined, mix),
    ]);
    assert.deepEqual(mixedResponses.map(response => response.status).sort(), [200, 409]);
    assert.deepEqual(await ledger(legacySeeded.runId), [['run_cash_forfeit', -900]]);
    const legacyWon = mixedResponses[0].status === 200;
    assert.equal((await request('/runs/' + legacySeeded.runId + '/end', undefined, mix)).status, legacyWon ? 409 : 200);

    const mixedVersion = await start(intent(3));
    assert.equal((await end(mixedVersion.runId, { reason: 'older seeded browser' })).state, 'ended');
    assert.equal((await end(mixedVersion.runId, closing, 409)).codigo, 'RUN_INATIVA');
    const abandoned = await start(intent(4));
    const newest = await start(intent(5));
    await setWallet(1000, 102300);
    assert.equal((await end(abandoned.runId, closing, 409)).codigo, 'RUN_INATIVA');
    assert.deepEqual(await end(first.runId, closing), storedResult);
    assert.deepEqual(await wallet(), { cash: 10, banked: 1023 });
    await assert.rejects(AppDataSource.undoLastMigration(), /Keep settlement receipts/);
    assert.deepEqual(await end(first.runId, closing), storedResult);

    const rollback = fork(__filename);
    rollback.send({ first: first.runId, closing, receipt: storedResult, live: newest.runId });
    assert.equal((await once(rollback, 'exit'))[0], 0);
    console.log(JSON.stringify({
      concurrentRequests: 3, duplicateBail: false, duplicateFinalTick: false, duplicateCashForfeit: false,
      ledgerRollbackOnReceiptWriteFailure: true, replayAfterSuccessor: true, replayWalletSnapshot: 950,
      untouchedSuccessorBank: 1023, mixedLegacyPaidOnce: true, wrongOwnerDenied: true,
      corruptReceiptDenied: true, closeAndReplayAfterFlagOff: true, downgradeWithHistoryDenied: true,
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
