const assert = require('node:assert/strict');
const { mkdir, readFile } = require('node:fs/promises');
const { once } = require('node:events');
const { createInterface } = require('node:readline');
const { join } = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { setTimeout: sleep } = require('node:timers/promises');
const { AppDataSource } = require('./src/services/typeorm_db.ts');
const { connectionPool } = require('./src/services/mysql_db.ts');
const { runSeeds } = require('./src/services/seed.service.ts');
const { carregarLookups, codeDe } = require('./src/services/lookup.cache.ts');
const { carregarCatalogos } = require('./src/services/catalog.service.ts');
const { createApp } = require('./src/app.ts');
const { env } = require('./src/config/env.ts');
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
  gameServer=createApp().listen(0,'127.0.0.1');
  await once(gameServer,'listening');
  const api='http://localhost:'+gameServer.address().port;
  const r=await fetch(api.replace('localhost','127.0.0.1')+'/auth/register',{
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
  const site=fs.mkdtempSync(join(process.cwd(),'site-'));
  for(const entry of fs.readdirSync(app)) {
    const src=join(app,entry);
    if(entry==='main.js') {
      const js=fs.readFileSync(src,'utf8');
      const original='apiUrl: "http://localhost:5000"';
      assert.equal(js.split(original).length,2);
      fs.writeFileSync(join(site,entry),js.replace(original,'apiUrl: "'+api+'"'));
    } else fs.symlinkSync(src,join(site,entry));
  }
  const patchedMain=require('node:crypto').createHash('sha256').update(fs.readFileSync(join(site,'main.js'))).digest('hex');
  console.log('Loopback-only runtime URL copy SHA-256:',patchedMain);
  const serve='from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler; srv=ThreadingHTTPServer(("127.0.0.1", 0), SimpleHTTPRequestHandler); print(srv.server_port, flush=True); srv.serve_forever()';
  staticServer=spawn('python3',['-c',serve],{cwd:site,stdio:['ignore','pipe','ignore']});
  const lines=createInterface({input:staticServer.stdout});
  const [sitePort]=await once(lines,'line');
  const origin='http://localhost:'+sitePort;
  env.corsOrigins.push(origin);
  chrome=spawn('google-chrome',['--headless=new','--enable-gpu','--use-angle=vulkan','--ignore-gpu-blocklist','--no-first-run','--no-default-browser-check','--disable-background-networking',
    '--window-size=1440,900','--user-data-dir='+profile,'--remote-debugging-address=127.0.0.1','--remote-debugging-port=0','about:blank'],{
    stdio:'ignore',env:{...process.env,VK_DRIVER_FILES:'/usr/share/vulkan/icd.d/intel_icd.json'}
  });
  let cdpPort;
  for(let attempt=0;attempt<80;attempt++){
    if (staticServer.exitCode!==null||chrome.exitCode!==null) throw new Error('Fixture process exited');
    const portFile=join(profile,'DevToolsActivePort');
    if(fs.existsSync(portFile)){
      cdpPort=fs.readFileSync(portFile,'utf8').split('\n')[0];
      break;
    }
    await sleep(250);
  }
  assert.match(cdpPort,/^\d+$/);
  const replay=await promisify(execFile)('node',[process.env.FG_AUTH_REPLAY_SCRIPT,output],{timeout:260000,
    env:{...process.env,FG_AUTH_CDP_PORT:cdpPort,FG_AUTH_API_URL:api,FG_AUTH_SITE_URL:origin}
  });
  console.log(replay.stdout.trim().split('\n').at(-1));
  const {first,next,reloaded,settlements}=JSON.parse(await readFile(output+'/authenticated-seeded.json'));
  const [rows]=await connectionPool.execute('SELECT id, state_id, start_generation, world_descriptor, settlement_receipt, origin_chunk_x, origin_chunk_y FROM game_runs WHERE user_id=? ORDER BY start_generation',[id]);
  assert.equal(rows.length,3);
  assert.deepEqual(rows.map(q=>q.id),[first.runId,next.runId,reloaded.runId]);
  assert.deepEqual(rows.map(q=>codeDe('run_states',q.state_id)),['ended','ended','active']);
  assert.deepEqual(rows.map(q=>Number(q.start_generation)),[1,2,3]);
  for(let i=0;i<rows.length;i++){
    const stored=rows[i].world_descriptor;
    assert.deepEqual(typeof stored==='string'?JSON.parse(stored):stored,[first,next,reloaded][i].world.descriptor);
  }
  assert.deepEqual([rows[1].origin_chunk_x,rows[1].origin_chunk_y],next.home);
  const receipt=rows[0].settlement_receipt;
  const parsedReceipt=typeof receipt==='string'?JSON.parse(receipt):receipt;
  assert.equal(parsedReceipt.version,1);
  assert.equal(parsedReceipt.result.state,'ended');
  assert.equal(parsedReceipt.settlementId,settlements[0].body.settlementId);
  assert.equal(rows[1].settlement_receipt,null);

  const state=await fetch(api.replace('localhost','127.0.0.1')+'/player/state',{headers:{authorization:'Bearer '+token}}).then(q=>q.json());
  assert.equal(state.runStartGeneration,3);
  console.log(JSON.stringify({browserSeeded:true,receiptPersisted:true,oldRun:'ended',newRun:'active',generation:3,reloaded:true,home:next.home}));
}
run().catch(e=>{console.error(e.stderr??e.message);process.exitCode=1;}).finally(async()=>{
  for(const p of [chrome,staticServer]) if(p&&!p.killed) p.kill('SIGTERM');
  if(gameServer) await new Promise(resolve=>gameServer.close(resolve));
  await connectionPool.end();
});
