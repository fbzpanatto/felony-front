/**
 * Sonda de performance — dev-only, sem dependências (não importa Angular nem Three.js).
 *
 * Ela mede, por quadro, DUAS coisas diferentes — e confundir as duas foi um erro da v1:
 *   - `gap`: o intervalo entre o começo de um quadro e o começo do seguinte. É a cadência
 *     real, o que o jogador sente como fps e como engasgo;
 *   - `work`: quanto tempo o loop gastou trabalhando (do começo do callback até o fim do
 *     render). Se `work` cabe no orçamento mas `gap` não, o tempo está sendo gasto FORA do
 *     loop — pintura da página, layout do HUD, GC, escalonamento do navegador.
 *
 * Também mede: custo por sistema (`city.update`, `police.update`, `traffic.update`,
 * `gfx.render`, `post.scene`, `city.buildChunk`, `city.disposeChunk`), draw calls,
 * triângulos e quantas geometrias e texturas estão vivas.
 *
 * Como ligar, sem recompilar:
 *   1) abrir a página com `?perf` na URL; ou
 *   2) CONFIGURAÇÕES → PAINEL DE DESEMPENHO (fica salvo em `localStorage.perf`); ou
 *   3) no console: `perf.on()`.
 *
 * Como extrair os dados, no console:
 *   `perf.save()`    baixa um JSON com tudo o que foi coletado;
 *   `perf.dump()`    devolve o mesmo JSON sem baixar;
 *   `perf.clear()`   zera o histórico para começar outra medição;
 *   `perf.pixel(s)`  EXPERIMENTO: multiplica a resolução de render por `s` (ex.: 0.15)
 *                    para separar "custo de CPU/pipeline" de "custo de preencher pixels".
 *
 * Com a sonda desligada o custo é um teste booleano por ponto de medição. Ela nunca
 * lança: qualquer falha interna desliga a sonda em vez de derrubar o loop do jogo.
 */

export interface PerfRenderInfo {
  render: { calls: number; triangles: number };
  memory: { geometries: number; textures: number };
}

interface Sample {
  buf: Float32Array;
  n: number;
  i: number;
  count: number;
  sum: number;
  max: number;
}

/** Agregado de uma janela de relatório. */
interface WindowStat {
  t: number;
  frames: number;
  fps: number;
  gap: { p50: number; p95: number; p99: number; max: number };
  work: { avg: number; p95: number; max: number };
  jank16: number;
  jank33: number;
  jank50: number;
  calls: number;
  callsMax: number;
  tris: number;
  geo: number;
  tex: number;
  spans: Record<string, { n: number; total: number; avg: number; p95: number; max: number }>;
  env?: Record<string, unknown>;
}

/** Um quadro que perdeu o orçamento, com o detalhamento daquele quadro. */
interface SlowFrame {
  t: number;
  gap: number;
  work: number;
  calls: number;
  tris: number;
  geo: number;
  tex: number;
  spans: Record<string, number>;
  counts: Record<string, number>;
  env?: Record<string, unknown>;
}

const FRAME_CAP = 2048;
const SAMPLE_CAP = 512;
const REPORT_MS = 5000;
const OVERLAY_MS = 250;
const SLOW_MS = 16.7;
const HISTORY_CAP = 720;
const SLOW_CAP = 400;
const SCHEMA = 'game3d_v2.perf/4';

// Cadência (gap) e trabalho (work) têm buffers separados: são grandezas diferentes.
const gapBuf = new Float32Array(FRAME_CAP);
const workBuf = new Float32Array(FRAME_CAP);
let gapN = 0;
let gapI = 0;
let gapSum = 0;
let workN = 0;
let workI = 0;
let workSum = 0;
let workMax = 0;
let jank16 = 0;
let jank33 = 0;
let jank50 = 0;

let lastCadenceTs = 0;
let lastWorkTs = 0;
let lastWork = 0;
let lastOverlayTs = 0;
let lastReportTs = 0;

