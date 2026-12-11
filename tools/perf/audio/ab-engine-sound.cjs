/**
 * A/B do som do motor no jogo real, com gravação (não faz parte do projeto).
 *
 * Fase 1 ("novo"): o jogo como está — motor de `models/engine-audio.ts`, escrito
 * nas AudioParams a cada quadro.
 * Fase 2 ("antigo"): o jogo com o motor de 533e9c6 reinjetado em tempo de
 * execução (`AudioService.update` original transcrito aqui), escrevendo no MESMO
 * grafo — inclusive os τ originais de 0,06 s e a forma de onda quadrada do
 * segundo oscilador. O resto do serviço (sirene, pneu, nitro, música) é o mesmo
 * nas duas fases, então a diferença medida e gravada é só o motor.
 *
 * Em cada fase, dirigindo com o acelerador preso, o script:
 *   - intercepta cada `setTargetAtTime` do motor => a nota que o grafo recebe,
 *     quadro a quadro, com a velocidade do carro no mesmo instante;
 *   - mede o RMS real da saída (AnalyserNode no master) para comparar volume;
 *   - mede o custo de CPU de `AudioService.update` por quadro;
 *   - grava o áudio da fase em `tools/perf/out/` para escutar o antes e o depois.
 *
 * Uso: node tools/perf/ab-engine-sound.cjs [segundos-por-fase]
 */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');

const GAME = 'http://localhost:4200/';
const RUN = Number(process.argv[2] || 22);
const PORT = 9351;
const PROFILE = '/tmp/ab-engine-sound-profile';
const OUT = path.join(__dirname, 'out');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let d = '';
      r.on('data', (c) => (d += c));
      r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

