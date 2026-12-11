/**
 * Teste encenado: JOGADOR DENTRO DA CAIXA do cruzamento (nao faz parte do projeto).
 *
 * Reproduz a cena do print: o carro do jogador parado em cima da faixa de pedestres /
 * dentro do cruzamento, atrapalhando quem quer atravessar. Poe uma fila na via
 * perpendicular (caminhao heavy + carro) e um carro atras do jogador, com a raiva no
 * maximo, e mostra se alguem buzina / encosta / manobra.
 *
 * Uso: node tools/perf/traffic-staged-box-block.cjs [segundos] [raiva]
 */
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');

const GAME = 'http://localhost:4200/';
const RUN_S = Number(process.argv[2] || 60);
const RAGE = Number(process.argv[3] || 5);
const PORT = 9415;
const PROFILE = '/tmp/staged-box-profile';
const OUT_DIR = path.join(__dirname, 'out');
const OUT = path.join(OUT_DIR, 'traffic-staged-box-block.json');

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
  var dirX = null, dirZ = null;
  for (var i = 0; i < cars.length; i++) {
    var d = cars[i].dir;
    if (!dirX && d[0] === 1 && d[1] === 0) dirX = d;
    if (!dirZ && d[0] === 0 && d[1] === 1) dirZ = d;
  }
  if (!dirX || !dirZ) return 'sem dirs canonicos';
  var gi = Math.round(n.player.pos.x / 80) + 1, gj = Math.round(n.player.pos.y / 80);
  var nx = gi * 80, nz = gj * 80;
  // laneOffset(dirX,0) = (0,-3.45) | laneOffset(dirZ,0) = (+3.45,0)
  var zoneX = nz - 3.45, laneZ = nx + 3.45;
  var P = { x: nx + 2, z: zoneX };                 // JOGADOR: dentro da caixa
  var sorted = cars.slice().sort(function(a,b){
    var da=(a.pos.x-n.player.pos.x)*(a.pos.x-n.player.pos.x)+(a.pos.y-n.player.pos.y)*(a.pos.y-n.player.pos.y);
    var db=(b.pos.x-n.player.pos.x)*(b.pos.x-n.player.pos.x)+(b.pos.y-n.player.pos.y)*(b.pos.y-n.player.pos.y);
    return db-da;
  });
  var heavy=null, light=null, other=null;
  for (var i = 0; i < sorted.length; i++) {
    var c = sorted[i];
    if (!heavy && c.spec.cls === 'heavy') heavy = c;
    else if (!light && c.spec.cls === 'car') light = c;
    else if (!other && c.spec.cls === 'car' && c !== light) other = c;
  }
  if (!heavy) heavy = sorted[0];
  if (!light) light = sorted[1];
  if (!other) other = sorted[2];
  function place(car, x, z, dir) {
    car.pos.set(x, z);
    car.vel.set(0,0); car.speed = 0;
    car.angle = Math.atan2(dir[0], dir[1]);
    car.dir = dir; car.lane = 0; car.node = { i: gi, j: gj };
    car.nextDir = null; car.turnActive = false; car.maneuverMode = 'none'; car.maneuverTimer = 0;
    car.claimKey = ''; car.stallT = 0; car.stopT = 0; car.jamT = 0;
    car.escapeCd = 2; car.laneCd = 0; car.boxT = 0; car.blockedTime = 0;
    car.jamX = car.pos.x; car.jamZ = car.pos.y; car.legitDepth = 0; car.jamBlkId = '';
    car.lightKey = ''; car.lightDecided = false; car.lightGo = false;
    car.cruise = 14;
  }
  heavy.driver = 'hurried'; light.driver = 'hurried'; other.driver = 'hurried';
  place(heavy, laneZ, nz - 26, dirZ);   // via perpendicular: caminhao na fila
  place(light, laneZ, nz - 33, dirZ);   // via perpendicular: carro atras dele
  place(other, nx - 20, zoneX, dirX);   // mesma via do jogador, 22 m atras
  n.player.pos.set(P.x, P.z);
  n.player.angle = Math.atan2(1, 0);
  n.player.vel.set(0, 0); n.player.speed = 0;
  window.__st = { nx: nx, nz: nz, P: P, a: heavy.id, b: light.id, c: other.id,
    aCls: heavy.spec.cls, aType: heavy.type, aPat: heavy.patience,
    bPat: light.patience, cPat: other.patience };
  return JSON.stringify(window.__st);
})()`;

const SAMPLE = `(function(){
  var n = window.__nh, st = window.__st, cars = n.traffic.list();
  function find(id){ for (var i=0;i<cars.length;i++) if (cars[i].id===id) return cars[i]; return null; }
  function dump(car){
    if (!car) return null;
    return { x:+car.pos.x.toFixed(1), z:+car.pos.y.toFixed(1), sp:+car.speed.toFixed(2), m:car.maneuverMode,
      tn:+((car.node.i*80-car.pos.x)*car.dir[0]+(car.node.j*80-car.pos.y)*car.dir[1]).toFixed(1),
      st:+car.stallT.toFixed(1), so:+car.stopT.toFixed(1), jt:+car.jamT.toFixed(1),
      ql:car.queueLegit?1:0, bt:+(car.blockedTime||0).toFixed(1) };
  }
  var s = null;
  try { s = n.city.lightState(Math.round(st.nx/80), Math.round(st.nz/80), n.elapsed); } catch(e){}
  return JSON.stringify({ t:+n.elapsed.toFixed(1), ns: s?s.ns:'?', ew: s?s.ew:'?',
    rage:+(1/n.traffic.rage(1)).toFixed(2),
    p:{ x:+n.player.pos.x.toFixed(1), z:+n.player.pos.y.toFixed(1) },
    a: dump(find(st.a)), b: dump(find(st.b)), c: dump(find(st.c)) });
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
  await sleep(8000);
  for (const k of ['Enter', 'Space']) {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: k === 'Enter' ? 13 : 32 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: k === 'Enter' ? 13 : 32 });
    await sleep(400);
  }
  await sleep(2500);

  await evalJs("(function(){var n=window.__nh; n.qualityCooldown=9999; n.graphics.densityScale=0.55; return 1;})()");
  // Raiva pelo proprio atalho de dev (mesma via da tecla), so que em um passo so.
  console.log('raiva aplicada: ' + (await evalJs(`(function(){var n=window.__nh; n.setRoadRage(${RAGE}, false); return 1/n.traffic.rage(1);})()`)));
  // jogador ancorado dentro da caixa (ninguem o tira do palco)
  await evalJs(`window.__keep = setInterval(function(){ var n = window.__nh, st = window.__st; if (!n) return; if (n.paused) n.paused = false; n.gameTime = 18.0; n.heat = 0;
    if (st) { n.player.pos.set(st.P.x, st.P.z); n.player.vel.set(0,0); n.player.speed = 0; } }, 200);`);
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

  console.log('\n  t     sinal(ns/ew) raiva | CAMINHAO(via perpendicular): x,z      sp    manobra    tn    stall stop jam ql buzz | CARRO ATRAS(jogador): sp manobra stall stop jam ql');
  for (let i = 0; i < rows.length; i += 2) {
    const r = rows[i];
    const a = r.a, b = r.b, c = r.c;
    const f = (o) => o ? `${String(o.x).padEnd(6)},${String(o.z).padEnd(6)} ${String(o.sp).padEnd(5)} ${String(o.m).padEnd(10)} ${String(o.tn).padEnd(5)} ${String(o.st).padEnd(5)} ${String(o.so).padEnd(4)} ${String(o.jt).padEnd(3)} ${o.ql}  ${String(o.bt).padEnd(4)}` : 'SUMIU';
    const g = (o) => o ? `${String(o.sp).padEnd(5)} ${String(o.m).padEnd(10)} ${String(o.st).padEnd(5)} ${String(o.so).padEnd(4)} ${String(o.jt).padEnd(3)} ${o.ql}` : 'SUMIU';
    console.log(`  ${String(r.t).padEnd(6)} ${String(r.ns).padEnd(6)}/ ${String(r.ew).padEnd(5)} ${String(r.rage).padEnd(5)} | ${f(a)} | ${g(c)}`);
  }
  const green = rows.find(r => r.ew === 'green');
  const creep = rows.find(r => r.a && r.a.sp > 0.2);
  const man = rows.find(r => (r.a && r.a.m !== 'none') || (r.c && r.c.m !== 'none'));
  const honk = rows.find(r => (r.a && r.a.bt > 0.9) || (r.c && r.c.bt > 0.9));
  const fmt = (r, what) => r ? `${what} t=${r.t}${green ? ` (+${(r.t - green.t).toFixed(1)}s desde o verde do eixo perpendicular)` : ''}` : `${what}: NADA`;
  console.log(`\nraiva=${rows[rows.length-1].rage}× | eixo perpendicular verde em ${green ? 't=' + green.t : 'nao vi verde'}`);
  console.log('  ' + fmt(honk, 'buzina'));
  console.log('  ' + fmt(creep, 'encostou'));
  console.log('  ' + fmt(man, 'manobra'));
  fs.mkdirSync(OUT_DIR, { recursive: true }); fs.writeFileSync(OUT, JSON.stringify({ stage: JSON.parse(staged), rows }, null, 0));
  console.log('salvo em ' + OUT);
  try { ws.close(); } catch {}
  chrome.kill();
  await sleep(400);
  process.exit(0);
})();
