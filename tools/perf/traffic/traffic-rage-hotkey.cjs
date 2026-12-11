/**
 * Verifica o atalho de calibragem da raiva do trânsito (nao faz parte do projeto).
 *
 * Abre o jogo na URL dada, aperta `=` duas vezes (deveria SUBIR a raiva) e `0`
 * (deveria voltar para 1.00), lendo o valor efetivo via `TrafficService.rage(1)`
 * (1 / rage(1) = TRAFFIC_ROAD_RAGE em vigor).
 *
 * Uso: node tools/perf/traffic-rage-hotkey.cjs <url> <rotulo>
 *   node tools/perf/traffic-rage-hotkey.cjs http://localhost:4200/  "ng serve (dev)"
 *   node tools/perf/traffic-rage-hotkey.cjs http://localhost:4300/  "npm run test:prod"
 */
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');

const URL_ = process.argv[2] || 'http://localhost:4200/';
const LABEL = process.argv[3] || URL_;
const PORT = 9405;
const PROFILE = '/tmp/rage-hotkey-profile';
const OUT_DIR = path.join(__dirname, 'out');
const OUT = path.join(OUT_DIR, `traffic-rage-hotkey-${PORT}.json`);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function getJSON(path) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path }, (r) => {
      let d = ''; r.on('data', (c) => (d += c)); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

const READ = `(function(){
  var n = window.__nh;
  if (!n || !n.traffic) return 'sem __nh';
  var eff = 1 / n.traffic.rage(1);
  var stored = null;
  try { stored = window.localStorage.getItem('traffic.roadRage'); } catch (e) { stored = 'ERR'; }
  return JSON.stringify({ eff: +eff.toFixed(3), stored: stored, devTools: !!n.devTools });
})()`;

(async () => {
  const env = { ...process.env, __NV_PRIME_RENDER_OFFLOAD: '1', __VK_LAYER_NV_optimus: 'NVIDIA_only' };
  const chrome = spawn('google-chrome', [
    '--use-angle=vulkan', '--ignore-gpu-blocklist', '--headless=new', '--mute-audio',
    '--no-first-run', '--no-default-browser-check', '--window-size=1600,900',
    `--user-data-dir=${PROFILE}-${PORT}`, `--remote-debugging-port=${PORT}`, 'about:blank',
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

  const key = async (code, vk, k) => {
    // Cada aperto é um toque curto; o valor exato não importa, só o sentido (sobe/desce).
    await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: k, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
    await sleep(60);
    await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: k, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
    await sleep(120);
  };

  await send('Page.navigate', { url: URL_ });
  await sleep(8000);
  // entra no jogo (o atalho e global, mas o loop precisa estar rodando)
  for (const k of ['Enter', 'Space']) {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: k === 'Enter' ? 13 : 32 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: k === 'Enter' ? 13 : 32 });
    await sleep(400);
  }
  await sleep(2500);

  const steps = [];
  const snap = async (name) => {
    const raw = await evalJs(READ);
    let v = raw;
    try { v = JSON.parse(raw); } catch {}
    steps.push({ name, v });
    console.log(`  ${name.padEnd(34)} -> ${JSON.stringify(v)}`);
    return v;
  };

  console.log(`\n=== ${LABEL} (${URL_}) ===`);
  // 1) Joga fora a memória antiga e aperta `0`: com o atalho ATIVO, `0` devolve o valor
  //    escrito no `constants.ts` — que pode ser qualquer um enquanto você calibra.
  await evalJs("(function(){ try { localStorage.removeItem('traffic.roadRage'); } catch(e){} return 1; })()");
  await key('Digit0', 48, '0');
  await sleep(400);
  const fileValue = await snap('valor do arquivo (`0` = o que está no constants.ts)');

  // 2) `-` desce e `=` sobe. Sempre a partir daqui: se o arquivo já está no teto (5.0),
  //    testar `=` primeiro daria falso negativo (não dá para subir além do clamp).
  await key('Minus', 189, '-');
  await key('Minus', 189, '-');
  await sleep(600);
  const afterMinus = await snap('depois de `-` duas vezes');
  await key('Equal', 187, '=');
  await key('Equal', 187, '=');
  await sleep(600);
  const afterPlus = await snap('depois de `=` duas vezes');

  // 3) Memória gravada contra OUTRO valor de arquivo tem de ser descartada no boot:
  //    quem editou o `constants.ts` quer ver o valor NOVO, não o ajuste da sessão passada.
  await evalJs("(function(){ try { localStorage.setItem('traffic.roadRage', JSON.stringify({ v: 1.5, file: '1.00' })); } catch(e){} return 1; })()");
  await send('Page.reload');
  await sleep(7000);
  const afterReload = await snap('depois de recarregar com memória de arquivo ANTIGO');

  const isDev = typeof fileValue === 'object' && fileValue && fileValue.devTools === true;
  const down = typeof afterMinus === 'object' && typeof fileValue === 'object' && afterMinus.eff < fileValue.eff - 0.15;
  const up = typeof afterPlus === 'object' && typeof afterMinus === 'object' && afterPlus.eff > afterMinus.eff + 0.15;
  const memDiscarded = typeof afterReload === 'object' && afterReload && fileValue
    && Math.abs(afterReload.eff - fileValue.eff) < 0.001 && afterReload.stored == null;
  console.log(`\nVEREDITO (${LABEL}): devTools=${isDev} | '-' desceu: ${down ? 'SIM' : 'NAO'} | '=' subiu: ${up ? 'SIM' : 'NAO'} | memória de arquivo antigo descartada: ${memDiscarded ? 'SIM' : 'NAO'}`);
  console.log(`  expectativa: ${isDev
    ? 'atalho ATIVO (0 = valor do constants.ts, "-" desce, "=" sobe, memória obsoleta é jogada fora)'
    : 'atalho INERTE (o valor do arquivo nunca muda: sem "-", sem "=", sem memória)'}`);

  try { fs.mkdirSync(OUT_DIR, { recursive: true }); fs.writeFileSync(OUT, JSON.stringify({ url: URL_, label: LABEL, steps }, null, 0)); } catch {}
  try { ws.close(); } catch {}
  chrome.kill();
  await sleep(400);
  process.exit(0);
})();
