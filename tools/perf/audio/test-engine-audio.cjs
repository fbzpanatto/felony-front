/**
 * A/B do motor do jogador — curva de nota, continuidade e resposta (não faz parte do projeto).
 *
 * Compara, sobre a MESMA trajetória de condução, o motor NOVO
 * (`src/app/models/engine-audio.ts`) com o motor ANTIGO transcrito verbatim do
 * commit 533e9c6 (`AudioService.update`) — inclusive o portão de atualização
 * (`rpmDelta > 0.015`) e os `setTargetAtTime` com τ de 0,06 s, que são parte do
 * defeito que se quer medir.
 *
 * O que se mede (a nota já com o amortecimento do AudioParam, que é o que chega
 * ao oscilador):
 *   - salto de nota dentro de um único quadro;
 *   - o mesmo salto **durante uma troca de marcha** — é o "som 1 → som 2";
 *   - profundidade da troca (a relação entre marchas real é ~1,2x–1,8x);
 *   - quadros em que o carro andou e o motor ficou no mesmo *estado* (alvo parado);
 *   - resposta ao acelerador com velocidade constante;
 *   - marcha lenta parada e blip de acelerador.
 *
 * Uso:
 *   npx esbuild src/app/models/engine-audio.ts --bundle --format=cjs --platform=node --outfile=tools/perf/engine-audio.cjs
 *   node tools/perf/test-engine-audio.cjs
 */
const EN = require('./engine-audio.cjs');

const DT = 1 / 60;
const FPS = 60;

// ---------------------------------------------------------------------------
// Motor ANTIGO — transcrição de `AudioService.update` em 533e9c6.
// base/span/rpm2 são os coeficientes de `f = base + gear*span + rpm*rpm2`;
// harm é o multiplicador do segundo oscilador; cut/gain são os intervalos do
// filtro e do ganho.
// ---------------------------------------------------------------------------
const LEGACY = {
  fuoco: { gears: 5, base: 90, span: 220, rpm2: 100, harm: 1.5, cut: [800, 4000], gain: [0.07, 0.14] },
  ronin: { gears: 6, base: 65, span: 160, rpm2: 80, harm: 2.0, cut: [600, 3000], gain: [0.06, 0.13] },
  shogun: { gears: 4, base: 70, span: 140, rpm2: 60, harm: 0.75, cut: [500, 2500], gain: [0.06, 0.12] },
  charger69: { gears: 3, base: 45, span: 90, rpm2: 40, harm: 1.33, cut: [300, 1500], gain: [0.08, 0.15] },
  tofu86: { gears: 5, base: 100, span: 300, rpm2: 150, harm: 1.5, cut: [1000, 5000], gain: [0.05, 0.10] },
  countach: { gears: 5, base: 110, span: 250, rpm2: 120, harm: 3.0, cut: [1200, 6000], gain: [0.06, 0.12] },
  dmc: { gears: 3, base: 60, span: 110, rpm2: 45, harm: 1.5, cut: [450, 2200], gain: [0.05, 0.10] },
  kaido: { gears: 6, base: 60, span: 150, rpm2: 70, harm: 1.5, cut: [700, 3500], gain: [0.06, 0.12] },
  esprit: { gears: 5, base: 60, span: 130, rpm2: 90, harm: 2.5, cut: [500, 4500], gain: [0.07, 0.12] },
  muscle: { gears: 5, base: 50, span: 110, rpm2: 50, harm: 1.25, cut: [400, 2000], gain: [0.07, 0.14] },
  interceptor: { gears: 5, base: 50, span: 110, rpm2: 50, harm: 1.25, cut: [400, 2000], gain: [0.07, 0.14] },
  moto: { gears: 6, base: 150, span: 400, rpm2: 300, harm: 2.0, cut: [2000, 8000], gain: [0.06, 0.10] },
  truck: { gears: 6, base: 30, span: 60, rpm2: 30, harm: 0.5, cut: [200, 800], gain: [0.09, 0.15] },
  bus: { gears: 6, base: 30, span: 60, rpm2: 30, harm: 0.5, cut: [200, 800], gain: [0.09, 0.15] },
  swat: { gears: 6, base: 30, span: 60, rpm2: 30, harm: 0.5, cut: [200, 800], gain: [0.09, 0.15] },
  hatch: { gears: 5, base: 70, span: 150, rpm2: 65, harm: 1.33, cut: [500, 2800], gain: [0.05, 0.10] },
};
const LEGACY_GENERIC = { gears: 4, base: 52, span: 130, rpm2: 55, harm: 0.5, harmOffset: 2, cut: [500, 2600], gain: [0.05, 0.11] };

