import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

const output = resolve(process.argv[2] ?? '/tmp/fg-05-traffic-parity');
const site = process.env.FG_SITE ?? 'http://127.0.0.1:4317/';
const debug = process.env.FG_DEBUG ?? 'http://127.0.0.1:9517';
await mkdir(output, { recursive: true });
const tabs = await fetch(debug + '/json/list').then(response => response.json());
const ws = new WebSocket(tabs.find(tab => tab.type === 'page').webSocketDebuggerUrl);
await new Promise((done, fail) => { ws.onopen = done; ws.onerror = fail; });
const requests = new Map();
let counter = 0;
ws.onmessage = ({ data }) => {
  const event = JSON.parse(data);
  const request = requests.get(event.id);
  if (!request) return;
  requests.delete(event.id);
  if (event.error) request.reject(Error(event.error.message));
  else request.resolve(event.result);
};
function call(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++counter;
    requests.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const response = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (response.exceptionDetails) throw Error(response.exceptionDetails.exception?.description ?? response.exceptionDetails.text);
  return response.result.value;
}
function snapshot(game) {
  const vehicle = car => [car.id, car.type, car.node.i, car.node.j, car.dir, car.nextDir, car.lane,
    car.pos.x, car.pos.y, car.angle, car.speed, car.atLight, car.turnActive ? car.turnSign : 0,
    car.waiting, car.yieldT, car.hp, car.alive];
  return {
    time: game.elapsed, hour: game.hour, heat: game.heat, state: game.state,
    player: vehicle(game.player), distance: game.distance,
    traffic: game.traffic.list().map(vehicle), police: game.police.list().map(vehicle),
    pedestrians: game.traffic.peds.length,
    lights: [[0,0], [0,1], [0,2]].map(([x,z]) => game.city.lightState(x,z,game.elapsed)),
    chunks: [...game.city.chunks.keys()].sort(),
    gps: game.gameState.gpsTarget(),
  };
}
async function capture(name, adapter, rngSeed) {
  const query = new URL(site);
  query.searchParams.set('organicPilot', '1');
  query.searchParams.set('worldSeed', '1234567890abcdef1234567890abcdef');
  if (adapter) query.searchParams.set('orthogonalTraffic', '1');
  await call('Page.navigate', { url: 'about:blank' });
  await call('Page.navigate', { url: query.href });
  let ready = false;
  for (let tries = 0; tries < 160; tries++) {
    ready = await evaluate('window.__nh?.gameState.loadingDone() === true');
    if (ready) break;
    await wait(500);
  }
  assert(ready, 'Game did not finish menu preload');
  const replay = await evaluate(`(async () => {
    const game = window.__nh, routing = game.traffic.routing;
    const snapshot = ${snapshot.toString()};
    let seed = ${rngSeed}, rngCalls = 0;
    const random = Math.random;
    Math.random = () => {
      rngCalls++;
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    try {
      game.stop();
      game.gameState.homeChunkX.set(0);
      game.gameState.homeChunkY.set(0);
      await game.startGame('', 0x2244cc);
      game.stop();
      if (game.state !== 'PLAYING' || game.onFoot || !game.gameState.loadingDone()) throw Error('Guest sedan run failed');
      game.setQualityLevel('high');
      game.setHour(9);
      game.player.pos.set(3.45, -18);
      game.player.angle = 0;
      game.city.streaming.ultimoX = 3.45;
      game.city.streaming.ultimoZ = -18;
      const gfx = game.graphics;
      gfx.resetCamera();
      gfx.camFocus.set(3.45, 0, -18);
      gfx.leadX = gfx.leadZ = gfx.threatW = gfx.threatWTarget = 0;
      gfx.updateCamera(0, 3.45, -18, 0, 0, false, 0);
      gfx.render(0);
      const step = routing.stepRoadNode;
      const branch = step?.name ?? 'pre-adapter';
      const outcomes = [], arrivals = [];
      const advance = routing.advanceRoadNode;
      if (advance) {
        routing.advanceRoadNode = function(node, dir) {
          const next = advance.call(this, node, dir);
          arrivals.push([node.i, node.j, ...dir, next?.i ?? null, next?.j ?? null]);
          return next;
        };
      }
      if (step) {
        routing.resetRoadStep(true, branch === 'stepNode' ? '?orthogonalTraffic=1' : '');
        const reference = routing.stepRoadNode;
        if (reference === step) throw Error('Reference branch was not selected');
        const other = {i:0, j:0};
        routing.stepRoadNode = (i, j, dx, dz, out) => {
          const result = step(i, j, dx, dz, out);
          const expected = reference(i, j, dx, dz, other);
          if (result !== expected || out.i !== other.i || out.j !== other.j) {
            throw Error('Traversal mismatch at ' + [i,j,dx,dz].join(','));
          }
          outcomes.push([i,j,dx,dz,result,out.i,out.j]);
          return result;
        };
      }
      const cityUpdate = game.city.update;
      const realNow = performance.now.bind(performance);
      let citySeed = 604934;
      game.city.update = function(x, z) {
        // Complete one bounded preparation or assembly stage per measured tick.
        // Native frame time made the two calibration runs load chunks at different ticks.
        const start = realNow();
        const gameplayRandom = Math.random;
        Math.random = () => {
          citySeed = (Math.imul(citySeed, 1664525) + 1013904223) >>> 0;
          return citySeed / 4294967296;
        };
        performance.now = () => start;
        try { return cityUpdate.call(this, x, z); }
        finally {
          delete performance.now;
          Math.random = gameplayRandom;
        }
      };
      seed = ${rngSeed};
      rngCalls = 0;
      const trace = [{ ...snapshot(game), rngCalls }];
      const dt = 1 / 60, ticks = 720;
      for (let n = 0; n < ticks && game.state === 'PLAYING'; n++) {
        game.bindings.keys['KeyW'] = n < 590;
        if (n === 150) {
          game.heat = 3;
          game.police.report(game.player.pos.x, game.player.pos.y);
        }
        game.playFrame(dt);
        if (n < 3 || (n + 1) % 30 === 0) trace.push({ ...snapshot(game), rngCalls });
      }
      game.bindings.keys['KeyW'] = false;
      game.city.update = cityUpdate;
      game.graphics.render(0);
      const renderer = game.graphics.renderer, gl = renderer.getContext();
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const context = { version:gl.getParameter(gl.VERSION), gpu:ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),
        size:[gl.drawingBufferWidth,gl.drawingBufferHeight], quality:game.gameState.quality() };
      const smoke = {trace, outcomes:outcomes.slice(), arrivals:arrivals.slice(), rngCalls, final:snapshot(game)};
      const stageStart = outcomes.length, arrivalStart = arrivals.length;
      const staged = [];
      let held = false;
      const traffic = game.traffic;
      traffic.arbiter.clear();
      traffic.congestion.clear();
      game.city.signals.reset();
      const pedLimit = traffic.pedLoop.pedLimit;
      traffic.pedLoop.pedLimit = 0;
      Math.random = () => 0.5;
      const savedPosition = game.player.pos.clone();
      game.player.pos.set(-500, -500);
      const car = traffic.spawner.makeCar(-48, -3.45, [1,0], 'moto');
      car.node = {i:0,j:0};
      car.lane = 0;
      car.driver = 'calm';
      car.cruise = 12;
      car.accelCap = 3;
      car.reaction = 0.5;
      car.patience = 8;
      car.speed = 8;
      car.vel.set(8, 0);
      const stage = { player:game.player, heat:0, time:0, hour:12, onFoot:false, policeCount:0,
        forEachVehicle:() => {}, forEachVehicleInto:() => {} };
      for (let tick = 1; tick <= 1200; tick++) {
        stage.time = tick / 60;
        traffic.carStep.step(car, dt, stage, car.pos.x - game.player.pos.x, car.pos.y - game.player.pos.y);
        held ||= car.atLight && car.speed < 0.2;
        staged.push([car.pos.x, car.pos.y, car.speed, car.node.i, car.node.j, car.lane, car.atLight, car.nextDir]);
      }
      const fixture = {held, trace:staged, queries:outcomes.slice(stageStart), arrivals:arrivals.slice(arrivalStart)};
      traffic.remove(car);
      traffic.pedLoop.pedLimit = pedLimit;
      game.player.pos.copy(savedPosition);
      if (step) routing.stepRoadNode = step;
      if (advance) routing.advanceRoadNode = advance;
      return {branch, context, ...smoke, fixture};
    } finally {
      game.bindings.keys['KeyW'] = false;
      Math.random = random;
    }
  })()`);
  const { data } = await call('Page.captureScreenshot', { format: 'png' });
  await writeFile(resolve(output, name + '.png'), Buffer.from(data, 'base64'));
  await writeFile(resolve(output, name + '.json'), JSON.stringify(replay));
  console.log(name, replay.branch, replay.context, replay.trace.length, replay.outcomes.length,
    replay.final.state, replay.final.distance, replay.rngCalls);
  return replay;
}