// ---------------------------------------------------------------------------
// Código injetado na página
// ---------------------------------------------------------------------------
const SETUP = `(function(){
  var A = window.__nh && window.__nh.audio;
  if (!A || !A.ctx || !A.master) return 'sem AudioContext (o jogo precisa de uma tecla para criar o contexto)';
  A.musicGain.gain.value = 0;   // silencia a música: o A/B é do motor
  var labels = new Map();
  Object.keys(A).forEach(function(k){
    var n = A[k];
    if (!n || typeof n !== 'object') return;
    try {
      if (n.frequency instanceof AudioParam) labels.set(n.frequency, k + '.frequency');
      if (n.gain instanceof AudioParam) labels.set(n.gain, k + '.gain');
      if (n.detune instanceof AudioParam) labels.set(n.detune, k + '.detune');
      if (n.Q instanceof AudioParam) labels.set(n.Q, k + '.Q');
    } catch (e) {}
  });
  window.__ab = { labels: labels, rows: [], t0: performance.now(), on: false, legacy: false };

  // alvo atual de cada parâmetro do motor (o que o grafo recebeu por último)
  window.__ab.last = { f0: 0, cut: 0, gain: 0 };
  window.__ab.onlyLegacy = false;   // na fase antiga, só contam as escritas do motor antigo
  window.__ab.inLegacy = false;
  var orig = AudioParam.prototype.setTargetAtTime;
  AudioParam.prototype.setTargetAtTime = function (v, t, tau) {
    if (!window.__ab.onlyLegacy || window.__ab.inLegacy) {
      var l = window.__ab.labels.get(this);
      if (l === 'engA.frequency') window.__ab.last.f0 = v;
      else if (l === 'engFilter.frequency') window.__ab.last.cut = v;
      else if (l === 'engGain.gain') window.__ab.last.gain = v;
    }
    return orig.call(this, v, t, tau);
  };

  // amostragem na grade de quadros do jogo: é a mesma régua para as duas fases.
  // Quando o motor não escreve (o portão do código antigo), o alvo fica parado e
  // a amostra repete o valor — que é justamente o que se quer medir.
  (function amostra() {
    if (window.__ab.on) {
      var nh = window.__nh, pl = nh && nh.player;
      window.__ab.rows.push([performance.now(), pl ? Math.abs(pl.speed) : 0, nh && nh.input ? nh.input.throttle : 0, window.__ab.last.f0, window.__ab.last.cut, window.__ab.last.gain]);
    }
    requestAnimationFrame(amostra);
  })();

  // medidor de volume real da saída
  // o medidor escuta o BARRAMENTO DO MOTOR (engGain), não o master: assim sirene,
  // blip de caixa e cantada de pneu não entram na régua do motor
  var an = A.ctx.createAnalyser();
  an.fftSize = 2048;
  A.engGain.connect(an);
  window.__ab.rms = 0;          // média dos quadros com som
  window.__ab.rmsN = 0;
  window.__ab.peak = 0;
  var buf = new Float32Array(an.fftSize);
  setInterval(function () {
    if (!window.__ab.on) return;
    an.getFloatTimeDomainData(buf);
    var s = 0, pk = 0;
    for (var i = 0; i < buf.length; i++) { s += buf[i] * buf[i]; if (Math.abs(buf[i]) > pk) pk = Math.abs(buf[i]); }
    var r = Math.sqrt(s / buf.length);
    if (r > 0.002) { window.__ab.rms += r; window.__ab.rmsN++; }   // ignora silêncio
    window.__ab.peak = Math.max(window.__ab.peak, pk);
  }, 50);

  // custo de CPU de update() por quadro (mesma medição nas duas fases)
  window.__ab.cpu = function (n) {
    var st = { speed: 20, driving: true, copDist: 999, heat: 0, skid: false, boosting: false, vType: window.__nh.player.type, throttle: 1 };
    var t = performance.now();
    for (var i = 0; i < n; i++) A.update(1 / 60, st);
    return (performance.now() - t) / n;
  };

  // grava dois canais: a mixagem inteira (master) e SÓ o motor (engGain, já que
  // é ele que está em teste). O MediaRecorder é opus em webm; o harness converte.
  function gravar(node, chave) {
    var dest = A.ctx.createMediaStreamDestination();
    node.connect(dest);
    var rec = new MediaRecorder(dest.stream, { mimeType: 'audio/webm' });
    var chunks = [];
    rec.ondataavailable = function (e) { if (e.data.size) chunks.push(e.data); };
    rec.onstop = function () {
      var fr = new FileReader();
      fr.onload = function () { window.__ab[chave] = fr.result; };
      fr.readAsDataURL(new Blob(chunks, { type: 'audio/webm' }));
    };
    rec.start();
    return rec;
  }

  window.__ab.start = function (name) {
    window.__ab.rows = []; window.__ab.rms = 0; window.__ab.rmsN = 0; window.__ab.peak = 0; window.__ab.on = true; window.__ab.name = name;
    window.__ab.audio = null; window.__ab.audioMotor = null;
    try {
      window.__ab.mr = gravar(A.master, 'audio');
      window.__ab.mrMotor = gravar(A.engGain, 'audioMotor');
    } catch (e) { window.__ab.mr = null; }
    return 'gravando ' + name;
  };

  window.__ab.stop = function () {
    window.__ab.on = false;
    try { if (window.__ab.mr) window.__ab.mr.stop(); } catch (e) {}
    try { if (window.__ab.mrMotor) window.__ab.mrMotor.stop(); } catch (e) {}
    return { rows: window.__ab.rows.length, rms: window.__ab.rmsN ? window.__ab.rms / window.__ab.rmsN : 0, peak: window.__ab.peak, cpu: window.__ab.cpu(4000), audio: !!window.__ab.mr };
  };

  // Sonda de volume determinística: passa uma rampa de 0 a 40 m/s com o
  // acelerador preso pelas duas fases e mede o RMS da saída real. A rampa é
  // essencial para o motor antigo: parado em velocidade constante o portão dele
  // não reabre e o motor ficaria congelado num estado velho (foi medido antes).
  function umaRampa(gravarRampa) {
    return new Promise(function (res) {
      var orig = A.update;
      var t0 = performance.now();
      // carro fixo (sedan, o inicial): o jogador pode ter trocado de veículo
      // durante o trecho dirigido, e aí a régua compararia carros diferentes
      var st = { speed: 0, driving: true, copDist: 999, heat: 0, skid: false, boosting: false, vType: 'sedan', throttle: 1 };
      // rampa amarrada ao TEMPO (não ao número de quadros): a régua fica igual
      // mesmo quando o navegador entrega menos quadros por segundo
      A.update = function () { st.speed = Math.min(40, (performance.now() - t0) / 4000 * 40); orig.call(A, 1 / 60, st); };
      // o jogo só chama audio.update enquanto está dirigindo: em BUSTED/menu a
      // rampa ficaria muda, então o próprio probe alimenta o motor a 60 Hz
      var tick = setInterval(function () { A.update(1 / 60, st); }, 17);
      // a mesma rampa gravada nas duas fases = A/B de ouvido com estados idênticos
      var recRampa = gravarRampa ? gravar(A.engGain, 'rampaAudio') : null;
      var soma = 0, n = 0;
      var id = setInterval(function () {
        an.getFloatTimeDomainData(buf);
        var s = 0;
        for (var i = 0; i < buf.length; i++) s += buf[i] * buf[i];
        var r = Math.sqrt(s / buf.length);
        if (r > 0.002) { soma += r; n++; }
      }, 50);
      setTimeout(function () {
        clearInterval(id);
        clearInterval(tick);
        A.update = orig;
        if (recRampa) { try { recRampa.stop(); } catch (e) {} }
        res(n ? soma / n : 0);
      }, 4000);
    });
  }
  // três repetições: a rampa é estável, mas repetir custa pouco e dá uma mediana.
  // A primeira é gravada.
  window.__ab.level = function () {
    return Promise.all([umaRampa(true), umaRampa(false), umaRampa(false)]).then(function (v) {
      v.sort(function (a, b) { return a - b; });
      return { rms: v[1], amostras: v.map(function (x) { return +x.toFixed(4); }) };
    });
  };

  window.__ab.take = function () { return JSON.stringify(window.__ab.rows); };
  window.__ab.wav = function () { return window.__ab.audio || ''; };
  window.__ab.wavMotor = function () { return window.__ab.audioMotor || ''; };
  window.__ab.wavRampa = function () { return window.__ab.rampaAudio || ''; };
  return 'ok: ' + labels.size + ' params do motor';
})()`;