const TAU_OLD = { f0: 0.06, cut: 0.1, gain: 0.1 };    // τ dos setTargetAtTime originais
const TAU_NEW = { f0: 0.012, cut: 0.02, gain: 0.025 }; // τ do serviço novo

const approach = (cur, target, tau, dt) => cur + (target - cur) * (1 - Math.exp(-dt / tau));
const med = (a) => (a.length ? a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)] : 0);
const cents = (a, b) => Math.abs(1200 * Math.log2(b / a));

// ---------------------------------------------------------------------------
// Trajetória: uma volta pelo circuito inteiro de estados de condução, sem
// nenhum degrau artificial de velocidade (o carro acelera, mantém, alivia e freia).
// ---------------------------------------------------------------------------
function trace(type) {
  const max = EN.maxSpeedOf(type);
  const aMax = 6 + max * 0.12;
  const out = [];
  let v = 0;
  // cada quadro sabe a que trecho pertence: as trocas de marcha são contadas só
  // na arrancada (a fundo, de 0 até a máxima), onde cada queda da nota é uma troca
  const push = (throttle, seg) => out.push({ speed: v, throttle, driving: true, seg });

  for (let i = 0; i < 1.5 * FPS; i++) push(0, 'lenta');              // parado na lenta
  for (let i = 0; i < 0.7 * FPS; i++) push(1, 'blip');               // blip parado
  for (let i = 0; i < 0.6 * FPS; i++) push(0, 'lenta');

  for (let i = 0; i < 14 * FPS; i++) {                               // a fundo
    v = Math.min(max, Math.max(0, v + (aMax * (1 - Math.pow(v / max, 2)) - 0.55) * DT));
    push(1, 'arrancada');
  }
  const vTop = v;
  for (let i = 0; i < 3 * FPS; i++) push(1, 'maxima');               // cruzeiro na máxima

  let throttle = 0;                                                  // alivia até 60% da máxima
  while (v > vTop * 0.6 && out.length < 60 * FPS) {
    if (v <= vTop * 0.62) throttle = 0.35;
    const a = throttle === 0 ? -0.55 : throttle * aMax * (1 - Math.pow(v / max, 2)) - 0.55;
    v = Math.max(0, v + a * DT);
    push(throttle, 'alivia');
  }
  for (let i = 0; i < 2 * FPS; i++) push(throttle, '60%');           // cruzeiro em 60%
  for (let i = 0; i < 3 * FPS; i++) { v = Math.max(0, v - 0.55 * DT); push(0, 'freio-motor'); }
  for (let i = 0; i < 3 * FPS; i++) { v = Math.max(0, v - 8 * DT); push(0, 'freio'); }
  for (let i = 0; i < 1.5 * FPS; i++) push(0, 'lenta');              // parado de novo
  return out;
}

// ---------------------------------------------------------------------------
// Motores
// ---------------------------------------------------------------------------
function makeOld(type) {
  return { p: { f0: 0, cut: 0, gain: 0 }, t: { f0: 0, cut: 0, gain: 0 }, lastRpm: -1, lastVType: '', lastDriving: false, first: true };
}

function stepOld(st, type, dt, speed, throttle, driving) {
  const L = LEGACY[type] || LEGACY_GENERIC;
  const rpm = Math.min(1, Math.abs(speed) / 60);
  const rpmDelta = Math.abs(rpm - st.lastRpm);
  // ---- o portão do código original: o motor só é reavaliado se algo "mudou o
  // suficiente" (0,9 m/s). Fora disso, ele fica no estado anterior. ----
  if (type !== st.lastVType || driving !== st.lastDriving || st.first || rpmDelta > 0.015) {
    const gear = (rpm * L.gears) % 1;
    const f = L.base + gear * L.span + rpm * L.rpm2;
    st.t.f0 = f;
    st.t.cut = L.cut[0] + rpm * L.cut[1];
    st.t.gain = driving ? L.gain[0] + rpm * L.gain[1] : 0;
    st.lastRpm = rpm;
    st.lastVType = type;
    st.lastDriving = driving;
    st.first = false;
  }
  st.p.f0 = approach(st.p.f0, st.t.f0, TAU_OLD.f0, dt);
  st.p.cut = approach(st.p.cut, st.t.cut, TAU_OLD.cut, dt);
  st.p.gain = approach(st.p.gain, st.t.gain, TAU_OLD.gain, dt);
  // marcha do dente-de-serra antigo (pode passar do fim: a normalização por 60 m/s
  // fixos não tem relação com a velocidade máxima do carro)
  return { f0: st.p.f0, cut: st.p.cut, gain: st.p.gain, target: st.t.f0, gear: Math.floor(rpm * L.gears) };
}

