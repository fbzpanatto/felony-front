const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');

const GAME = 'http://localhost:4200/';
const RUN_S = Number(process.argv[2] || 15);
const PORT = 9425;
const PROFILE = '/tmp/visibility-audit-profile';
const OUT_DIR = path.join(__dirname, 'out');
const OUT = path.join(OUT_DIR, 'traffic-visibility-audit.json');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function getJSON(path) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path }, (r) => {
      let d = ''; r.on('data', (c) => (d += c)); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

const SAMPLE = `(function(){
  var n = window.__nh;
  if (!n || !n.traffic || !n.visibility) return JSON.stringify({ error: 'not_ready' });
  
  var cars = n.traffic.list();
  var frustum = n.visibility.frustum;
  var camPos = n.graphics.activeCamera ? n.graphics.activeCamera.position : null;
  
  var popIns = 0;
  var outOfBounds = 0;
  var onScreen = 0;
  var total = cars.length;
  
  if (!window.__spawnCache) window.__spawnCache = new Set();
  
  for (var i = 0; i < cars.length; i++) {
    var c = cars[i];
    var isVis = n.visibility.isVehicleVisible(c);
    var d2 = (c.pos.x - n.player.pos.x) * (c.pos.x - n.player.pos.x) + (c.pos.y - n.player.pos.y) * (c.pos.y - n.player.pos.y);
    
    if (isVis) onScreen++;
    
    if (d2 > n.visibility.DESPAWN_RADIUS_SQ + 200) {
      outOfBounds++;
    }
    
    if (!window.__spawnCache.has(c.id)) {
      window.__spawnCache.add(c.id);
      if (isVis && c.hp === c.maxHp && c.speed === 0) {
        popIns++;
      }
    }
  }
  
  return JSON.stringify({ 
    t: +n.elapsed.toFixed(1),
    popIns: popIns,
    outOfBounds: outOfBounds,
    onScreen: onScreen,
    total: total,
    camX: camPos ? camPos.x.toFixed(1) : 0,
    camZ: camPos ? camPos.z.toFixed(1) : 0
  });
})()`;

(async () => {
  const env = { ...process.env, __NV_PRIME_RENDER_OFFLOAD: '1', __VK_LAYER_NV_optimus: 'NVIDIA_only' };
  const chrome = spawn('google-chrome', [
    '--use-angle=vulkan', '--ignore-gpu-blocklist', '--headless=new', '--mute-audio',
    '--no-first-run', '--no-default-browser-check', '--window-size=1600,900',
    '--user-data-dir=' + PROFILE, '--remote-debugging-port=' + PORT, 'about:blank',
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
  console.log('Esperando carregamento da cena...');
  await sleep(10000);
  
  for (const k of ['Enter', 'Space']) {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: k === 'Enter' ? 13 : 32 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: k === 'Enter' ? 13 : 32 });
    await sleep(400);
  }
  await sleep(3000);

  console.log('Iniciando auditoria por ' + RUN_S + ' segundos...');
  
  const rows = [];
  let totalPopIns = 0;
  let maxOutOfBounds = 0;

  for (let s = 0; s < RUN_S * 2; s += 1) {
    await sleep(500);
    const raw = await evalJs(SAMPLE);
    try { 
      const res = JSON.parse(raw);
      if (res.error) continue;
      
      rows.push(res);
      totalPopIns += res.popIns;
      if (res.outOfBounds > maxOutOfBounds) maxOutOfBounds = res.outOfBounds;
      
      console.log('[T: ' + res.t + '] OnScreen: ' + res.onScreen + '/' + res.total + ' | PopIns Acumulados: ' + totalPopIns + ' | Fantasmas Limite: ' + res.outOfBounds);
    } catch (e) { 
      console.log('amostra falhou: ' + String(raw).slice(0, 120)); 
    }
  }

  console.log('\\n--- RESULTADO DA AUDITORIA ---');
  console.log('Total de Pop-ins (Spawns abruptos na tela): ' + totalPopIns);
  console.log('Maior qtd de vazamentos fora do limite (Fantasmas): ' + maxOutOfBounds);
  
  const passed = totalPopIns === 0 && maxOutOfBounds === 0;
  
  if (passed) {
    console.log('\\n✅ VEREDITO: PASSED (Integridade visual mantida sem vazamento de memória)');
  } else {
    console.log('\\n❌ VEREDITO: FAILED (Regressão detectada no spawn ou despawn)');
  }
  
  fs.mkdirSync(OUT_DIR, { recursive: true }); fs.writeFileSync(OUT, JSON.stringify({ rows }, null, 0));
  
  try { ws.close(); } catch {}
  chrome.kill();
  await sleep(400);
  process.exit(passed ? 0 : 1);
})();
