/**
 * Verificação 1:1 do material compartilhado do corpo do veículo (não faz parte do projeto).
 *
 * Confere que: (a) dois carros sem avaria compartilham o MESMO material; (b) ao avariar um
 * deles, ele ganha material próprio e o outro continua no compartilhado; (c) a cor/rugosidade
 * aplicadas batem com a fórmula original de dano, para a mesma faixa de hp.
 *
 * Uso: node verify-body-mat.cjs
 */
const { spawn } = require('child_process');
const http = require('http');

const GAME = 'http://localhost:4200/?perf';
const PORT = 9346;
const PROFILE = '/tmp/verify-body-mat';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function getJSON(path) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path }, (r) => {
      let d = '';
      r.on('data', (c) => (d += c));
      r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

const TEST = `(function(){
  var traffic = window.__nh.traffic;
  if (!traffic || !traffic.cars || traffic.cars.length < 3) return JSON.stringify({ erro: 'poucos carros de trafego' });
  var cars = traffic.cars;
  var out = {};

  // Só carros NUNCA avariados (sem material próprio) devem compartilhar o material.
  var frescos = cars.filter(function(v){ return !v.bodyMatOwn && v.body && v.body.material; });
  out.carrosIntactos = frescos.length;
  out.compartilhamAntes = frescos.length >= 2 ? (frescos[0].body.material === frescos[1].body.material) : 'poucos intactos';

  var a = frescos[0] || cars[0], b = frescos[1] || cars[1], c = frescos[2] || cars[2];
  out.usouIntactos = !!(frescos[0] && frescos[1]);

  // avaria só o 'a' (metade do maxHp)
  a.damage(a.maxHp * 0.5);
  out.aTemProprio = (a.body.material !== b.body.material);
  out.bContinuaCompartilhadoComC = (b.body.material === c.body.material);
  out.semVazamentoParaOsOutros = (b.body.material !== a.body.material);

  // confere a fórmula original de dano: t = clamp((0.8 - hpRatio) * 1.5, 0, 1)
  var hpRatio = a.hp / a.maxHp;
  var t = Math.min(Math.max((0.8 - hpRatio) * 1.5, 0), 1);
  out.hpAntes = +hpRatio.toFixed(3);
  var corEsperada = 1 - t * 0.8;
  out.hpRatio = +hpRatio.toFixed(3);
  out.corEsperada = +corEsperada.toFixed(4);
  out.corObtida = +a.body.material.color.r.toFixed(4);
  out.roughEsperada = +(0.35 + t * 0.6).toFixed(4);
  out.roughObtida = +a.body.material.roughness.toFixed(4);
  out.formulaOk = Math.abs(out.corEsperada - out.corObtida) < 0.001 && Math.abs(out.roughEsperada - out.roughObtida) < 0.001;

  // avaria o 'b' também: cada um passa a ter o seu, sem contaminar o outro
  b.damage(b.maxHp * 0.9);   // deixa 'b' visivelmente mais escuro e áspero que 'a'
  out.bTemProprio = (b.body.material !== a.body.material);
  out.cDiferenteDoA = (c.body.material !== a.body.material);
  out.corDoBMaisEscuraQueA = (b.body.material.color.r < a.body.material.color.r);
  return JSON.stringify(out);
})()`;

(async () => {
  const env = { ...process.env, __NV_PRIME_RENDER_OFFLOAD: '1', __VK_LAYER_NV_optimus: 'NVIDIA_only' };
  const chrome = spawn('google-chrome', [
    '--use-angle=vulkan', '--ignore-gpu-blocklist', '--headless=new', '--no-first-run',
    '--no-default-browser-check', '--window-size=1600,900',
    `--user-data-dir=${PROFILE}`, `--remote-debugging-port=${PORT}`, 'about:blank',
  ], { env, stdio: 'ignore' });

  let targets = null;
  for (let i = 0; i < 80; i++) {
    try { targets = await getJSON('/json/list'); if (targets && targets.length) break; } catch { /* subindo */ }
    await sleep(500);
  }
  if (!targets || !targets.length) { console.log('ERRO: sem alvo'); chrome.kill(); process.exit(1); }

  const page = targets.find((t) => t.type === 'page') || targets[0];
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  const send = (m, p) => new Promise((res) => { const mid = ++id; pending.set(mid, res); ws.send(JSON.stringify({ id: mid, method: m, params: p || {} })); });
  ws.onmessage = (evt) => { const msg = JSON.parse(evt.data); if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg.result); pending.delete(msg.id); } };
  await new Promise((r) => (ws.onopen = r));
  const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true }); return r && r.result ? r.result.value : undefined; };

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.navigate', { url: GAME });
  console.log('carregando (15s)...');
  await sleep(15000);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'w', code: 'KeyW', windowsVirtualKeyCode: 87, nativeVirtualKeyCode: 87 });
  await sleep(8000);

  const raw = await ev(TEST);
  let r = {};
  try { r = JSON.parse(raw); } catch { /* ignore */ }
  console.log('\n=== verificação do material do corpo ===');
  for (const [k, v] of Object.entries(r)) console.log(`  ${k.padEnd(30)} ${v}`);
  const ok =
    r.compartilhamAntes === true &&
    r.aTemProprio === true &&
    r.bTemProprio === true &&
    r.semVazamentoParaOsOutros === true &&
    r.formulaOk === true &&
    r.corDoBMaisEscuraQueA === true;
  console.log(`\nRESULTADO: ${ok ? 'PASSOU — copy-on-write e fórmula de dano preservados' : 'FALHOU — investigar'}`);
  console.log('(carros intactos compartilhando material: ' + r.carrosIntactos + ')');

  try { ws.close(); } catch {}
  chrome.kill();
  await sleep(400);
  process.exit(0);
})();