function makeNew(type) {
  return { voice: EN.voiceOf(type), max: EN.maxSpeedOf(type), out: EN.makeEngineSample(), p: { f0: 0, cut: 0, gain: 0 } };
}

function stepNew(st, dt, speed, throttle, driving) {
  const o = EN.sampleEngine(st.voice, st.max, dt, speed, throttle, driving, st.out);
  st.p.f0 = approach(st.p.f0, o.f0, TAU_NEW.f0, dt);
  st.p.cut = approach(st.p.cut, o.cutoff, TAU_NEW.cut, dt);
  st.p.gain = approach(st.p.gain, o.gain, TAU_NEW.gain, dt);
  return { f0: st.p.f0, cut: st.p.cut, gain: st.p.gain, target: o.f0, gear: o.gear };
}

const step = (which, st, type, dt, speed, throttle, driving) => (which === 'old'
  ? stepOld(st, type, dt, speed, throttle, driving)
  : stepNew(st, dt, speed, throttle, driving));
const makeState = (which, type) => (which === 'old' ? makeOld(type) : makeNew(type));

// ---------------------------------------------------------------------------
// Métricas
// ---------------------------------------------------------------------------
/**
 * Trocas de marcha na fase de aceleração (o carro ganhando velocidade): ali toda
 * queda da nota é uma troca, sem ambiguidade com o freio-motor. Devolve
 * profundidade (cents), duração (ms) e o maior salto de um único quadro.
 */
function shifts(samples, segs) {
  const out = [];
  let i = 1;
  while (i < samples.length) {
    if (segs[i] === 'arrancada' && samples[i].f0 < samples[i - 1].f0) {
      let j = i, last = samples[i].f0, deepest = last, peakStep = 0;
      while (j < samples.length && samples[j].f0 <= last * 1.000001) {
        peakStep = Math.max(peakStep, cents(samples[j - 1].f0, samples[j].f0));
        last = samples[j].f0;
        deepest = last;
        j++;
      }
      const depth = cents(samples[i - 1].f0, deepest);
      const ms = (j - i) * (1000 / 60);
      if (depth > 150 && ms < 900) out.push({ depth, ms, peakStep });
      i = j;
    } else i++;
  }
  return out;
}

function metrics(samples, speeds, segs) {
  // "andando" = acima de 1 m/s: a partida e o blip parado são medidos à parte,
  // porque são um regime diferente (e o antigo nem tinha blip).
  const WARM = 90;
  let maxJump = 0, maxJumpIdle = 0, nan = 0, frozenTarget = 0, moving = 0;
  for (let i = WARM; i < samples.length; i++) {
    const a = samples[i - 1], b = samples[i];
    if (!isFinite(b.f0) || !isFinite(b.cut) || !isFinite(b.gain)) { nan++; continue; }
    const c = cents(a.f0, b.f0);
    if (Math.abs(speeds[i]) > 1) maxJump = Math.max(maxJump, c);
    else maxJumpIdle = Math.max(maxJumpIdle, c);
    // o carro andou e o motor ficou no mesmo estado (alvo parado)
    if (Math.abs(speeds[i] - speeds[i - 1]) > 0.05) {
      moving++;
      if (Math.abs(b.target - a.target) < 1e-9) frozenTarget++;
    }
  }
  const sh = shifts(samples.slice(WARM), segs.slice(WARM));
  // eventos de marcha do próprio motor (não do detector de som): quantas trocas
  // o motor faz numa arrancada e até que marcha ele chega
  let gearChanges = 0, topGear = 0;
  for (let i = WARM + 1; i < samples.length; i++) {
    if (segs[i] !== 'arrancada') continue;
    if (samples[i].gear !== samples[i - 1].gear) gearChanges++;
    topGear = Math.max(topGear, samples[i].gear);
  }
  return {
    maxJump, maxJumpIdle, nan, shifts: sh, gearChanges, topGear,
    shiftDepth: med(sh.map((s) => s.depth)),
    shiftJump: sh.length ? Math.max(...sh.map((s) => s.peakStep)) : 0,
    frozenTargetRate: moving ? frozenTarget / moving : 0,
  };
}

