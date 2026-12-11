import { connectViewer } from './viewer-actions.mjs';
const manual = process.env.FG_VIEWER_PLAY === '1';
const viewer = manual ? null : await connectViewer(process.env.FG_VIEWER_CDP_PORT, process.env.FG_VIEWER_URL);

async function clickGameControl(selector) {
  const point = await evaluate(
    "(() => {const r = document.querySelector(" + JSON.stringify(selector) + ").getBoundingClientRect();" +
    "return [(r.left + r.width / 2) / innerWidth, (r.top + r.height / 2) / innerHeight];})()",
  );
  await viewer.click(...point);
}

try {
  await call('Page.enable');
  await call('Network.enable');
  await call('Network.setBlockedURLs', { urls: ['https://*/*'] });
  await call('Page.navigate', { url: process.env.FG_TEST_URL });
  await ready('window.__nh?.gameState.loadingDone()');
  await evaluate(`(() => {
    Object.defineProperty(HTMLCanvasElement.prototype, 'requestPointerLock', {
      value: () => Promise.resolve(), configurable: true,
    });
    if (typeof globalThis.confirmStreetInteraction === 'function') return;
    if (typeof globalThis.streetAuthorityRecord !== 'function') throw Error('Trusted runtime binding is missing');
    const pending = new Map();
    let callId = 0;
    globalThis.confirmStreetInteraction = (runId, event) => new Promise((resolve, reject) => {
      const id = ++callId;
      pending.set(id, { resolve, reject });
      globalThis.streetAuthorityRecord(JSON.stringify({ callId: id, runId, event }));
    });
    globalThis.finishStreetAuthority = ([id, receipt]) => {
      const call = pending.get(id);
      pending.delete(id);
      if (receipt) call?.resolve(receipt);
      else call?.reject(new Error('The server rejected the action'));
    };
  })()`);
  const stage = await evaluate('Boolean(window.__nh.city.streetWorld)');
  assert.equal(stage, true, 'The active map must be Organic City');
  await evaluate(`(async () => {
    const g = window.__nh;
    await g.auth.login(${asJson(login.email)}, ${asJson(login.password)}).toPromise();
    await g.playerSync.hidratar();
  })()`);
  if (manual) {
    await new Promise(resolve => process.once('SIGINT', resolve));
    process.exit(0);
  }
  await viewer.ready();
  await clickGameControl('button.start-game-btn');
  await ready("window.__nh.runs.idAtual !== null && window.__nh.state === 'PLAYING' && window.__nh.gameState.loadingDone()");
  const prepared = await evaluate(`(() => {
    const g = window.__nh;
    g.stop();
    const owned = new Set(g.garage.storedCars().map(c => c.type));
    const cars = g.traffic.list().filter(c => c.alive && !c.isTrailer && !c.temporaryPolice && !owned.has(c.type)
        && Math.abs(c.roadY) < .7 && c.pos.distanceTo(g.player.pos) > 24);
    const target = cars.find(c => Math.abs(c.speed) < 2) ?? cars[0];
    if (!target) return { traffic: g.traffic.list().length };
    g.forceExitCar();
    const side = Math.abs(target.speed) < 2 ? 3.1 : 2.9;
    g.foot.person.position.set(target.pos.x + Math.cos(target.angle) * side, target.roadY,
      target.pos.y - Math.sin(target.angle) * side);
    g.foot.footVel.set(0,0);
    return { type:target.type, car:target.id, speed:target.speed };
  })()`);
  assert(prepared.car, JSON.stringify(prepared));
  await viewer.press('E');
  const jack = await evaluate(`(() => {
    const g = window.__nh;
    const selected = g.foot.jackingTarget;
    const target = selected?.id;
    const before = selected && [g.foot.jackingTimer, g.foot.footY, selected.roadY, selected.speed];
    for (let i = 0; i < 90 && g.foot.onFoot && g.state === 'PLAYING'; i++) g.foot.step(1/60);
    const after = selected && [g.foot.jackingTimer, g.foot.footY,
      Math.hypot(g.foot.person.position.x-selected.pos.x,g.foot.person.position.z-selected.pos.y),
      selected.alive,g.traffic.list().includes(selected),selected.isStored];
    return {target, completed: !g.foot.onFoot, id:g.player.id, state:g.state, before, after};
  })()`);
  assert.equal(jack.target, prepared.car, JSON.stringify({prepared,jack}));
  assert.equal(jack.completed, true, JSON.stringify({prepared,jack}));
  assert.equal(jack.id, prepared.car);
  await ready('window.__nh.getPlayerTheftReceipt()');
  await evaluate(`(() => {
    const g = window.__nh;
    const house = g.city.streetWorld.services.find(s => s.type === 'home');
    g.heat = 0;
    g.player.pos.set(house.x, house.z);
    g.player.roadY = 0;
    g.player.deckLevel = 0;
    g.player.speed = 0;
  })()`);
  await viewer.press('E');
  await ready("document.querySelector('app-garage-manager .btn.primary')");
  await clickGameControl('app-garage-manager .btn.primary');
  await ready(`window.__nh.garage.storedCars().some(car=>car.type===${asJson(prepared.type)})`);
  await viewer.press('F');
  await ready('window.__nh.collectibles.picking()');
  const trucks = await evaluate(
    "window.__nh.traffic.list().filter(v => v.alive && v.mesh?.visible && v.mesh.parent && " +
    "(v.type === 'truck' || v.type === 'semi') && (v.geoOpt.liveryId ?? -1) >= 0).map(v => v.id)",
  );
  assert(trucks.length, 'Expected a real truck in the game');
  let sticker;
  for (const id of trucks) {
    if (sticker) break;
    for (const angle of [0, 1.57, 3.14, 4.71]) {
      await evaluate(
        "(() => {const g = window.__nh; const camera = g.graphics.activeCamera;" +
        "const mesh = g.traffic.list().find(v => v.id === " + JSON.stringify(id) + ").mesh;" +
        "mesh.updateWorldMatrix(true,true); const point = mesh.getWorldPosition(mesh.position.clone()); point.y += 1.3;" +
        "camera.position.copy(point).add(point.clone().set(" + Math.cos(angle) * 8 + ", 6, " + Math.sin(angle) * 8 + "));" +
        "camera.lookAt(point); camera.updateMatrixWorld(true); g.graphics.render(0);})()",
      );
      if (!await evaluate("document.pointerLockElement === null")) await evaluate("document.exitPointerLock()");
      await viewer.click(0.5, 0.5);
      for (let attempt = 0; attempt < 5 && !sticker; attempt++) {
        sticker = await evaluate('Array.from(window.__nh.collectibles.collection().sticker)[0]');
        if (!sticker) await sleep(100);
      }
      if (sticker) break;
    }
  }
  assert(sticker, 'A mouse click in the player browser must collect an actual truck sticker');
  console.log(asJson({ runId:await evaluate('window.__nh.runs.idAtual'), car:prepared.type, sticker, inputs:await viewer.inputs(), organicCity:true }));
} finally {
  viewer?.close();
  socket.close();
}
