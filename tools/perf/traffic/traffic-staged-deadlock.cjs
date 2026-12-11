/**
 * Teste encenado: impasse DE VERDADE (nao faz parte do projeto).
 *
 * Poe dois carros frente a frente na mesma faixa, dentro do cruzamento — o caso
 * patologico que a rede de seguranca (relogio de impasse -> manobra de fuga) existe
 * para quebrar. Um ve o outro como "veiculo da frente": a corrente de legitimidade
 * nao termina em ninguem (ciclo), entao ela tem de estourar o teto e o impasse tem
 * de aparecer de novo.
 *
 * Uso: node tools/perf/traffic-staged-deadlock.cjs [segundos]
 */
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');

const GAME = 'http://localhost:4200/';
const RUN_S = Number(process.argv[2] || 40);
const PORT = 9385;
const PROFILE = '/tmp/staged-cycle-profile';
const OUT_DIR = path.join(__dirname, 'out');
const OUT = path.join(OUT_DIR, 'traffic-staged-deadlock.json');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function getJSON(path) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path }, (r) => {
      let d = ''; r.on('data', (c) => (d += c)); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

const STAGE = `(function(){
  var n = window.__nh, T = n.traffic, cars = T.list();
  var dirA = null, dirB = null;
  for (var i = 0; i < cars.length; i++) {
    var d = cars[i].dir;
    if (!dirA && d[0] === 1 && d[1] === 0) dirA = d;
    if (!dirB && d[0] === -1 && d[1] === 0) dirB = d;
  }
  if (!dirA || !dirB) return 'sem dirs canonicos';
  var sorted = cars.slice().sort(function(a,b){
    var da = (a.pos.x-n.player.pos.x)*(a.pos.x-n.player.pos.x)+(a.pos.y-n.player.pos.y)*(a.pos.y-n.player.pos.y);
    var db = (b.pos.x-n.player.pos.x)*(b.pos.x-n.player.pos.x)+(b.pos.y-n.player.pos.y)*(b.pos.y-n.player.pos.y);
    return db - da;
  });
  var A = sorted[0], B = sorted[1];
  var gi = Math.round(A.pos.x / 80), gj = Math.round(A.pos.y / 80);
  var nx = gi * 80, nz = gj * 80;
  var zone = nz - 3.45;              // laneOffset(dirA, 0) = (0, -3.45)
  function place(car, dir, off) {
    car.pos.set(nx + off, zone);
    car.vel.set(0,0); car.speed = 0;
    car.angle = Math.atan2(dir[0], dir[1]);
    car.dir = dir; car.lane = 0; car.node = { i: gi, j: gj };
    car.nextDir = null; car.turnActive = false; car.maneuverMode = 'none'; car.maneuverTimer = 0;
    car.claimKey = ''; car.stallT = 0; car.stopT = 0; car.jamT = 0;
    car.escapeCd = 2; car.laneCd = 0; car.boxT = 0;
    car.jamX = car.pos.x; car.jamZ = car.pos.y;
    car.legitDepth = 0; car.jamBlkId = '';
    car.lightKey = ''; car.lightDecided = false; car.lightGo = false;
    car.driver = 'nervous'; car.patience = 4.0;
    car.cruise = 14;
  }
  place(A, dirA, -11);   // cara para +x
  place(B, dirB, -5);    // cara para -x: ficam frente a frente, a 6 m
  window.__cycle = { a: A.id, b: B.id, nx: nx, nz: nz, zone: zone };
  return JSON.stringify(window.__cycle);
})()`;

const SAMPLE = `(function(){
  var n = window.__nh, c = window.__cycle, cars = n.traffic.list();
  function find(id){ for (var i=0;i<cars.length;i++) if (cars[i].id===id) return cars[i]; return null; }
  function dump(car){
    if (!car) return null;
    return { x:+car.pos.x.toFixed(1), sp:+car.speed.toFixed(2), m:car.maneuverMode, ta:car.turnActive?1:0,
      st:+car.stallT.toFixed(1), so:+car.stopT.toFixed(1), jt:+car.jamT.toFixed(1), ql:car.queueLegit?1:0,
      ld:+car.legitDepth, ec:+car.escapeCd.toFixed(1) };
  }
  return JSON.stringify({ t:+n.elapsed.toFixed(2), a: dump(find(c.a)), b: dump(find(c.b)) });
})()`;

(async () => {
  const env = { ...process.env, __NV_PRIME_RENDER_OFFLOAD: '1', __VK_LAYER_NV_optimus: 'NVIDIA_only' };
  const chrome = spawn('google-chrome', [
    '--use-angle=vulkan', '--ignore-gpu-blocklist', '--headless=new', '--mute-audio',
    '--no-first-run', '--no-default-browser-check', '--window-size=1600,900',
    `--user-data-dir=${PROFILE}`, `--remote-debugging-port=${PORT}`, 'about:blank',
  ], { env, stdio: 'ignore' });

  let targets = null;
  for (let i = 0; i < 80; i++) { try { targets = await getJSON('/json/list'); if (targets && targets.length) break; } catch {} await sleep(500); }
  if (!targets || !targets.length) { console.log('ERRO: sem alvo'); chrome.kill(); process.exit(1); }

  const wsUrl = targets.filter((t) => t.type === 'page')[0].webSocketDebuggerUrl;
  const ws = new WebSocket(wsUrl);
  const pending = new Map(); let id = 0;
  const send = (m, p) => new Promise((res) => { const mid = ++id; pending.set(mid, res); ws.send(JSON.stringify({ id: mid, method: m, params: p || {} })); });
  ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } };
  await new Promise((r) => (ws.onopen = r));
  await send('Page.enable'); await send('Runtime.enable');
  const evalJs = async (e) => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true }); if (r && r.exceptionDetails) return 'EXC ' + JSON.stringify(r.exceptionDetails).slice(0, 200); return r && r.result ? r.result.value : undefined; };

  await send('Page.navigate', { url: GAME });
  await sleep(7000);
  for (const key of ['Enter', 'Space']) {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key, windowsVirtualKeyCode: key === 'Enter' ? 13 : 32 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key, windowsVirtualKeyCode: key === 'Enter' ? 13 : 32 });
    await sleep(400);
  }
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 800, y: 450, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 800, y: 450, button: 'left', clickCount: 1 });
  await sleep(2500);

  await evalJs(`(function(){
    var n = window.__nh, p = n.player.pos, gi = Math.round(p.x/80), gj = Math.round(p.y/80), best = null;
    for (var di=-4; di<=4; di++) for (var dj=-4; dj<=4; dj++) {
      var cx = (gi+di)*80, cz = (gj+dj)*80;
      for (var k=0;k<4;k++){
        var lane=3.45, x, z, ang;
        if (k===0) { x=cx+25; z=cz+lane; ang=Math.PI/2; }
        else if (k===1) { x=cx+25; z=cz-lane; ang=Math.PI/2; }
        else if (k===2) { x=cx+lane; z=cz+25; ang=0; }
        else { x=cx-lane; z=cz+25; ang=0; }
        if (!n.city.isOnRoad(x,z)) continue;
        var d=(x-p.x)*(x-p.x)+(z-p.z)*(z-p.z);
        if (d < 240*240) continue;
        if (!best || d < best.d) best = {x:x,z:z,d:d,ang:ang};
      }
    }
    if (!best) return 'sem ponto';
    n.player.pos.set(best.x,best.z); n.player.angle = best.ang; n.player.vel.set(0,0); n.player.speed = 0;
    return 'ok';
  })()`);
  await evalJs("(function(){var n=window.__nh; n.qualityCooldown=9999; n.graphics.densityScale=0.55; return 1;})()");
  await evalJs(`window.__keep = setInterval(function(){ var n = window.__nh; if (!n) return; if (n.paused) n.paused = false; n.gameTime = 18.0; n.heat = 0; }, 200);`);
  await sleep(3000);

  const staged = await evalJs(STAGE);
  console.log('palco: ' + staged);
  if (typeof staged !== 'string' || staged.startsWith('EXC') || staged.startsWith('sem')) { chrome.kill(); process.exit(1); }

  const rows = [];
  for (let s = 0; s < RUN_S; s += 1) {
    await sleep(1000);
    const raw = await evalJs(SAMPLE);
    try { rows.push(JSON.parse(raw)); } catch (e) { console.log('amostra falhou: ' + String(raw).slice(0, 120)); }
  }

  console.log('\n  t     |  A: x      sp    manobra    jt   ql ld |  B: x      sp    manobra    jt   ql ld');
  for (let i = 0; i < rows.length; i += 2) {
    const r = rows[i];
    const a = r.a || { x: '-', sp: '-', m: 'SUMIU', jt: '-', ql: '-', ld: '-' };
    const b = r.b || { x: '-', sp: '-', m: 'SUMIU', jt: '-', ql: '-', ld: '-' };
    console.log(`  ${String(r.t).padEnd(6)} | ${String(a.x).padEnd(8)} ${String(a.sp).padEnd(5)} ${String(a.m).padEnd(10)} ${String(a.jt).padEnd(4)} ${String(a.ql).padEnd(2)} ${String(a.ld).padEnd(3)} | ${String(b.x).padEnd(8)} ${String(b.sp).padEnd(5)} ${String(b.m).padEnd(10)} ${String(b.jt).padEnd(4)} ${String(b.ql).padEnd(2)} ${String(b.ld).padEnd(3)}`);
  }
  const start = rows[0];
  const end = rows[rows.length - 1];
  const movedA = end.a && start.a && Math.abs(end.a.x - start.a.x) > 3;
  const movedB = end.b && start.b && Math.abs(end.b.x - start.b.x) > 3;
  const maneuver = rows.some(r => (r.a && r.a.m !== 'none') || (r.b && r.b.m !== 'none'));
  const freed = movedA || movedB || !(end.a && end.b);
  let when = null;
  for (const r of rows) {
    if ((r.a && start.a && Math.abs(r.a.x - start.a.x) > 3) || (r.b && start.b && Math.abs(r.b.x - start.b.x) > 3)) { when = r.t; break; }
  }
  console.log(`\nVEREDITO: ${freed ? 'IMPASSE QUEBRADO' : 'AINDA TRAVADOS'}${when ? ' em t=' + when + 's' : ''}${maneuver ? ' (com manobra de fuga)' : ' (sem manobra)'}`);
  fs.mkdirSync(OUT_DIR, { recursive: true }); fs.writeFileSync(OUT, JSON.stringify({ stage: staged, rows }, null, 0));
  console.log('salvo em ' + OUT);
  try { ws.close(); } catch {}
  chrome.kill();
  await sleep(400);
  process.exit(0);
})();
