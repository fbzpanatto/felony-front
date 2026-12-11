/**
 * Teste encenado: jogador parado na frente da fila (nao faz parte do projeto).
 *
 * Reproduz a cena do print: o carro do JOGADOR parado na boca do cruzamento (primeiro da
 * fila) e um caminhao logo atras dele, com outro carro atras do caminhao. Mede o que a
 * fila faz: buzina (`blockedTime`), encosta/empurra (creep a 1.5 m/s) e manobra de fuga
 * (`k_step1`/`bulldozer`), alem do deslocamento do carro do jogador.
 *
 * Uso: node tools/perf/traffic-staged-player-block.cjs [segundos]
 */
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');

const GAME = 'http://localhost:4200/';
const RUN_S = Number(process.argv[2] || 50);
const PORT = 9395;
const PROFILE = '/tmp/staged-player-profile';
const OUT_DIR = path.join(__dirname, 'out');
const OUT = path.join(OUT_DIR, 'traffic-staged-player-block.json');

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
  var dir = null;
  for (var i = 0; i < cars.length; i++) { var d = cars[i].dir; if (d[0] === 1 && d[1] === 0) { dir = d; break; } }
  if (!dir) return 'sem dir canonico';
  // no' do cruzamento mais proximo do jogador, mas a uma quadra de distancia
  var gi = Math.round(n.player.pos.x / 80) + 1, gj = Math.round(n.player.pos.y / 80);
  var nx = gi * 80, nz = gj * 80, zone = nz - 3.45;      // laneOffset(dir, 0) = (0,-3.45)
  // jogador na linha de retencao (primeiro da fila), como no print
  n.player.pos.set(nx - 19, zone);
  n.player.angle = Math.atan2(1, 0);
  n.player.vel.set(0, 0); n.player.speed = 0;
  // atras dele: um caminhao (cls heavy) e um carro comum
  var heavy = null, light = null;
  var sorted = cars.slice().sort(function(a,b){
    var da = (a.pos.x-n.player.pos.x)*(a.pos.x-n.player.pos.x)+(a.pos.y-n.player.pos.y)*(a.pos.y-n.player.pos.y);
    var db = (b.pos.x-n.player.pos.x)*(b.pos.x-n.player.pos.x)+(b.pos.y-n.player.pos.y)*(b.pos.y-n.player.pos.y);
    return db - da;
  });
  for (var i = 0; i < sorted.length; i++) {
    var c = sorted[i];
    if (!heavy && c.spec.cls === 'heavy') heavy = c;
    else if (!light && c.spec.cls === 'car') light = c;
  }
  if (!heavy) heavy = sorted[0];
  if (!light) light = sorted[1];
  function place(car, off, dirC) {
    car.pos.set(nx + off, zone);
    car.vel.set(0,0); car.speed = 0;
    car.angle = Math.atan2(dirC[0], dirC[1]);
    car.dir = dirC; car.lane = 0; car.node = { i: gi, j: gj };
    car.nextDir = null; car.turnActive = false; car.maneuverMode = 'none'; car.maneuverTimer = 0;
    car.claimKey = ''; car.stallT = 0; car.stopT = 0; car.jamT = 0;
    car.escapeCd = 2; car.laneCd = 0; car.boxT = 0; car.blockedTime = 0;
    car.jamX = car.pos.x; car.jamZ = car.pos.y; car.legitDepth = 0; car.jamBlkId = '';
    car.lightKey = ''; car.lightDecided = false; car.lightGo = false;
    car.cruise = 14;
  }
  heavy.driver = 'hurried';         // buzina ligada (para o teste ficar visivel)
  place(heavy, -26, dir);
  place(light, -33, dir);
  window.__st = { pid: n.player.id, a: heavy.id, b: light.id, nx: nx, nz: nz,
                  p0x: n.player.pos.x, a0x: heavy.pos.x, b0x: light.pos.x,
                  aCls: heavy.spec.cls, aType: heavy.type, aPat: heavy.patience, aDriver: heavy.driver };
  return JSON.stringify(window.__st);
})()`;

const SAMPLE = `(function(){
  var n = window.__nh, st = window.__st, cars = n.traffic.list();
  function find(id){ for (var i=0;i<cars.length;i++) if (cars[i].id===id) return cars[i]; return null; }
  function dump(car){ if (!car) return null; return { x:+car.pos.x.toFixed(1), sp:+car.speed.toFixed(2), m:car.maneuverMode,
    st:+car.stallT.toFixed(1), so:+car.stopT.toFixed(1), jt:+car.jamT.toFixed(1), ql:car.queueLegit?1:0,
    bt:+(car.blockedTime||0).toFixed(1), ec:+car.escapeCd.toFixed(1) }; }
  var light = '?';
  try { var s = n.city.lightState(Math.round(st.nx/80), Math.round(st.nz/80), n.elapsed); light = s.ew; } catch(e){}
  return JSON.stringify({ t:+n.elapsed.toFixed(1), light: light,
    p:{ x:+n.player.pos.x.toFixed(1), sp:+n.player.speed.toFixed(2) },
    a: dump(find(st.a)), b: dump(find(st.b)) });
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

  await evalJs("(function(){var n=window.__nh; n.qualityCooldown=9999; n.graphics.densityScale=0.55; return 1;})()");
  // o jogador fica ANCORADO na linha (ninguem o empurra para fora do palco), mas o
  // trafego continua tentando: e' o comportamento que se quer medir.
  await evalJs(`window.__keep = setInterval(function(){ var n = window.__nh, st = window.__st; if (!n) return; if (n.paused) n.paused = false; n.gameTime = 18.0; n.heat = 0;
    if (st) { n.player.pos.set(st.nx - 19, st.nz - 3.45); n.player.vel.set(0,0); n.player.speed = 0; } }, 200);`);
  await sleep(3000);

  const staged = await evalJs(STAGE);
  console.log('palco: ' + staged);
  if (typeof staged !== 'string' || staged.startsWith('sem') || staged.startsWith('EXC')) { chrome.kill(); process.exit(1); }

  const rows = [];
  for (let s = 0; s < RUN_S; s += 1) {
    await sleep(1000);
    const raw = await evalJs(SAMPLE);
    try { rows.push(JSON.parse(raw)); } catch (e) { console.log('amostra falhou: ' + String(raw).slice(0, 120)); }
  }

  const st = JSON.parse(staged);
  console.log(`\ncaminhao: ${st.aType} (${st.aCls}) driver=${st.aDriver} patience=${st.aPat?.toFixed?.(1)} | jogador em x=${st.p0x.toFixed(1)}`);
  console.log('\n  t     sinal   | jogador x      sp | caminhao x     sp    manobra    stall stop jam ql buzz | carro x      sp    manobra    stall stop jam ql');
  for (const r of rows) {
    const a = r.a || { x: '-', sp: '-', m: 'SUMIU', st: '-', so: '-', jt: '-', ql: '-', bt: '-' };
    const b = r.b || { x: '-', sp: '-', m: 'SUMIU', st: '-', so: '-', jt: '-', ql: '-' };
    console.log(`  ${String(r.t).padEnd(6)} ${String(r.light).padEnd(7)} | ${String(r.p.x).padEnd(8)} ${String(r.p.sp).padEnd(4)} | ${String(a.x).padEnd(8)} ${String(a.sp).padEnd(5)} ${String(a.m).padEnd(10)} ${String(a.st).padEnd(5)} ${String(a.so).padEnd(4)} ${String(a.jt).padEnd(3)} ${String(a.ql).padEnd(2)} ${String(a.bt).padEnd(4)} | ${String(b.x).padEnd(8)} ${String(b.sp).padEnd(5)} ${String(b.m).padEnd(10)} ${String(b.st).padEnd(5)} ${String(b.so).padEnd(4)} ${String(b.jt).padEnd(3)} ${String(b.ql).padEnd(2)}`);
  }
  const last = rows[rows.length - 1];
  const pushed = last.p.x - st.p0x;
  const manA = rows.some(r => r.a && r.a.m !== 'none');
  const manB = rows.some(r => r.b && r.b.m !== 'none');
  const creep = rows.some(r => r.a && r.a.sp > 0.5 && r.a.sp < 4);
  const honk = rows.some(r => r.a && r.a.bt > 1);
  console.log(`\nVEREDITO: jogador deslocado ${pushed.toFixed(2)} m | buzina: ${honk ? 'SIM' : 'nao'} | caminhao encostou(creep): ${creep ? 'SIM' : 'nao'} | manobrou: ${manA ? 'CAMINHAO' : (manB ? 'CARRO DE TRAS' : 'ninguem')}`);
  fs.mkdirSync(OUT_DIR, { recursive: true }); fs.writeFileSync(OUT, JSON.stringify({ stage: st, rows, pushed, honk, creep, manA, manB }, null, 0));
  console.log('salvo em ' + OUT);
  try { ws.close(); } catch {}
  chrome.kill();
  await sleep(400);
  process.exit(0);
})();
