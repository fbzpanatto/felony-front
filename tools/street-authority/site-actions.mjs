import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const profile = process.env.FG_SITE_PROFILE;
const chrome = spawn('google-chrome', [
  '--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--window-size=920,680', '--force-device-scale-factor=0.75',
  '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0', '--user-data-dir=' + profile,
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1', 'about:blank',
], { stdio: 'ignore' });
let socket;
const errors = [];
const api = [];
const held = new Set();
let nextId = 0;
const pending = new Map();

async function wait(check, message, timeout = 60000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const value = await check();
    if (value) return value;
    await sleep(100);
  }
  throw Error(message);
}

function call(method, params = {}) {
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

async function observe(expression) {
  const result = await call('Runtime.evaluate', { expression, returnByValue: true });
  if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
  return result.result.value;
}

async function click(x, y) {
  await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  for (const type of ['mousePressed', 'mouseReleased']) {
    await call('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 });
    if (type === 'mousePressed') await sleep(50);
  }
}

async function button(selector) {
  const point = await wait(() => observe(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!element) return null;
    element.scrollIntoView({block:'nearest'});
    const r = element.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
    return r.width && r.height && element.contains(document.elementFromPoint(x,y)) ? [x,y] : null;
  })()`), 'Missing or covered ' + selector);
  await click(...point);
}

async function keys(desired) {
  const active = new Set(desired);
  for (const code of new Set([...held, ...active])) {
    if (active.has(code) === held.has(code)) continue;
    const key = code === 'Space' ? ' ' : code === 'ShiftLeft' ? 'Shift' : code.slice(-1).toLowerCase();
    const windowsVirtualKeyCode = code === 'Space' ? 32 : key === 'Shift' ? 16 : key.toUpperCase().charCodeAt(0);
    await call('Input.dispatchKeyEvent', { type: active.has(code) ? 'keyDown' : 'keyUp', key, code, windowsVirtualKeyCode });
    if (active.has(code)) held.add(code);
    else held.delete(code);
  }
}
async function press(letter) {
  await keys(['Key' + letter]);
  await sleep(100);
  await keys([]);
}

const waitFor = (expression, message, timeout) => wait(() => observe(expression), message, timeout);
const owned = 'g.garage.storedCars().map(v=>v.type)';
const candidates = `g.traffic.list().filter(v=>v.streetId && v.alive && !v.isStored && !v.isTrailer && !v.temporaryPolice && !v.instanceId
  && Math.abs(v.roadY) < 1 && !(${owned}).includes(v.type) && Math.abs(v.speed)<0.5)`;
async function navigateOnFoot(id) {
  await wait(async () => {
    const reading = await observe(`(()=>{const g=window.__nh, p=g.foot.person.position; if(g.gameState.isGameOver())return {gameOver:true};
      const car=g.traffic.list().find(v=>v.id===${JSON.stringify(id)}); if(!car) return null;
      const f=p.clone(); g.graphics.getFootMoveForward(f); const dx=car.pos.x-p.x,dz=car.pos.y-p.z;
      return {dist:Math.hypot(dx,dz),forward:dx*f.x+dz*f.z,right:-dx*f.z+dz*f.x};})()`);
    if (!reading) throw Error('Car disappeared while approaching');
    if (reading.gameOver) throw Error('The player was hit while approaching the car');
    if (reading.dist < 3.6) { await keys([]); return true; }
    const k = [];
    const max = Math.max(Math.abs(reading.forward), Math.abs(reading.right));
    if (Math.abs(reading.forward) >= max * 0.38) k.push(reading.forward > 0 ? 'KeyW' : 'KeyS');
    if (Math.abs(reading.right) >= max * 0.38) k.push(reading.right > 0 ? 'KeyD' : 'KeyA');
    if (reading.dist > 7) k.push('ShiftLeft');
    await keys(k);
    return false;
  }, 'Could not walk to car', 150000);
}

async function driveHome() {
  await wait(async () => {
    const p = await observe(`(()=>{const g=window.__nh, p=g.player,h=g.city.streetWorld.services.find(v=>v.type==='home');
      return {dist:Math.hypot(h.x-p.pos.x,h.z-p.pos.y),angle:Math.atan2(h.x-p.pos.x,h.z-p.pos.y)-p.angle,
              speed:p.speed,heat:g.heat,gameOver:g.gameState.isGameOver()};})()`);
    if (p.gameOver) throw Error('The player was caught on the way home');
    if (p.dist < 5.8) {
      await keys(p.speed > .4 ? ['Space'] : []);
      return Math.abs(p.speed) < 1.0 && p.heat === 0;
    }
    const angle = Math.atan2(Math.sin(p.angle), Math.cos(p.angle));
    const backwards = Math.abs(angle) > Math.PI/2;
    const steering = backwards ? -Math.sign(Math.sin(angle)) : Math.sign(Math.sin(angle));
    const desired = [];
    if (Math.abs(p.speed) < Math.min(5, Math.max(1, (p.dist-4)*0.65))) desired.push(backwards ? 'KeyS' : 'KeyW');
    else if (Math.abs(p.speed)>6) desired.push('Space');
    if (Math.abs(Math.sin(angle)) > .08) desired.push(steering>0 ? 'KeyA' : 'KeyD');
    await keys(desired);
    return false;
  }, 'Could not stop at home and lose heat', 210000);
  await keys([]);
}

async function collectSticker() {
  await press('F');
  await waitFor('window.__nh.collectibles.picking() && !document.pointerLockElement', 'Picker did not open');
  await wait(async () => {
    const points = await observe(`(()=>{const g=window.__nh,c=g.graphics.activeCamera,canvas=g.graphics.renderer.domElement,r=canvas.getBoundingClientRect();
      const out=[]; for(const v of g.traffic.list()){
        if(!v.alive || !v.mesh?.visible || !['truck','semi'].includes(v.type) || (v.geoOpt.liveryId??-1)<0)continue;
        for(const y of [1.3,2.1,0.8]){
          const p=v.mesh.getWorldPosition(v.mesh.position.clone()); p.y+=y;p.project(c);
          const x=r.left+(p.x+1)*r.width/2,py=r.top+(1-p.y)*r.height/2;
          if(Math.abs(p.x)<.97 && Math.abs(p.y)<.94 && p.z>=-1 && p.z<=1 && document.elementFromPoint(x,py)===canvas)out.push([x,py]);
        }
      }return out.slice(0,12);})()`);
    for (const point of points) {
      await click(...point);
      await sleep(200);
      if (await observe('window.__nh.collectibles.collection().sticker.size')) return true;
    }
    return false;
  }, 'No visible sticker persisted from a canvas click', 60000);
}

try {
  const port = await wait(async () => {
    if (chrome.exitCode !== null) throw Error('Local Chrome exited');
    return (await readFile(path.join(profile,'DevToolsActivePort'),'utf8').catch(() => '')).split('\n')[0];
  }, 'Chrome did not start');
  const pages = await fetch('http://127.0.0.1:'+port+'/json/list').then(r => r.json());
  socket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl);
  await once(socket,'open');
  socket.onmessage = ({data}) => {
    const msg = JSON.parse(data);
    if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails?.exception?.description?.slice(0,240));
    if (msg.method === 'Network.responseReceived' && msg.params.response.url.startsWith('http://localhost:5000/')) {
      api.push([new URL(msg.params.response.url).pathname,msg.params.response.status]);
    }
    const handler = pending.get(msg.id);
    if (!handler) return;
    pending.delete(msg.id);
    if (msg.error) handler.reject(Error(msg.error.message));
    else handler.resolve(msg.result);
  };
  await call('Runtime.enable');
  await call('Network.enable');
  await call('Network.setBlockedURLs',{ urls: ['https://*/*'] });
  await call('Page.navigate',{ url:'http://localhost:4200/' });
  await waitFor('window.__nh?.gameState.loadingDone()', 'Menu never became ready', 240000);
  await button('app-auth-panel .auth-link');
  for (const [selector,text] of [['input[type=text]','street_visitor'],['input[type=email]','street@example.test'],['input[type=password]','local-test-only-412!']]) {
    await button(selector);
    await call('Input.insertText',{ text });
  }
  await button('.auth-btn.entrar');
  const code = await wait(
    () => readFile(path.join(process.env.FG_SITE_MAIL, 'mail-code'), 'utf8').catch(() => ''),
    'No verification email reached the local SMTP server',
  );
  await button('input[autocomplete="one-time-code"]');
  await call('Input.insertText', { text: code });
  await button('.auth-btn.entrar');
  await waitFor("document.querySelector('.auth-btn.entrar')?.textContent.trim()==='ENTRAR'", 'Email confirmation failed');
  await button('input[type=password]');
  await call('Input.insertText', { text: 'local-test-only-412!' });
  await button('.auth-btn.entrar');
  await waitFor('window.__nh.auth.autenticado() && window.__nh.garage.storedCars().length', 'New account did not hydrate');
  assert.equal(await observe('typeof globalThis.streetAuthorityRecord'), 'undefined');
  assert.equal(await observe('typeof globalThis.confirmStreetInteraction'), 'undefined');
  await button('button.start-game-btn');
  await waitFor("window.__nh.runs.idAtual && window.__nh.state==='PLAYING' && window.__nh.gameState.loadingDone()", 'Street run did not start', 240000);
  assert.equal(await observe('Boolean(window.__nh.city.streetWorld)'),true);
  console.log('Ordinary browser registered player and started Organic City');
  const firstPositions = new Map();
  const movingCars = new Set();
  await wait(async () => {
    const visible = await observe(`window.__nh.traffic.list().filter(v=>v.streetId&&v.mesh?.visible)
      .map(v=>({id:v.streetId,x:v.pos.x,z:v.pos.y}))`);
    for (const car of visible) {
      const first = firstPositions.get(car.id);
      if (!first) firstPositions.set(car.id, car);
      else if (Math.hypot(car.x - first.x, car.z - first.z) > 1) movingCars.add(car.id);
    }
    return movingCars.size >= 2;
  }, 'Civilian traffic did not move after starting Organic City', 25000);
  await wait(() => api.some(([route,status]) => route.endsWith('/street') && status === 200),
    'Initial street progress was never accepted');
  console.log('Civilian traffic moved in the logged-in game');
  let target;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await waitFor(`(() => {const g=window.__nh,p=g.player.pos;
        return g.elapsed>0.3&&!g.traffic.list().some(c=>Math.abs(c.speed)>2.5&&c.pos.distanceTo(p)<13)})()`,
        'Moving traffic blocked the exit from the starter car', 30000);
      await press('E');
      if (await observe("!!document.querySelector('app-garage-manager .btn.secondary')")) {
        await button('app-garage-manager .btn.secondary');
      }
      await waitFor('window.__nh.onFoot','Could not exit starter car');
      target = await wait(() => observe(`(()=>{const g=window.__nh,h=g.city.streetWorld.services.find(v=>v.type==='home');
        const cars=${candidates}.sort((a,b)=>Math.hypot(a.pos.x-h.x,a.pos.y-h.z)-Math.hypot(b.pos.x-h.x,b.pos.y-h.z));
        const c=cars[0]; return c && Math.hypot(c.pos.x-h.x,c.pos.y-h.z)<65 ? {id:c.id,type:c.type}:null;})()`),
        'No eligible stopped car near home',120000);
      console.log('Walking to',target);
      await navigateOnFoot(target.id);
      await press('E');
      await waitFor(`!window.__nh.onFoot && window.__nh.player.id===${JSON.stringify(target.id)}`, 'The vehicle theft did not finish',30000);
      console.log('Car entered using E',target.type);
      await driveHome();
      break;
    } catch (error) {
      await keys([]);
      if (attempt === 2 || !await observe('window.__nh.gameState.isGameOver()')) throw error;
      console.log('Restarting after a normal game over:',error.message);
      await button('#gameover .go-btn.primary');
      await waitFor("window.__nh.runs.idAtual && window.__nh.state==='PLAYING' && !window.__nh.gameState.isGameOver() && window.__nh.gameState.loadingDone()",
        'Restart did not open a new Organic City run',120000);
    }
  }
  await press('E');
  await waitFor('!document.pointerLockElement', 'Camera did not release the mouse for the garage');
  await wait(async () => {
    if (await observe(`window.__nh.garage.storedCars().some(v=>v.type===${JSON.stringify(target.type)})
        || document.querySelector('app-garage-manager .btn.primary')?.disabled`)) return true;
    await button('app-garage-manager .btn.primary');
    await sleep(350);
    const error = await observe("document.querySelector('app-garage-manager [role=alert]')?.textContent");
    if (error) throw Error(error);
    return false;
  }, 'The garage button never entered the saving state', 15000);
  await waitFor(`window.__nh.garage.storedCars().some(v=>v.type===${JSON.stringify(target.type)})`, 'Garage did not persist the stolen car', 180000);
  assert.ok(api.some(([route,status]) => route === '/garage/vehicles' && status === 201));
  assert.ok(await observe(`(() => {
    const g = window.__nh;
    const registered = g.garage.storedCars().find(v => v.type === ${JSON.stringify(target.type)});
    return !g.onFoot && g.player.id === ${JSON.stringify(target.id)} && g.player.instanceId === registered?.id
      && g.garage.activeVehicleId() === registered?.id && g.player.mesh.visible;
  })()`), 'Registration must keep the driver in the same vehicle');
  console.log('Registered the vehicle and continued driving it');
  await collectSticker();
  const sticker = await observe('[...window.__nh.collectibles.collection().sticker][0]');
  assert.ok(sticker);
  await call('Page.reload',{ ignoreCache:true });
  await waitFor(`window.__nh?.auth.autenticado() && window.__nh.garage.storedCars().some(v=>v.type===${JSON.stringify(target.type)})
      && window.__nh.collectibles.collection().sticker.has(${JSON.stringify(sticker)})`, 'Garage or album missing after reload', 240000);
  console.log('Reload restored vehicle and sticker:',target.type,sticker);
} catch (e) {
  if (socket?.readyState===1) {
    console.error('Action requests:', api.filter(([route]) => !route.endsWith('/street')).slice(-15));
    console.error('Last UI:',await observe('document.body.innerText.slice(-1250)').catch(()=>null));
    console.error('Player:',await observe(`(()=>{const g=window.__nh;return g&&{state:g.state,foot:g.onFoot,heat:g.heat,p:[g.player?.pos.x,g.player?.pos.y],
      home:g.city.streetWorld?.services.find(s=>s.type==='home'),garageError:document.querySelector('app-garage-manager [role=alert]')?.textContent};})()`).catch(()=>null));
  }
  console.error('Recent API responses:',api.slice(-10),'Runtime errors:',errors.slice(-3));
  throw e;
} finally {
  socket?.close();
  chrome.kill('SIGTERM');
}
