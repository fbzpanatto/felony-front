import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';

const [before, after, output] = process.argv.slice(2);
assert(before && after && output, 'Usage: legacy-control.mjs BEFORE_URL AFTER_URL OUTPUT_JSON');
const debugUrl = process.env.FG_DEBUG ?? 'http://127.0.0.1:9517';
const tabs = await fetch(debugUrl + '/json/list').then(response => response.json());
const socket = new WebSocket(tabs.find(tab => tab.type === 'page').webSocketDebuggerUrl);
await new Promise((done, fail) => { socket.onopen = done; socket.onerror = fail; });
const pending = new Map();
let messageId = 0;
socket.onmessage = ({ data }) => {
  const message = JSON.parse(data);
  const finish = pending.get(message.id);
  if (!finish) return;
  pending.delete(message.id);
  finish(message);
};
const call = async (method, params = {}) => {
  const id = ++messageId;
  const message = await new Promise((done, fail) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      fail(new Error(`CDP request timed out: ${method}`));
    }, 120000);
    pending.set(id, value => { clearTimeout(timer); done(value); });
    socket.send(JSON.stringify({ id, method, params }));
  });
  if (message.error) throw new Error(message.error.message);
  return message.result;
};
const evaluate = async expression => {
  const response = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description ?? response.exceptionDetails.text);
  return response.result.value;
};

async function controlledDrive() {
  const game = window.__nh;
  game.stop();
  const previousRandom = Math.random;
  const clock = performance.now.bind(performance);
  let seed = 1290381;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  Math.random = random;
  try {
    await game.startGame('', 0x2244cc);
    game.stop();
    if (game.state !== 'PLAYING' || game.onFoot || game.city.guestRun || game.traffic.routing.stepRoadNode.name !== 'stepNode') {
      throw new Error('Default Legacy vehicle run was not selected');
    }
    const player = game.player;
    const driving = game.driving;
    game.city.reset();
    player.pos.set(3.45, -18);
    game.city.streaming.ultimoX = player.pos.x;
    game.city.streaming.ultimoZ = player.pos.y;
    player.angle = 0;
    player.respawn();
    driving.reset();
    game.distance = 0;
    game.gameState.setKeyboardThrottle('linearity', 70);
    game.gameState.setKeyboardThrottle('saturation', 81);
    seed = 912082;
    const dt = 1 / 60;
    const trace = [];
    for (let tick = 0; tick < 690; tick++) {
      const stamp = clock();
      performance.now = () => stamp;
      try { game.city.update(player.pos.x, player.pos.y); } finally { delete performance.now; }
      Object.assign(game.bindings.keys, {
        KeyW: tick < 535, KeyA: tick >= 410 && tick < 440, KeyD: tick >= 440 && tick < 480,
        KeyS: tick >= 535 && tick < 660, Space: tick >= 410 && tick < 440, ShiftLeft: tick >= 120 && tick < 260,
      });
      driving.readInput(dt);
      driving.step(dt);
      trace.push([
        { ...driving.input }, driving.boost, driving.boosting, driving.boostExhausted,
        player.pos.toArray(), player.vel.toArray(), player.angle, player.speed, player.hp, player.roadY, player.onViaduct,
        game.city.isOnRoad(player.pos.x, player.pos.y), player.groundAt(player.pos.x, player.pos.y), game.distance,
        [...game.city.chunks.keys()].sort(),
      ]);
    }
    return trace;
  } finally {
    Math.random = previousRandom;
  }
}

async function collect(url) {
  await call('Page.navigate', { url });
  for (let attempt = 0; attempt < 150; attempt++) {
    if (await evaluate(`location.href === ${JSON.stringify(url)} && window.__nh?.gameState.loadingDone() === true`)) {
      return evaluate(`(${controlledDrive.toString()})()`);
    }
    await wait(400);
  }
  throw new Error(`Legacy app did not finish preload at ${url}`);
}

try {
  await call('Page.enable');
  await call('Runtime.enable');
  const left = await collect(before), right = await collect(after);
  for (let tick = 0; tick < left.length; tick++) assert.deepEqual(left[tick], right[tick], `Legacy vehicle at tick ${tick + 1}`);
  assert.equal(left.length, right.length);
  assert(left.at(-1)[13] - left[0][13] > 80);
  assert(left.some(frame => frame[2]));
  assert(left.some(frame => frame[0].handbrake));
  assert(left.some(frame => frame[14].length > 0));
  const bytes = JSON.stringify(left);
  await writeFile(output, `${JSON.stringify({ sha256: createHash('sha256').update(bytes).digest('hex'), samples: left }, null, 2)}\n`);
  console.log(`Exact default Legacy controls, player motion, ground, health and chunks over ${left.length} fixed ticks`);
} finally {
  socket.close();
}