function run(type, which) {
  const tr = trace(type);
  const st = makeState(which, type);
  // aquecimento: o AudioParam parte de 0 Hz e converge para o primeiro alvo. Esse
  // transiente de partida não é o que se quer comparar, então ele é descartado.
  for (let i = 0; i < 120; i++) step(which, st, type, DT, 0, 0, true);
  const samples = tr.map((f) => step(which, st, type, DT, f.speed, f.throttle, f.driving));
  return { samples, speeds: tr.map((f) => f.speed), segs: tr.map((f) => f.seg) };
}

/** Resposta ao acelerador com velocidade constante: aliviar o pé muda o som? */
function throttleResponse(type, which) {
  const max = EN.maxSpeedOf(type);
  const settle = (throttle) => {
    const st = makeState(which, type);
    let s = null;
    for (let i = 0; i < 3 * FPS; i++) s = step(which, st, type, DT, max * 0.6, throttle, true);
    return s;
  };
  const on = settle(1), off = settle(0);
  return { cut: on.cut ? (on.cut - off.cut) / on.cut : 0, gain: on.gain ? (on.gain - off.gain) / on.gain : 0 };
}

/** Marcha lenta: a nota varia com o carro parado? */
function idle(type, which, throttle) {
  const st = makeState(which, type);
  const vals = [];
  for (let i = 0; i < 2.5 * FPS; i++) {
    const s = step(which, st, type, DT, 0, throttle, true);
    if (i > FPS) vals.push(s.f0);
  }
  const m = vals.reduce((a, b) => a + b, 0) / vals.length;
  const sd = Math.sqrt(vals.reduce((a, b) => a + (b - m) ** 2, 0) / vals.length);
  return { mean: m, sd };
}

// ---------------------------------------------------------------------------
// Relatório
// ---------------------------------------------------------------------------
const TYPES = Object.keys(EN.ENGINE_VOICE_BY_TYPE);
const rows = TYPES.map((t) => {
  const ro = run(t, 'old'), rn = run(t, 'new');
  const o = metrics(ro.samples, ro.speeds, ro.segs), n = metrics(rn.samples, rn.speeds, rn.segs);
  return {
    t,
    old: { ...o, resp: throttleResponse(t, 'old'), idle: idle(t, 'old', 0) },
    new: { ...n, resp: throttleResponse(t, 'new'), idle: idle(t, 'new', 0), blip: idle(t, 'new', 1).mean },
  };
});
const avg = (which, f) => rows.reduce((a, r) => a + f(r[which]), 0) / rows.length;
const pc = (v) => (v * 100).toFixed(0) + '%';

console.log('=== motor do jogador: antigo (533e9c6) vs novo (models/engine-audio.ts) ===');
console.log('trajetória: 1,5s parado + blip + 14s a fundo + 3s na máxima + alivia até 60% + 2s em 60% + freio-motor + freio + parado\n');

console.log('A) o que se ouve — nota em cents\n');
console.log('carro'.padEnd(12) + 'salto máx/quadro: antigo'.padStart(25) + 'novo'.padStart(9) +
  '  salto NA TROCA: antigo'.padStart(25) + 'novo'.padStart(9) +
  '  queda de troca: antigo'.padStart(25) + 'novo'.padStart(9));
for (const r of rows) {
  console.log(
    r.t.padEnd(12) +
    r.old.maxJump.toFixed(0).padStart(25) + r.new.maxJump.toFixed(0).padStart(9) +
    r.old.shiftJump.toFixed(0).padStart(25) + r.new.shiftJump.toFixed(0).padStart(9) +
    r.old.shiftDepth.toFixed(0).padStart(25) + r.new.shiftDepth.toFixed(0).padStart(9)
  );
}

console.log('\nB) a caixa e a resposta (trocas contadas na arrancada)\n');
console.log('carro'.padEnd(12) + 'trocas: antigo'.padStart(16) + 'novo'.padStart(6) +
  '  duração da troca (ms): antigo'.padStart(32) + 'novo'.padStart(11) +
  '  estado parado andando: antigo'.padStart(31) + 'novo'.padStart(7));
