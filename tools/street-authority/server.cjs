const fs = require('node:fs/promises');
const { createServer } = require('node:http');
const path = require('node:path');
const { spawn, execFile } = require('node:child_process');
const { promisify } = require('node:util');

async function launchChrome(folder, game) {
  const profile = path.join(folder, game ? 'browser-profile' : 'viewer-profile');
  const chrome = spawn('google-chrome', [
    '--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
    ...(game ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : []), '--window-size=1000,650',
    '--user-data-dir=' + profile, '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0', 'about:blank',
  ], { stdio:'ignore' });
  try {
    for (let i = 0; i < 90; i++) {
      if (chrome.exitCode !== null) throw Error('Chrome exited');
      const file = await fs.readFile(path.join(profile, 'DevToolsActivePort'), 'utf8').catch(() => '');
      if (file) return { chrome, port: file.split('\n')[0] };
      await delay(250);
    }
    throw Error('Chrome debugging endpoint failed to start');
  } catch (error) {
    if (chrome.exitCode === null) chrome.kill('SIGTERM');
    throw error;
  }
}

async function check() {
  assert.equal(process.env.DB_NAME, 'frontier_fixture');
  await AppDataSource.initialize();
  try { await AppDataSource.runMigrations(); } finally { await AppDataSource.destroy(); }
  await runSeeds(connectionPool);
  await carregarLookups();
  await carregarCatalogos();
  const root = process.env.FG_TEST_BUILD;
  const folder = process.env.FG_TEST_DIR;
  const manual = process.env.FG_VIEWER_PLAY === '1';
  const mime = {
    '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.wasm':'application/wasm',
    '.json':'application/json', '.webp':'image/webp', '.png':'image/png', '.svg':'image/svg+xml',
    '.woff2':'font/woff2',
  };
  const app = createApp();
  let base;
  const observed = [];
  const server = createServer(async (req, res) => {
    const pathname = new URL(req.url, base).pathname;
    if (/^\/(auth|catalog|player|garage|runs)(\/|$)/.test(pathname)) {
      res.once('finish', () => observed.push([req.method, pathname, res.statusCode]));
      if (req.headers.origin === base) delete req.headers.origin;
      app(req, res);
      return;
    }
    try {
      const file = path.resolve(root, '.' + decodeURIComponent(pathname === '/' ? '/index.html' : pathname));
      if (!file.startsWith(root + path.sep)) throw Error('Asset path');
      const ext = path.extname(file);
      let data = await fs.readFile(file);
      if (/^main(?:-[A-Z0-9]+)?\.js$/.test(path.basename(file))) {
        data = data.toString().replaceAll('http://localhost:5000', base)
          .replaceAll('https://api.felonydrift.com.br', base);
      }
      res.setHeader('content-type', mime[ext] || 'application/octet-stream');
      res.end(data);
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = 'http://127.0.0.1:' + server.address().port;
  let chrome, authority, viewer, player;
  try {
    const signup = await fetch(base + '/auth/register', {
      method:'POST', headers:{'content-type':'application/json'},
      body:JSON.stringify({ username:'street_fixture', email:'browser@example.test', password:'fixture-password-legacy' }),
    });
    assert.equal(signup.status, 201);
    const account = await signup.json();
    const game = await launchChrome(folder, true);
    chrome = game.chrome;
    if (!manual) player = await launchChrome(folder, false);
    const { registrarInteracaoSimulada } = require('./src/services/run-world-events.service.ts');
    const { startViewer, WIDTH, HEIGHT } = require(path.join(folder, 'viewer.cjs'));
    const tabs = await fetch('http://127.0.0.1:' + game.port + '/json/list').then(r => r.json());
    authority = new WebSocket(tabs.find(page => page.type === 'page').webSocketDebuggerUrl);
    await once(authority,'open');
    const awaiting = new Map();
    let commandId = 0;
    const cdp = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++commandId;
      awaiting.set(id,{resolve,reject});
      authority.send(JSON.stringify({id,method,params}));
    });
    authority.onmessage = async ({data}) => {
      const message = JSON.parse(data);
      if (message.id) {
        const wait = awaiting.get(message.id);
        awaiting.delete(message.id);
        if (message.error) wait?.reject(Error(message.error.message));
        else wait?.resolve(message.result);
        return;
      }
      if (message.method === 'Page.screencastFrame') {
        viewer.frame(message.params.data);
        await cdp('Page.screencastFrameAck', { sessionId: message.params.sessionId });
        return;
      }
      if (message.method !== 'Runtime.bindingCalled' || message.params.name !== 'streetAuthorityRecord') return;
      const { callId, runId, event } = JSON.parse(message.params.payload);
      try {
        const ownerId = account.usuario.id;
        const interaction = event.kind === 'vehicle' ? {
          kind: 'vehicle', vehicle:{ ...event.vehicle, driverId:ownerId, stolenBy:ownerId, police:false, trailer:false },
        } : event;
        const receipt = await registrarInteracaoSimulada(ownerId, runId, interaction);
        await cdp('Runtime.evaluate',{expression:'globalThis.finishStreetAuthority(' + JSON.stringify([callId,receipt]) + ')'});
      } catch (error) {
        await cdp('Runtime.evaluate',{expression:'globalThis.finishStreetAuthority(' + JSON.stringify([callId,null]) + ')'});
        console.error('Authority fixture: ' + error.message);
      }
    };
    await cdp('Runtime.enable');
    await cdp('Runtime.addBinding',{name:'streetAuthorityRecord'});
    viewer = await startViewer(cdp, await fs.readFile(path.join(folder, 'viewer.html'), 'utf8'));
    await cdp('Page.enable');
    await cdp('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });
    await cdp('Page.startScreencast', { format: 'jpeg', quality: 55, maxWidth: WIDTH, maxHeight: HEIGHT, everyNthFrame: 3 });
    if (manual) console.log('Abra no navegador: ' + viewer.origin);
    const replay = promisify(execFile)('node', [path.join(folder,'play.mjs'),path.join(folder,'result')], {
      env:{...process.env,FG_AUTH_CDP_PORT:game.port,FG_TEST_URL:base,FG_VIEWER_CDP_PORT:player?.port ?? '',FG_VIEWER_URL:viewer.origin},
      timeout:manual ? 0 : 410000,
    });
    const stop = () => replay.child.kill('SIGINT');
    if (manual) process.once('SIGINT', stop);
    const plc = await replay.catch(error => {
      if (manual && error.signal === 'SIGINT') return null;
      console.error(observed.slice(-14));
      throw Error((error.stderr || error.message).slice(-1300) + '\n' + (error.stdout || '').slice(-950));
    }).finally(() => process.off('SIGINT', stop));
    if (manual) return;
    const result = JSON.parse(plc.stdout.trim().split('\n').at(-1));

    assert.equal(result.organicCity, true);
    assert(result.inputs >= 10, 'Expected gameplay inputs to come through the viewer');
    const [events] = await connectionPool.query(
      'SELECT kind,target_id,consumed_at FROM run_world_events WHERE run_id=? ORDER BY kind',[result.runId],
    );
    assert.deepEqual(events.map(({kind,target_id})=>[kind,target_id]),[['vehicle',result.car],['sticker',result.sticker]]);
    assert(events.every(event=>event.consumed_at!==null));
    const state = await fetch(base+'/player/state',{headers:{authorization:'Bearer '+account.token}}).then(r=>r.json());
    assert(state.garage.vehicles.some(vehicle=>vehicle.type===result.car));
    assert(state.collectibles.some(item=>item.kind==='sticker'&&item.id===result.sticker));
    console.log('Organic City: roubo e coleta passaram pelo jogo, emissão do backend e persistência no MySQL: '+JSON.stringify(result));
  } finally {
    viewer?.close();
    authority?.close();
    if (player?.chrome.exitCode === null) player.chrome.kill('SIGTERM');
    if (chrome?.exitCode === null) chrome.kill('SIGTERM');
    server.close();
  }
}
check().catch(error => { console.error(error.stack); process.exitCode = 1; }).finally(() => connectionPool.end());
