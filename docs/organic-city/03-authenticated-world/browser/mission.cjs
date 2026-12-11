const assert = require('node:assert/strict');
const { mkdir, readFile } = require('node:fs/promises');
const { once } = require('node:events');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { setTimeout: sleep } = require('node:timers/promises');
const { AppDataSource } = require('./src/services/typeorm_db.ts');
const { connectionPool } = require('./src/services/mysql_db.ts');
const { runSeeds } = require('./src/services/seed.service.ts');
const { carregarLookups, codeDe } = require('./src/services/lookup.cache.ts');
const { carregarCatalogos } = require('./src/services/catalog.service.ts');
const { createApp } = require('./src/app.ts');
const { spawn } = require('node:child_process');
const fs = require('node:fs');

let gameServer, staticServer, chrome;
async function run() {
  await AppDataSource.initialize();
  try { await AppDataSource.runMigrations(); }
  finally { await AppDataSource.destroy(); }
  await runSeeds(connectionPool);
  await carregarLookups();
  await carregarCatalogos();
  gameServer = createApp().listen(5000, '127.0.0.1');
  await once(gameServer, 'listening');
  const r=await fetch('http://127.0.0.1:5000/auth/register',{
    method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({
      username:'browser_fixture',email:'browser@example.test',password:'fixture-password-legacy'
    })
  });
  assert.equal(r.status,201);
  const {token,usuario:{id}}=await r.json();
  const output=process.env.FG_AUTH_OUTPUT ?? '/tmp/fg-03-auth-seeded-output';
  await mkdir(output,{recursive:true});
  const profile=fs.mkdtempSync('/tmp/fg-03-auth-profile.');
  const app=process.env.FG_AUTH_BROWSER_DIR;
  assert.ok(app, 'Set FG_AUTH_BROWSER_DIR to the development build browser directory');
  staticServer=spawn('python3',['-m','http.server','4200','--bind','127.0.0.1','--directory',app],{stdio:'ignore'});
  chrome=spawn('google-chrome',['--headless=new','--enable-gpu','--use-angle=vulkan','--ignore-gpu-blocklist','--no-first-run','--no-default-browser-check','--disable-background-networking',
    '--window-size=1440,900','--user-data-dir='+profile,'--remote-debugging-address=127.0.0.1','--remote-debugging-port=9495','about:blank'],{
    stdio:'ignore',env:{...process.env,VK_DRIVER_FILES:'/usr/share/vulkan/icd.d/intel_icd.json'}
  });
  for(let attempt=0;attempt<80;attempt++){
    if (staticServer.exitCode!==null||chrome.exitCode!==null) throw new Error('Fixture process exited');
    if(await fetch('http://127.0.0.1:9495/json/version').then(q=>q.ok,()=>false)) break;
    await sleep(250);
  }
  const replay=await promisify(execFile)('node',[process.env.FG_AUTH_REPLAY_SCRIPT,output],{timeout:160000});
  console.log(replay.stdout.trim().split('\n').at(-1));
  const {first,next}=JSON.parse(await readFile(output+'/authenticated-seeded.json'));
  const [rows]=await connectionPool.execute('SELECT id, state_id, start_generation, world_descriptor, origin_chunk_x, origin_chunk_y FROM game_runs WHERE user_id=? ORDER BY start_generation',[id]);
  assert.equal(rows.length,2);
  assert.deepEqual(rows.map(q=>q.id),[first.runId,next.runId]);
  assert.deepEqual(rows.map(q=>codeDe('run_states',q.state_id)),['ended','active']);
  assert.deepEqual(rows.map(q=>Number(q.start_generation)),[1,2]);
  for(let i=0;i<rows.length;i++){
    const stored=rows[i].world_descriptor;
    assert.deepEqual(typeof stored==='string'?JSON.parse(stored):stored,[first,next][i].world.descriptor);
  }
  assert.deepEqual([rows[1].origin_chunk_x,rows[1].origin_chunk_y],next.home);
  const state=await fetch('http://127.0.0.1:5000/player/state',{headers:{authorization:'Bearer '+token}}).then(q=>q.json());
  assert.equal(state.runStartGeneration,2);
  console.log(JSON.stringify({browserSeeded:true,oldRun:'ended',newRun:'active',generation:2,home:next.home}));
}
run().catch(e=>{console.error(e.stderr??e.message);process.exitCode=1;}).finally(async()=>{
  for(const p of [chrome,staticServer]) if(p&&!p.killed) p.kill('SIGTERM');
  if(gameServer) await new Promise(resolve=>gameServer.close(resolve));
  await connectionPool.end();
});