for (const r of rows) {
  const dur = (sh) => (sh.length ? `${Math.round(Math.min(...sh.map((s) => s.ms)))}-${Math.round(Math.max(...sh.map((s) => s.ms)))}` : '-');
  console.log(
    r.t.padEnd(12) +
    `${r.old.gearChanges}/${EN.voiceOf(r.t).gears - 1}`.padStart(16) + String(r.new.gearChanges).padStart(6) +
    dur(r.old.shifts).padStart(32) + dur(r.new.shifts).padStart(11) +
    pc(r.old.frozenTargetRate).padStart(31) + pc(r.new.frozenTargetRate).padStart(7)
  );
}

console.log('\n--- aliviar o pé com velocidade constante (muda o som?) ---');

console.log('carro'.padEnd(12) + 'corte: antigo'.padStart(16) + 'novo'.padStart(9) + '   ganho: antigo'.padStart(16) + 'novo'.padStart(9));
for (const t of ['sedan', 'tofu86', 'ronin', 'charger69', 'fuoco', 'countach', 'hatch', 'truck', 'moto']) {
  const r = rows.find((x) => x.t === t);
  console.log(t.padEnd(12) +
    (r.old.resp.cut * 100).toFixed(1).padStart(15) + '%' + (r.new.resp.cut * 100).toFixed(1).padStart(8) + '%   ' +
    (r.old.resp.gain * 100).toFixed(1).padStart(15) + '%' + (r.new.resp.gain * 100).toFixed(1).padStart(8) + '%');
}

console.log('\n--- parado: marcha lenta e blip ---');
console.log('carro'.padEnd(12) + 'lenta antiga'.padStart(14) + 'var'.padStart(7) + '   lenta nova'.padStart(13) + 'var'.padStart(7) + '   nova com acelerador'.padStart(21));
for (const t of ['sedan', 'charger69', 'hatch', 'truck', 'moto', 'fuoco']) {
  const r = rows.find((x) => x.t === t);
  console.log(t.padEnd(12) +
    r.old.idle.mean.toFixed(1).padStart(14) + r.old.idle.sd.toFixed(2).padStart(7) +
    r.new.idle.mean.toFixed(1).padStart(13) + r.new.idle.sd.toFixed(2).padStart(7) +
    r.new.blip.toFixed(1).padStart(21));
}

console.log('\n--- resumo (média dos 25 carros) ---');
console.log(`salto máximo em um quadro (andando) . antigo ${avg('old', (x) => x.maxJump).toFixed(0).padStart(4)} cents | novo ${avg('new', (x) => x.maxJump).toFixed(0).padStart(4)} cents`);
console.log(`salto máximo em um quadro (parado) ... antigo ${avg('old', (x) => x.maxJumpIdle).toFixed(0).padStart(4)} cents | novo ${avg('new', (x) => x.maxJumpIdle).toFixed(0).padStart(4)} cents  (blip de acelerador, que o antigo não tinha)`);
console.log(`salto em um quadro dentro da troca ... antigo ${avg('old', (x) => x.shiftJump).toFixed(0).padStart(4)} cents | novo ${avg('new', (x) => x.shiftJump).toFixed(0).padStart(4)} cents`);
console.log(`profundidade da troca ................ antigo ${avg('old', (x) => x.shiftDepth).toFixed(0).padStart(4)} cents | novo ${avg('new', (x) => x.shiftDepth).toFixed(0).padStart(4)} cents`);
console.log(`trocas por arrancada ................. antigo ${avg('old', (x) => x.gearChanges).toFixed(1).padStart(4)}       | novo ${avg('new', (x) => x.gearChanges).toFixed(1).padStart(4)}  (formato antigo/possível: o antigo trocava menos do que a caixa tem)`);
console.log(`quadros com o motor no mesmo estado .. antigo ${pc(avg('old', (x) => x.frozenTargetRate)).padStart(4)}      | novo ${pc(avg('new', (x) => x.frozenTargetRate)).padStart(4)}`);
console.log(`resposta ao acelerador (corte) ....... antigo ${pc(avg('old', (x) => x.resp.cut)).padStart(4)}      | novo ${pc(avg('new', (x) => x.resp.cut)).padStart(4)}`);
console.log(`marcha lenta viva (desvio da nota) ... antigo ${avg('old', (x) => x.idle.sd).toFixed(2).padStart(4)} Hz   | novo ${avg('new', (x) => x.idle.sd).toFixed(2).padStart(4)} Hz`);
console.log(`NaN/infinitos ........................ ${rows.reduce((a, r) => a + r.old.nan + r.new.nan, 0)}`);