try {
  await call('Page.enable');
  await call('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    if (!location.href.startsWith(${JSON.stringify(site)})) return;
    let seed = 123741;
    Math.random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    localStorage.setItem('game_quality', 'high');
    Object.defineProperty(window, '__nh', {
      configurable:true,
      set(game) {
        Object.defineProperty(window, '__nh', {value:game, configurable:true, writable:true});
        const loop = game.loop;
        game.loop = function(now) {
          if (this.state !== 'MENU') loop.call(this, now);
        };
      },
    });
  })()` });
  await call('Network.enable');
  await call('Network.setBlockedURLs', { urls: ['*://localhost:5000/*', '*://127.0.0.1:5000/*', 'https://*/*'] });
  await call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  const a = await capture('legacy', false, 281019);
  const b = await capture('adapter', true, 281019);
  assert.equal(a.branch, 'stepNode');
  assert.equal(b.branch, 'stepOrthogonalNode');
  assert.match(a.context.version, /^WebGL 2/);
  assert.deepEqual(a.context, b.context);
  for (const run of [a, b]) {
    assert(run.outcomes.length > 5, 'No live traversal queries');
    assert(run.trace.some(frame => frame.traffic.length && frame.pedestrians && frame.police.length));
    assert(run.final.distance > 80, 'The player did not reach a streaming seam');
    assert(run.trace.some(frame => frame.chunks.some(chunk => !run.trace[0].chunks.includes(chunk))));
    assert(run.trace.some(frame => frame.traffic.some(car => car[12] !== 0)), 'No live turning vehicles');
    assert(run.fixture.held, 'The motorcycle never held at the red light');
    assert(run.fixture.arrivals.some(([i,j,dx,dz,ni,nj]) =>
      i === 0 && j === 0 && dx === 1 && dz === 0 && ni === 1 && nj === 0),
      'No staged motorcycle exercised the expected post-junction step');
  }
  assert.equal(JSON.stringify(a.fixture), JSON.stringify(b.fixture), 'Controlled signal and junction trace differs');
  console.log('Exact controlled signal and junction trace; every live query matched the other path in place');
  {
    const pin = await evaluate(`(async () => {
      const game = window.__nh, routing = game.traffic.routing;
      const run = game.city.guestRun;
      const before = routing.stepRoadNode.name;
      const url = new URL(location.href);
      url.searchParams.delete('orthogonalTraffic');
      history.replaceState(null, '', url);
      const afterUrlChange = routing.stepRoadNode.name;
      dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR', key: 'r' }));
      dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyR', key: 'r' }));
      for (let n = 0; n < 300 && game.worldEpoch === run.epoch; n++) {
        await new Promise(done => setTimeout(done, 20));
      }
      return {before, afterUrlChange, afterRestart:routing.stepRoadNode.name,
        oldEpoch:run.epoch, newEpoch:game.city.guestRun.epoch, newRun:game.city.guestRun.runId !== run.runId};
    })()`);
    assert.equal(pin.before, 'stepOrthogonalNode');
    assert.equal(pin.afterUrlChange, 'stepOrthogonalNode');
    assert.equal(pin.afterRestart, 'stepNode');
    assert.equal(pin.newEpoch, pin.oldEpoch + 1);
    assert(pin.newRun);
    await writeFile(resolve(output, 'run-pinning.json'), JSON.stringify(pin));
    console.log('Query change retained the active branch, R pinned the branch for the new run');
  }
} finally {
  ws.close();
}