const samples = new Map<string, Sample>();

/** Soma das chamadas de cada sistema no quadro; zerada no início do próximo. */
const frameSpans = new Map<string, number>();
const frameCounts = new Map<string, number>();

// Últimas informações de renderer lidas, usadas ao registrar um quadro lento.
let lastCalls = 0;
let lastTris = 0;
let lastGeo = 0;
let lastTex = 0;

let callsSum = 0;
let callsMax = 0;
let triSum = 0;
let callFrames = 0;

// Baseline de memória no instante em que a sonda ligou: o delta é o que revela vazamento.
let memGeo = 0;
let memTex = 0;
let memGeo0 = -1;
let memTex0 = -1;

const startedAt = Date.now();
const history: WindowStat[] = [];
const slowFrames: SlowFrame[] = [];

let overlayEl: HTMLDivElement | null = null;
let enabled = detectEnabled();
let broken = false;

// Ganchos que o jogo registra (mantêm a sonda sem dependência de Three.js/Angular).
let sceneInfo: (() => Record<string, unknown>) | null = null;
let envInfo: (() => Record<string, unknown>) | null = null;
let pixelHook: ((scale: number) => void) | null = null;

// Roteiro padrão do experimento de resolução: normal → 15% → normal.
const DEFAULT_PHASES = [1, 0.15, 1];

// Roteiro automático do experimento de resolução (ver `perfPhases`).
let phaseSteps: number[] | null = null;
let phaseDurMs = 15000;
let phaseAt = 0;
let phaseI = 0;
let phaseAutoSave = true;

/** Registra um provedor de inventário da cena, chamado apenas no `perfDump`. */
export function perfRegisterSceneInfo(fn: () => Record<string, unknown>): void {
  sceneInfo = fn;
}

/**
 * Registra um provedor de estado do ambiente, chamado a cada janela e a cada quadro
 * lento. Contrato: tem de ser BARATO (leitura de propriedade, no máximo) — é ele que
 * flagra mudança de qualidade, sombra ligando/desligando e shader novo sendo compilado
 * no meio da partida, que é o suspeito dos stalls de 100 ms.
 */
export function perfRegisterEnvInfo(fn: () => Record<string, unknown>): void {
  envInfo = fn;
}

/**
 * Roteiro automático do experimento de resolução: rode `perf.phases()` e apenas jogue.
 * A cada `durMs` a resolução muda sozinha, seguindo `steps`, e cada janela do JSON sai
 * marcada pelo `env.pixelRatio` — assim a comparação não depende de acertar o momento de
 * digitar um comando no meio da partida. Ao terminar, salva o arquivo automaticamente.
 *
 * `steps` é a lista de multiplicadores (1 = normal). `null` encerra o roteiro.
 */
export function perfPhases(steps: number[] | null = null, durMs = 15000, autoSave = true): string {
  if (!steps) {
    phaseSteps = null;
    console.log('[perf] roteiro de fases encerrado');
    return 'encerrado';
  }
  if (!pixelHook) return 'sem gancho de resolução registrado';
  phaseSteps = steps.slice();
  phaseDurMs = durMs;
  phaseAutoSave = autoSave;
  phaseI = 0;
  phaseAt = performance.now();
  pixelHook(phaseSteps[0]);
  console.log(
    `[perf] fases ${phaseSteps.map((s) => `x${s}`).join(' → ')} a cada ${(durMs / 1000).toFixed(0)}s — pode jogar; ` +
    `ao terminar eu salvo o JSON sozinho`
  );
  return `fases ${phaseSteps.join(',')} @${durMs}ms`;
}