// ---------------------------------------------------------------------------
// Verificações
// ---------------------------------------------------------------------------
const checks = [
  ['nenhum NaN/infinito', rows.every((r) => r.old.nan === 0 && r.new.nan === 0)],
  ['novo: troca é um deslize, não um degrau (salto < 150 cents/quadro)', rows.every((r) => r.new.shiftJump < 150)],
  ['antigo: troca era um degrau audível (> 200 cents/quadro)', rows.every((r) => r.old.shiftJump > 200)],
  ['novo: o salto na troca é bem menor (cada carro < 60% do antigo)', rows.every((r) => r.new.shiftJump < r.old.shiftJump * 0.6)],
  ['novo: queda de troca é uma relação de marcha plausível (150–700 cents)', rows.every((r) => r.new.shiftDepth > 150 && r.new.shiftDepth < 700)],
  ['antigo: queda de troca era absurda (> 900 cents)', rows.every((r) => r.old.shiftDepth > 900)],
  ['novo: usa a caixa inteira (chega à última marcha)', rows.every((r) => r.new.topGear === EN.voiceOf(r.t).gears - 1)],
  ['antigo: na maioria dos carros não chegava à última marcha (>= 15/25)', rows.filter((r) => r.old.topGear < EN.voiceOf(r.t).gears - 1).length >= 15],
  ['novo: exatamente uma troca por relação de marcha na arrancada', rows.every((r) => r.new.gearChanges === EN.voiceOf(r.t).gears - 1)],
  ['antigo: trocava menos marchas do que a caixa tem (média < 75% do novo)', avg('old', (x) => x.gearChanges) < avg('new', (x) => x.gearChanges) * 0.75],
  ['novo: a troca leva a duração de uma troca real (>= 40 ms)', rows.every((r) => r.new.shifts.every((s) => s.ms >= 40))],
  ['novo: nunca fica no mesmo estado com o carro andando', rows.every((r) => r.new.frozenTargetRate === 0)],
  ['antigo: ficava no mesmo estado na maioria dos quadros (> 50%)', avg('old', (x) => x.frozenTargetRate) > 0.5],
  ['novo: aliviar o pé muda o som (corte cai > 5%)', rows.every((r) => r.new.resp.cut > 0.05)],
  ['antigo: aliviar o pé não mudava nada', rows.every((r) => r.old.resp.cut === 0)],
  ['novo: marcha lenta respira', rows.every((r) => r.new.idle.sd > 0.15)],
  ['antigo: marcha lenta era um tom morto', rows.every((r) => r.old.idle.sd < 0.01)],
  ['novo: acelerador parado levanta a rotação', rows.every((r) => r.new.blip > r.new.idle.mean * 1.15)],
];

console.log('\n--- verificações ---');
let ok = true;
for (const [name, pass] of checks) {
  if (!pass) ok = false;
  console.log(`  ${pass ? 'OK   ' : 'FALHA'} ${name}`);
}

const a1 = run('fuoco', 'new').samples.map((s) => s.f0.toFixed(6)).join(',');
const a2 = run('fuoco', 'new').samples.map((s) => s.f0.toFixed(6)).join(',');
if (a1 !== a2) { ok = false; console.log('  FALHA determinismo (duas execuções diferentes)'); }
else console.log('  OK    determinismo (duas execuções idênticas)');

const st = makeState('new', 'fuoco');
EN.sampleEngine(st.voice, st.max, DT, 10, 1, true, st.out);
const gc = global.gc || (() => {});
gc();
const before = process.memoryUsage().heapUsed;
for (let i = 0; i < 500000; i++) EN.sampleEngine(st.voice, st.max, DT, (i % 500) / 10, 1, true, st.out);
const raw = process.memoryUsage().heapUsed;
gc();
const perFrame = (process.memoryUsage().heapUsed - before) / 500000;
console.log(`        (heap cru antes do GC: ${((raw - before) / 500000).toFixed(2)} bytes/quadro — lixo coletável, não vazamento)`);
if (Math.abs(perFrame) >= 1) ok = false;
console.log(`  ${Math.abs(perFrame) < 1 ? 'OK   ' : 'FALHA'} sem alocação por quadro (${perFrame.toFixed(3)} bytes/quadro em 200k quadros)`);

console.log(`\nRESULTADO: ${ok ? 'PASSOU' : 'FALHOU'}`);
process.exit(ok ? 0 : 1);