// Reinjeta o motor antigo (533e9c6) em cima do grafo atual. As escritas do motor
// novo continuam acontecendo, mas são reescritas logo depois no mesmo instante,
// então quem manda no AudioParam é a última (a antiga), como no jogo original.
const LEGACY = `(function(){
  var A = window.__nh.audio;
  if (!A || !A.engA) return 'sem motor';
  var TAB = {
    fuoco: { g: 5, b: 90, s: 220, r2: 100, h: 1.5, c0: 800, c1: 4000, g0: 0.07, g1: 0.14 },
    ronin: { g: 6, b: 65, s: 160, r2: 80, h: 2.0, c0: 600, c1: 3000, g0: 0.06, g1: 0.13 },
    shogun: { g: 4, b: 70, s: 140, r2: 60, h: 0.75, c0: 500, c1: 2500, g0: 0.06, g1: 0.12 },
    charger69: { g: 3, b: 45, s: 90, r2: 40, h: 1.33, c0: 300, c1: 1500, g0: 0.08, g1: 0.15 },
    tofu86: { g: 5, b: 100, s: 300, r2: 150, h: 1.5, c0: 1000, c1: 5000, g0: 0.05, g1: 0.10 },
    countach: { g: 5, b: 110, s: 250, r2: 120, h: 3.0, c0: 1200, c1: 6000, g0: 0.06, g1: 0.12 },
    dmc: { g: 3, b: 60, s: 110, r2: 45, h: 1.5, c0: 450, c1: 2200, g0: 0.05, g1: 0.10 },
    kaido: { g: 6, b: 60, s: 150, r2: 70, h: 1.5, c0: 700, c1: 3500, g0: 0.06, g1: 0.12 },
    esprit: { g: 5, b: 60, s: 130, r2: 90, h: 2.5, c0: 500, c1: 4500, g0: 0.07, g1: 0.12 },
    muscle: { g: 5, b: 50, s: 110, r2: 50, h: 1.25, c0: 400, c1: 2000, g0: 0.07, g1: 0.14 },
    interceptor: { g: 5, b: 50, s: 110, r2: 50, h: 1.25, c0: 400, c1: 2000, g0: 0.07, g1: 0.14 },
    moto: { g: 6, b: 150, s: 400, r2: 300, h: 2.0, c0: 2000, c1: 8000, g0: 0.06, g1: 0.10 },
    truck: { g: 6, b: 30, s: 60, r2: 30, h: 0.5, c0: 200, c1: 800, g0: 0.09, g1: 0.15 },
    bus: { g: 6, b: 30, s: 60, r2: 30, h: 0.5, c0: 200, c1: 800, g0: 0.09, g1: 0.15 },
    swat: { g: 6, b: 30, s: 60, r2: 30, h: 0.5, c0: 200, c1: 800, g0: 0.09, g1: 0.15 },
    hatch: { g: 5, b: 70, s: 150, r2: 65, h: 1.33, c0: 500, c1: 2800, g0: 0.05, g1: 0.10 }
  };
  var GEN = { g: 4, b: 52, s: 130, r2: 55, h: 0.5, ho: 2, c0: 500, c1: 2600, g0: 0.05, g1: 0.11 };

  // Repõe o grafo do motor antigo: dois osciladores, harmônico em unidade, sem
  // formante e sem indução. Precisa ser reafirmado a cada quadro porque uma troca
  // de veículo (seedEngineVoice) reescreveria esses valores com os do motor novo.
  function grafoAntigo() {
    A.engA.type = 'sawtooth';
    A.engB.type = 'square';
    A.engBGain.gain.value = 1;
    A.engCGain.gain.value = 0;
    A.engPeak.gain.value = 0;
    A.inductGain.gain.value = 0;
  }

  var lastRpm = -1, lastVType = '', lastDriving = false;
  var update = A.update.bind(A);
  A.update = function (dt, s) {
    window.__ab.inLegacy = false;
    update(dt, s);                       // motor novo escreve primeiro (e é sobreposto abaixo)
    window.__ab.inLegacy = true;
    grafoAntigo();
    var t = A.ctx.currentTime;
    var L = TAB[s.vType] || GEN;
    var rpm = Math.min(1, Math.abs(s.speed) / 60);
    var delta = Math.abs(rpm - lastRpm);
    if (s.vType !== lastVType || s.driving !== lastDriving || delta > 0.015) {
      var gear = (rpm * L.g) % 1;
      var f = L.b + gear * L.s + rpm * L.r2;
      A.engA.frequency.setTargetAtTime(f, t, 0.06);
      A.engB.frequency.setTargetAtTime(f * L.h + (L.ho || 0), t, 0.06);
      A.engFilter.frequency.setTargetAtTime(L.c0 + rpm * L.c1, t, 0.1);
      A.engGain.gain.setTargetAtTime(s.driving ? L.g0 + rpm * L.g1 : 0, t, 0.1);
      lastRpm = rpm; lastVType = s.vType; lastDriving = s.driving;
    }
    window.__ab.inLegacy = false;
  };
  window.__ab.onlyLegacy = true;
  window.__ab.legacy = true;
  return 'motor antigo reinjetado';
})()`;