function advancePhase(now: number): void {
  if (!phaseSteps || !pixelHook) return;
  if (now - phaseAt < phaseDurMs) return;
  phaseAt = now;
  phaseI++;
  if (phaseI >= phaseSteps.length) {
    pixelHook(1);
    phaseSteps = null;
    console.log('[perf] roteiro de fases concluído');
    if (phaseAutoSave) perfSave();
    return;
  }
  pixelHook(phaseSteps[phaseI]);
  console.log(`[perf] fase ${phaseI + 1}/${phaseSteps.length}: resolução x${phaseSteps[phaseI]}`);
}

/** Registra o gancho que altera a resolução de render (experimento `perf.pixel`). */
export function perfRegisterPixelScale(fn: (scale: number) => void): void {
  pixelHook = fn;
}

function detectEnabled(): boolean {
  try {
    if (typeof window === 'undefined') return false;
    if (window.location.search.indexOf('perf') >= 0) return true;
    return window.localStorage.getItem('perf') === '1';
  } catch {
    return false;
  }
}

function safeEnv(): Record<string, unknown> {
  try {
    return envInfo ? envInfo() : {};
  } catch {
    return {};
  }
}

function percentile(buf: Float32Array, n: number, p: number): number {
  if (n <= 0) return 0;
  const arr = Array.from(buf.subarray(0, n)).sort((a, b) => a - b);
  return arr[Math.min(n - 1, Math.floor(n * p))];
}

function avgGapMs(): number {
  return gapN > 0 ? gapSum / gapN : 0;
}

function avgWorkMs(): number {
  return workN > 0 ? workSum / workN : 0;
}

function avgFps(): number {
  const avg = avgGapMs();
  return avg > 0 ? 1000 / avg : 0;
}

function avgCalls(): number {
  return callFrames > 0 ? Math.round(callsSum / callFrames) : 0;
}

