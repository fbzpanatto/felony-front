const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const path = require('node:path');
const express = require('express');
require('reflect-metadata');

async function listen(app, port) {
  const server = app.listen(port, '127.0.0.1');
  await once(server, 'listening');
  return server;
}

async function run() {
  assert.equal(process.env.DB_NAME, 'frontier_fixture');
  assert.equal(process.env.DB_HOST, '127.0.0.1');
  const world = path.join(process.env.FG_SITE_BACKEND, 'runtime/street-world.cjs');
  await fs.mkdir('runtime', { recursive: true });
  await fs.copyFile(world, 'runtime/street-world.cjs');
  const mail = await require(path.join(process.env.FG_SITE_TOOLS, 'site-mail.cjs')).startMail(process.env.FG_SITE_MAIL);
  const { AppDataSource } = require('./src/services/typeorm_db.ts');
  const { connectionPool } = require('./src/services/mysql_db.ts');
  const { runSeeds } = require('./src/services/seed.service.ts');
  const { carregarLookups } = require('./src/services/lookup.cache.ts');
  const { carregarCatalogos } = require('./src/services/catalog.service.ts');
  const { prewarmStreetWorld } = require('./src/services/street-world-worker.ts');
  const { createApp } = require('./src/app.ts');
  let api, site;
  try {
    await AppDataSource.initialize();
    try { await AppDataSource.runMigrations(); } finally { await AppDataSource.destroy(); }
    await runSeeds(connectionPool);
    await carregarLookups();
    await carregarCatalogos();
    void prewarmStreetWorld().catch(console.error);
    api = await listen(createApp(), 5000);
    site = await listen(express().use(express.static(process.env.FG_SITE_BUILD)), 4200);
    const child = spawn(process.execPath, [path.join(process.env.FG_SITE_TOOLS, 'site-actions.mjs')], { stdio: 'inherit' });
    const [code] = await once(child, 'exit');
    if (code !== 0) {
      const [actors] = await connectionPool.query('SELECT x, y, z, driving, car_type, parked_source, parked_x, parked_z FROM street_actors');
      console.error('End-of-test street actors:', actors);
    }
    assert.equal(code, 0, 'Game playthrough failed');
    const [rows] = await connectionPool.query('SELECT kind, target_id, consumed_at FROM run_world_events');
    assert.ok(rows.some(row => row.kind === 'vehicle' && row.consumed_at));
    assert.ok(rows.some(row => row.kind !== 'vehicle' && row.consumed_at));
    console.log('MySQL confirmed consumed events:', rows.filter(row => row.consumed_at).map(row => [row.kind, row.target_id]));
  } finally {
    for (const server of [site, api, mail]) if (server) await new Promise(resolve => server.close(resolve));
    await connectionPool.end();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