// ---------------------------------------------------------------------------
(async () => {
  const env = { ...process.env, __NV_PRIME_RENDER_OFFLOAD: '1', __VK_LAYER_NV_optimus: 'NVIDIA_only' };
  const chrome = spawn('google-chrome', [
    '--use-angle=vulkan', '--ignore-gpu-blocklist', '--headless=new', '--no-first-run',
    '--no-default-browser-check', '--window-size=1600,900', '--autoplay-policy=no-user-gesture-required',
    `--user-data-dir=${PROFILE}`, `--remote-debugging-port=${PORT}`, 'about:blank',
  ], { env, stdio: 'ignore' });

  let targets = null;
  for (let i = 0; i < 80; i++) {
    try { targets = await getJSON('/json/list'); if (targets && targets.length) break; } catch (e) { /* subindo */ }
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
  const ev = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    return r && r.result ? r.result.value : undefined;
  };
  const key = (type) => send('Input.dispatchKeyEvent', { type, key: 'w', code: 'KeyW', windowsVirtualKeyCode: 87, nativeVirtualKeyCode: 87 });

  await send('Page.enable');
  await send('Runtime.enable');

  async function loadAndStart() {
    await send('Page.navigate', { url: GAME });
    console.log('  carregando (15s)...');
    await sleep(15000);
    const started = await ev("(function(){var b=document.querySelectorAll('button');for(var i=0;i<b.length;i++){var t=(b[i].textContent||'').toLowerCase();if(t.indexOf('jogar')>=0||t.indexOf('come')>=0||t.indexOf('iniciar')>=0){b[i].click();return 'clicou: '+t.slice(0,24);}}return 'nao achou botao';})()");
    await sleep(1500);
    // o jogo só cria o AudioContext na primeira tecla (KeyN não faz nada no jogo)
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'n', code: 'KeyN', windowsVirtualKeyCode: 78, nativeVirtualKeyCode: 78 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'n', code: 'KeyN', windowsVirtualKeyCode: 78, nativeVirtualKeyCode: 78 });
    await sleep(1200);
    return started;
  }

  async function phase(which) {
    const started = await loadAndStart();
    const setup = await ev(SETUP);
    if (which === 'old') console.log('  ', await ev(LEGACY));
    if (String(setup).indexOf('ok:') !== 0) { console.log('  ERRO no setup:', setup, '| entrada:', started); return null; }

    await ev(`window.__ab.start(${JSON.stringify(which)}); 'ok'`);
    await key('keyDown');
    await sleep(RUN * 1000);
    await key('keyUp');
    const res = await ev('JSON.stringify(window.__ab.stop())');
    await sleep(1200); // deixa o MediaRecorder fechar o arquivo
    const audio = await ev('window.__ab.wav()');
    const audioMotor = await ev('window.__ab.wavMotor()');
    const rows = JSON.parse(await ev('window.__ab.take()') || '[]');
    // régua de volume fora do trajeto: estado fixo por 4 s
    const lvl = await ev('window.__ab.level()');   // a expressão devolve uma Promise (awaitPromise)
    const level = lvl && typeof lvl.rms === 'number' ? lvl : { rms: 0 };
    await sleep(800);
    const audioRampa = await ev('window.__ab.wavRampa()');
    return { res: JSON.parse(res), rows, audio, audioMotor, audioRampa, level };
  }

  // ---------------------------------------------------------------------------
  // Métricas sobre a automação que chega ao grafo
  // ---------------------------------------------------------------------------
  const cents = (a, b) => Math.abs(1200 * Math.log2(b / a));
  const med = (a) => (a.length ? a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)] : 0);

  function analyze(rows) {
    const frames = rows.map(([t, speed, throttle, f0, cut, gain]) => ({ t, speed, throttle, f0, cut, gain }));
    let maxJump = 0, frozenTarget = 0, moving = 0;
    const descents = [];
    for (let i = 1; i < frames.length; i++) {
      const a = frames[i - 1], b = frames[i];
      // cents crus entre duas atualizações do motor: é a régua do teste Node
      // (60 fps), e as duas fases daqui rodam na MESMA taxa de quadros
      const c = cents(a.f0, b.f0);
      if (Math.max(a.speed, b.speed) > 1) maxJump = Math.max(maxJump, c);
      if (Math.abs(b.speed - a.speed) > 0.05) {
        moving++;
        if (Math.abs(b.f0 - a.f0) < 1e-9) frozenTarget++;
      }
      // quedas da nota enquanto o carro ganha velocidade = troca de marcha
      if (b.speed >= a.speed - 0.01 && b.f0 < a.f0) {
        let j = i, last = b.f0, deepest = last, peak = 0;
        while (j < frames.length && frames[j].f0 <= last * 1.000001) {
          peak = Math.max(peak, cents(frames[j - 1].f0, frames[j].f0));
          last = frames[j].f0;
          deepest = last;
          j++;
        }
        const depth = cents(a.f0, deepest);
        const ms = frames[j - 1].t - b.t;
        if (depth > 150 && ms < 900 && a.speed > 1) descents.push({ depth, ms, peak });
        i = j;
      }
    }
    return {
      frames: frames.length, maxJump, frozenRate: moving ? frozenTarget / moving : 0,
      shifts: descents.length, shiftDepth: med(descents.map((d) => d.depth)),
      shiftJump: descents.length ? Math.max(...descents.map((d) => d.peak)) : 0,
      shiftMs: med(descents.map((d) => d.ms)),
    };
  }

  console.log('\n=== A/B do motor no jogo real (headless Chrome, grafo de áudio de verdade) ===');
  console.log(`acelerador preso por ${RUN}s em cada fase, mesmo ponto de partida\n`);

  const novo = await phase('new');
  const antigo = await phase('old');
  if (!novo || !antigo) { chrome.kill(); process.exit(1); }

  const a = analyze(novo.rows), b = analyze(antigo.rows);
  const line = (n, x, y, unit) => console.log(`${n.padEnd(42)} antigo ${String(y).padStart(7)}${unit}   novo ${String(x).padStart(7)}${unit}`);

  console.log('\n--- o que o grafo recebeu (amostrado na grade de quadros do jogo) ---');
  line('salto de nota em um quadro (andando)', a.maxJump.toFixed(0), b.maxJump.toFixed(0), ' cents');
  line('salto de nota dentro de uma troca', a.shiftJump.toFixed(0), b.shiftJump.toFixed(0), ' cents');
  line('profundidade da troca', a.shiftDepth.toFixed(0), b.shiftDepth.toFixed(0), ' cents');
  line('duração da troca', a.shiftMs.toFixed(0), b.shiftMs.toFixed(0), ' ms');
  line('trocas na fase', a.shifts, b.shifts, '');
  line('quadros com a nota parada andando', (a.frozenRate * 100).toFixed(0) + '%', (b.frozenRate * 100).toFixed(0) + '%', '');
  line('quadros medidos (~60/s)', a.frames, b.frames, '');
  console.log('\n--- o que sai do alto-falante ---');
  line('volume na rampa 0→40 m/s (RMS)', novo.level.rms.toFixed(4), antigo.level.rms.toFixed(4), '');
  console.log(`${''.padEnd(42)} antigo   ${(antigo.level.amostras || []).join(' / ')}   novo   ${(novo.level.amostras || []).join(' / ')}`);
  line('volume do trecho dirigido (RMS) *', novo.res.rms.toFixed(4), antigo.res.rms.toFixed(4), '');
  line('pico do trecho *', novo.res.peak.toFixed(3), antigo.res.peak.toFixed(3), '');
  line('custo de update() por quadro', novo.res.cpu.toFixed(4), antigo.res.cpu.toFixed(4), ' ms');
  console.log(`\n(novo: vType=${novo.rows.length ? 'lido do jogo' : '?'}, ${novo.rows.length} escritas de motor | antigo: ${antigo.rows.length} escritas)`);

  try {
    fs.mkdirSync(OUT, { recursive: true });
    for (const [tag, ph] of [['novo', novo], ['antigo', antigo]]) {
      for (const [what, data] of [['mix', ph.audio], ['motor', ph.audioMotor], ['rampa', ph.audioRampa]]) {
        if (data && data.indexOf('base64,') > 0) {
          const buf = Buffer.from(data.split('base64,')[1], 'base64');
          const f = path.join(OUT, `motor-${tag}-${what}.webm`);
          fs.writeFileSync(f, buf);
          console.log(`gravado: ${path.relative(process.cwd(), f)} (${(buf.length / 1024).toFixed(0)} kB)`);
        }
      }
    }
  } catch (e) { console.log('gravacao falhou:', e.message); }

  const checks = [
    // o limite apertado (< 150 cents a 60 fps) é verificado no teste Node, com passo
    // fixo; aqui a taxa de quadros do navegador varia, então a régua é mais larga
    ['novo: a nota não é um degrau dentro da troca (< 300 cents/quadro)', a.shiftJump < 300],
    ['antigo: era um degrau (> 200 cents/quadro)', b.shiftJump > 200],
    ['novo: troca com profundidade de relação de marcha (150–700 cents)', a.shiftDepth > 150 && a.shiftDepth < 700],
    ['antigo: queda fora de qualquer relação de marcha (> 900 cents)', b.shiftDepth > 900],
    ['novo: a nota nunca fica parada com o carro andando', a.frozenRate === 0],
    ['antigo: ficava parada na maior parte do tempo (> 50%)', b.frozenRate > 0.5],
    ['volume na rampa comparável (diferença < 1,5x)', Math.max(novo.level.rms, antigo.level.rms) / Math.max(1e-6, Math.min(novo.level.rms, antigo.level.rms)) < 1.5],
    ['CPU de update() abaixo de 0,05 ms por quadro', novo.res.cpu < 0.05],
  ];
  console.log('\n--- verificações ---');
  let ok = true;
  for (const [n, pass] of checks) { if (!pass) ok = false; console.log(`  ${pass ? 'OK   ' : 'FALHA'} ${n}`); }
  console.log(`\nRESULTADO: ${ok ? 'PASSOU' : 'FALHOU'}`);

  try { ws.close(); } catch (e) {}
  chrome.kill();
  await sleep(400);
  process.exit(ok ? 0 : 1);
})();