function avgTri(): number {
  return callFrames > 0 ? Math.round(triSum / callFrames) : 0;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function signed(v: number): string {
  return v >= 0 ? `+${v}` : `${v}`;
}

function deltaGeo(): number {
  return memGeo0 < 0 ? 0 : memGeo - memGeo0;
}

function deltaTex(): number {
  return memTex0 < 0 ? 0 : memTex - memTex0;
}

/** Sonda ligada e saudável? */
export function perfIsOn(): boolean {
  return enabled && !broken;
}

/**
 * Abre uma medição. Devolve `0` quando a sonda está desligada, e `perfEnd` ignora esse
 * valor — é o que mantém os pontos de medição praticamente gratuitos em produção.
 */
export function perfBegin(): number {
  return enabled && !broken ? performance.now() : 0;
}

/** Fecha a medição aberta por `perfBegin` e acumula a amostra em `name`. */
export function perfEnd(name: string, t0: number): void {
  if (t0 === 0 || !enabled || broken) return;
  const ms = performance.now() - t0;

  let s = samples.get(name);
  if (!s) {
    s = { buf: new Float32Array(SAMPLE_CAP), n: 0, i: 0, count: 0, sum: 0, max: 0 };
    samples.set(name, s);
  }
  s.buf[s.i] = ms;
  s.i = (s.i + 1) % SAMPLE_CAP;
  if (s.n < SAMPLE_CAP) s.n++;
  s.count++;
  s.sum += ms;
  if (ms > s.max) s.max = ms;

  frameSpans.set(name, (frameSpans.get(name) ?? 0) + ms);
  frameCounts.set(name, (frameCounts.get(name) ?? 0) + 1);
}

/**
 * Início do quadro. Aqui medimos a CADÊNCIA: o intervalo desde o início do quadro
 * anterior. É esta a grandeza que decide se o jogador perdeu um quadro — e, antes de
 * limpar os acumuladores, é também o momento de registrar o detalhamento de um quadro
 * que estourou o orçamento (os spans ainda são os do quadro recém-terminado).
 */
export function perfFrameStart(): void {
  if (!enabled || broken) return;
  const now = performance.now();

  if (lastCadenceTs > 0) {
    const gap = now - lastCadenceTs;
    gapBuf[gapI] = gap;
    gapI = (gapI + 1) % FRAME_CAP;
    if (gapN < FRAME_CAP) gapN++;
    gapSum += gap;

    if (gap > SLOW_MS) {
      jank16++;
      if (gap > 33.3) jank33++;
      if (gap > 50) jank50++;
      captureSlowFrame(gap);
    }
  }

  frameSpans.clear();
  frameCounts.clear();
  lastCadenceTs = now;
  lastWorkTs = now;
}

/**
 * Fim do quadro, depois do render. Aqui medimos o TRABALHO: quanto durou o callback do
 * loop. Comparar `work` com `gap` é o que separa "o jogo é pesado" de "o tempo vai embora
 * fora do jogo" (pintura da página, layout do HUD, GC, escalonamento do navegador).
 */
export function perfFrameEnd(info: PerfRenderInfo | null): void {
  if (!enabled || broken) return;
  const now = performance.now();

  if (lastWorkTs > 0) {
    const work = now - lastWorkTs;
    lastWork = work;
    workBuf[workI] = work;
    workI = (workI + 1) % FRAME_CAP;
    if (workN < FRAME_CAP) workN++;
    workSum += work;
    if (work > workMax) workMax = work;
  }

  if (info) {
    lastCalls = info.render.calls;
    lastTris = info.render.triangles;
    callsSum += info.render.calls;
    triSum += info.render.triangles;
    if (info.render.calls > callsMax) callsMax = info.render.calls;
    memGeo = info.memory.geometries;
    memTex = info.memory.textures;
    lastGeo = memGeo;
    lastTex = memTex;
    if (memGeo0 < 0) {
      memGeo0 = memGeo;
      memTex0 = memTex;
    }
    callFrames++;
  }

  advancePhase(now);

  if (now - lastOverlayTs >= OVERLAY_MS) {
    lastOverlayTs = now;
    if (!overlayEl) ensureOverlay();
    drawOverlay();
  }

  if (now - lastReportTs >= REPORT_MS) {
    lastReportTs = now;
    perfReport();
  }
}

/**
 * Guarda o detalhamento de um quadro que estourou o orçamento: o custo de cada sistema
 * NAQUELE quadro — que é o que a média da janela esconde.
 */
function captureSlowFrame(gap: number): void {
  try {
    const roundedGap = round2(gap);
    if (slowFrames.length >= SLOW_CAP && roundedGap <= slowFrames[slowFrames.length - 1].gap) return;
    const insertAt = slowFrames.findIndex(frame => frame.gap < roundedGap);
    const spans: Record<string, number> = {};
    for (const [k, v] of frameSpans) spans[k] = round2(v);
    const counts: Record<string, number> = {};
    for (const [k, v] of frameCounts) counts[k] = v;

    slowFrames.splice(insertAt < 0 ? slowFrames.length : insertAt, 0, {
      // Mesmo relógio da baseline (`Date.now`), para o instante fazer sentido no JSON.
      t: round2((Date.now() - startedAt) / 1000),
      gap: roundedGap,
      work: round2(lastWork),
      calls: lastCalls,
      tris: lastTris,
      geo: lastGeo,
      tex: lastTex,
      spans,
      counts,
      env: safeEnv(),
    });
    if (slowFrames.length > SLOW_CAP) slowFrames.pop();
  } catch {
    // Diagnóstico é acessório: não pode derrubar o loop.
  }
}

/** Despeja o resumo da janela no console, arquiva no histórico e reinicia a janela. */
export function perfReport(): void {
  if (!enabled || broken) return;
  try {
    const spans: WindowStat['spans'] = {};
    const rows: { sistema: string; n: number; 'media ms': number; 'p95 ms': number; 'max ms': number }[] = [];
    for (const [name, s] of samples) {
      const avg = s.count > 0 ? s.sum / s.count : 0;
      const p95 = percentile(s.buf, s.n, 0.95);
      spans[name] = { n: s.count, total: round2(s.sum), avg: round2(avg), p95: round2(p95), max: round2(s.max) };
      rows.push({
        sistema: name,
        n: s.count,
        'media ms': round2(avg),
        'p95 ms': round2(p95),
        'max ms': round2(s.max),
      });
    }

    console.log(
      `[perf] fps ${avgFps().toFixed(1)} (gap p95 ${percentile(gapBuf, gapN, 0.95).toFixed(1)}ms) | ` +
      `work med ${avgWorkMs().toFixed(1)}ms p95 ${percentile(workBuf, workN, 0.95).toFixed(1)}ms | ` +
      `lentos >16ms ${jank16} >33ms ${jank33} >50ms ${jank50} | ` +
      `draws ${avgCalls()} (max ${callsMax}) | tris ${avgTri()} | ` +
      `geo ${memGeo} (${signed(deltaGeo())}) | tex ${memTex} (${signed(deltaTex())})`
    );
    if (rows.length > 0) console.table(rows);

    if (gapN > 0) {
      history.push({
        t: round2((Date.now() - startedAt) / 1000),
        frames: gapN,
        fps: round2(avgFps()),
        gap: {
          p50: round2(percentile(gapBuf, gapN, 0.5)),
          p95: round2(percentile(gapBuf, gapN, 0.95)),
          p99: round2(percentile(gapBuf, gapN, 0.99)),
          max: round2(percentile(gapBuf, gapN, 1)),
        },
        work: {
          avg: round2(avgWorkMs()),
          p95: round2(percentile(workBuf, workN, 0.95)),
          max: round2(workMax),
        },
        jank16,
        jank33,
        jank50,
        calls: avgCalls(),
        callsMax,
        tris: avgTri(),
        geo: memGeo,
        tex: memTex,
        spans,
        env: safeEnv(),
      });
      if (history.length > HISTORY_CAP) history.shift();
    }

    resetWindow();
  } catch (e) {
    broken = true;
    console.warn('[perf] sonda desligada por erro interno', e);
  }
}

/** Monta o JSON com tudo o que foi coletado (evolução por janela + quadros lentos). */
export function perfDump(): string {
  let scene: Record<string, unknown> = {};
  try {
    if (sceneInfo) scene = sceneInfo();
  } catch {
    scene = { error: 'sceneInfo falhou' };
  }

  const meta = {
    schema: SCHEMA,
    startedAt: new Date(startedAt).toISOString(),
    savedAt: new Date().toISOString(),
    durationSec: round2((Date.now() - startedAt) / 1000),
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
    viewport: typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : '',
    devicePixelRatio: typeof window !== 'undefined' ? window.devicePixelRatio : 0,
    windows: history.length,
    slowFrames: slowFrames.length,
    scene,
  };
  return JSON.stringify({ meta, windows: history, slowFrames: [...slowFrames].sort((a, b) => a.t - b.t) }, null, 1);
}

function stamp(): string {
  const d = new Date();
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** Baixa o JSON da medição e devolve o texto. */
export function perfSave(): string {
  const json = perfDump();
  try {
    if (typeof document !== 'undefined') {
      const name = `perf-${stamp()}.json`;
      const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      console.log(`[perf] ${name} — ${(json.length / 1024).toFixed(1)} kB (windows: ${history.length}, slowFrames: ${slowFrames.length})`);
    }
  } catch (e) {
    console.warn('[perf] não foi possível baixar o arquivo; use perf.dump()', e);
  }
  return json;
}

/** Zera o histórico, os quadros lentos e a baseline de memória. */
export function perfReset(): void {
  history.length = 0;
  slowFrames.length = 0;
  resetWindow();
  memGeo0 = -1;
  memTex0 = -1;
}

/** Liga/desliga a sonda em runtime (usada por `window.perf`). */
export function perfEnable(on: boolean): void {
  enabled = on;
  broken = false;
  if (on) {
    ensureOverlay();
    lastReportTs = 0;
    lastCadenceTs = 0;
    lastWorkTs = 0;
  } else if (overlayEl) {
    overlayEl.remove();
    overlayEl = null;
  }
}

function resetWindow(): void {
  gapN = 0;
  gapI = 0;
  gapSum = 0;
  workN = 0;
  workI = 0;
  workSum = 0;
  workMax = 0;
  jank16 = 0;
  jank33 = 0;
  jank50 = 0;
  callsSum = 0;
  callsMax = 0;
  triSum = 0;
  callFrames = 0;
  for (const s of samples.values()) {
    s.n = 0;
    s.i = 0;
    s.count = 0;
    s.sum = 0;
    s.max = 0;
  }
}

function ensureOverlay(): void {
  if (overlayEl || typeof document === 'undefined') return;
  try {
    const el = document.createElement('div');
    el.style.cssText =
      'position:fixed;top:190px;right:max(16px,env(safe-area-inset-right));z-index:100;pointer-events:none;' +
      'background:rgba(0,0,0,.55);color:#9fe8ff;border-radius:4px;padding:6px 8px;' +
      'white-space:pre;text-shadow:0 1px 0 #000;' +
      'font:11px/1.35 ui-monospace,Menlo,Consolas,monospace';
    el.textContent = 'perf…';
    document.body.appendChild(el);
    overlayEl = el;
  } catch {
    overlayEl = null;
  }
}

function drawOverlay(): void {
  if (!overlayEl) return;
  try {
    const avg = (name: string): string => {
      const s = samples.get(name);
      return s && s.count > 0 ? (s.sum / s.count).toFixed(2) : '—';
    };
    overlayEl.textContent =
      `PERF  fps ${avgFps().toFixed(1)}  gap p95 ${percentile(gapBuf, gapN, 0.95).toFixed(1)}ms\n` +
      `work ${avgWorkMs().toFixed(1)}  p95 ${percentile(workBuf, workN, 0.95).toFixed(1)}ms  ` +
      `jank ${jank16}/${jank33}/${jank50}\n` +
      `draws ${avgCalls()} (max ${callsMax})  tris ${avgTri()}\n` +
      `geo ${memGeo} (${signed(deltaGeo())})  tex ${memTex} (${signed(deltaTex())})\n` +
      `city ${avg('city.update')}  build ${avg('city.buildChunk')}  drop ${avg('city.disposeChunk')}\n` +
      `police ${avg('police.update')}  traffic ${avg('traffic.update')}  gfx ${avg('gfx.render')}\n` +
      `cena ${avg('post.scene')} (dentro do gfx)`;
  } catch {
    // Overlay é conveniência: falhar aqui não pode afetar o jogo.
  }
}

function attachGlobal(): void {
  try {
    if (typeof window === 'undefined') return;
    (window as unknown as { perf?: unknown }).perf = {
      get enabled(): boolean {
        return enabled;
      },
      on: (): void => perfEnable(true),
      off: (): void => perfEnable(false),
      report: (): void => perfReport(),
      reset: (): void => perfReset(),
      dump: (): string => perfDump(),
      save: (): string => perfSave(),
      pixel: (scale: number): string => {
        if (!pixelHook) return 'sem gancho de resolução registrado';
        pixelHook(scale);
        console.log(`[perf] resolução de render x${scale}`);
        return `resolução x${scale}`;
      },
      /** Roda o roteiro de fases sozinho: `perf.phases()` e apenas jogue. */
      phases: (steps?: number[], durMs?: number, autoSave?: boolean): string =>
        perfPhases(steps ?? DEFAULT_PHASES, durMs ?? 20000, autoSave ?? true),
    };
  } catch {
    // Sem API global: a sonda continua utilizável via `?perf`.
  }
}

attachGlobal();
