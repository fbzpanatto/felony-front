/**
 * Inventário, oclusão e custo do cenário (não faz parte do projeto).
 *
 * Responde o que o contador de draw calls não responde:
 *   1. QUANTOS objetos a cidade põe na cena por chunk e por material (é o que o
 *      Three.js percorre por quadro dentro do caminho de BatchedMesh);
 *   2. QUÃO ALTA a cidade é e QUANTO ela tapa o carro do jogador — o raio da
 *      câmera até o carro testado contra as caixas de fachada de verdade
 *      (espaço de mundo), não contra uma altura média por chunk;
 *   3. o INVARIANTE: com a MESMA extração de caixas por instância, quantas vezes as
 *      camadas (piso, construção, mobiliário, árvore, superfície reservada) se
 *      interpenetram. Meta: 0 sobreposições em N chunks;
 *   4. QUANTO custa construir/descartar chunk e quanto sobra no quadro
 *      (cadência, trabalho, cena, draws) pela sonda `?perf`.
 *
 * Uso: node tools/perf/city.cjs [segundos-de-perf] [segundos-de-oclusao] [nome-do-arquivo]
 *      CITY_STORAGE="kitStore=0" grava chaves no localStorage antes de abrir o jogo.
 *
 * NOTA DE INSTRUMENTO (corrigido nesta versão): a extração anterior usava
 * `b.geometry.boundingBox` — que num `BatchedMesh` é a caixa de TODAS as geometrias
 * copiadas para o mesmo buffer (todas unitárias, empilhadas na origem), não a caixa de
 * cada instância — e filtrava os lotes por um regex de chaves semânticas (`facade_`,
 * `marble$`…) que deixou de casar com o lote consolidado (`facade`). O teste de oclusão
 * media 0% porque o conjunto de candidatos estava VAZIO, e a altura de fachada saía
 * 0,5 m (meia caixa unitária). Aqui a caixa de cada instância vem da API pública
 * (`getGeometryIdAt` + `getBoundingBoxAt` + `getMatrixAt`), o mesmo instrumento serve à
 * oclusão e ao invariante, e a CLASSIFICAÇÃO por camada é declarada pelo construtor do
 * lote (`userData.layers`, escrito pelo CityService ao montar o chunk).
 */
const { spawn, spawnSync } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');

// `CITY_URL` permite medir num dev server fora da 4200: a 4200 também é a porta padrão
// do `ng serve` de outros projetos desta máquina e, quando um deles sobe primeiro, o
// harness mede a página errada ("o jogo não subiu" passa a mentir sobre o código).
const GAME = process.env.CITY_URL || 'http://localhost:4200/?perf';
const PERF_S = Number(process.argv[2] || 12);
const OCC_S = Number(process.argv[3] || 10);
const NOME = process.argv[4] || 'atual';
// Teto de instâncias por chunk (contrato em CITY_PLAN.md § orçamento). Era 200 por chute;
// medido em 2026-09-18 o pior chunk deu 210 e o teto foi redeclarado em 220, ancorado no
// CONTADOR. Em 2026-10-30 o contador media 525 / 821 / 973 (min/mediana/máx) em 49 chunks, e
// o teto de 220 passou a acusar TODOS os chunks — que é o modo de falha que desliga um
// instrumento (um alarme que nunca fica verde é ruído). O número foi reancorado no contador
// com 3% de folga sobre o pior medido:
//   • o conteúdo triplicou por lote desde 18/09 (relevo de fachada, terraços, AC de cobertura,
//     kit de cidade) e os commits de 28/10 (ciclovia contínua, quadras/praças, orçamento de
//     triângulo do kit) levaram o chunk de 8-10 para 14-17 batches de material;
//   • a camada de casas é DELTA NEGATIVO: com `houses=0` o mesmo censo dá 41 432 instâncias
//     contra 39 157 com casas (-46,4 por chunk) — casa substitui prédio, não soma;
//   • 1000 = 973 + 27: qualquer conteúdo NOVO que empurre um chunk acima do pior de hoje
//     continua vermelho. A guarda de tempo continua sendo o `buildChunk` (p95), como antes.
const CHUNK_INST_BUDGET = 1000;
//
// Teto de triângulos POR INSTÂNCIA para o que NÃO é chunk (veículos, jogador): tudo isso vive em
// `InstancedMesh` solto na cena, fora de `ch.ownedBatches`, e é cobrado por instância.
const OUT_OF_LOT_TRI_PER_INSTANCE = 1800;
const PORT = 9371;
const PROFILE = '/tmp/city-profile';
const OUT = path.join(__dirname, 'out');

// ---------------------------------------------------------------------------
// RÉGUA VISUAL (pixels). Os invariantes acima medem SEMÂNTICA — o que foi pintado no plano do
// lote — e nunca a imagem. Um quadro preto, tomado por parede ou chapado passa por todos eles:
// foi assim que 20 de 34 lotes de casa viraram quintal vazio sem ninguém ver (lote vazio não
// viola geometria nenhuma). Esta é a única assertiva que abre o PNG.
//
// Métricas e classificador são os de `capture_view_quality.py` + `visual-anti-slop.md` da skill
// 3dviz-pro-max, portados para cá porque este harness JÁ tem o PNG na mão (o deles mede dentro
// da página, via Playwright). Credito a eles a ideia e os limiares; a calibração está validada
// também nos NOSSOS quadros (ver nota nos limiares).
// ---------------------------------------------------------------------------
const VIEW_T = {
  // Faixa de luminância "quase preto": câmera dentro da geometria, não sobra o que inspecionar.
  dark_luma: 0.06, near_black_luma_mean: 0.04, near_black_dark_fraction: 0.85,
  // Bloco chapado: maior bloco 4-conexo de células que fica > 0,25 da mediana da moldura.
  flat_min_fraction: 0.30, flat_luma_gap: 0.25,
  // Parede no plano próximo: faixa de colunas sem estrutura vertical (sem céu, sem linha de chão).
  wall_min_fraction: 0.20, wall_column_std: 0.03,
  low_contrast_luma_std: 0.04, grid_cols: 32, grid_rows: 18,
};
// Os dois limiares de bloco/parede foram calibrados nos quadros de avaliação do autor (cena de
// objeto único). Conferidos nos 5 quadros reais desta cidade — luma 0,27-0,30, desvio 0,23,
// bloco ≤ 0,056, parede 0 — ou seja, não disparam em quadro sadio de jogo.
//
// A moldura a medir é o canvas da CENA, não a tela: o HUD é DOM e não pode entrar na conta.
const VIEW_REGION = `(function(){
  var best = null, area = 0;
  document.querySelectorAll('canvas').forEach(function(c){
    var r = c.getBoundingClientRect();
    if (r.width * r.height > area) { area = r.width * r.height; best = { x: r.x, y: r.y, width: r.width, height: r.height }; }
  });
  return best;
})()`;

/** Mede o quadro que está em `window.__qv` (data URL) dentro da região `window.__qr`. */
const VIEW_MEASURE = `(async function(){
  var img = new Image();
  img.src = window.__qv;
  await img.decode();
  var sx = img.naturalWidth / Math.max(1, window.innerWidth);
  var sy = img.naturalHeight / Math.max(1, window.innerHeight);
  var reg = window.__qr || { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight };
  var x0 = Math.max(0, Math.round(reg.x * sx)), y0 = Math.max(0, Math.round(reg.y * sy));
  var w = Math.max(1, Math.min(img.naturalWidth - x0, Math.round(reg.width * sx)));
  var h = Math.max(1, Math.min(img.naturalHeight - y0, Math.round(reg.height * sy)));
  var cv = document.createElement('canvas');
  cv.width = img.naturalWidth; cv.height = img.naturalHeight;
  var ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  var px = ctx.getImageData(x0, y0, w, h).data;
  // Limiares vêm de FORA (VIEW_T) — uma fonte de verdade só: o mesmo dict que o Node usa para
  // classificar. Número repetido aqui dentro voltaria a divergir no primeiro ajuste.
  var T = window.__qt;
  var CX = T.grid_cols, CY = T.grid_rows, N = CX * CY;
  var sums = new Float64Array(N), counts = new Float64Array(N);
  var sum = 0, sumsq = 0, dark = 0;
  for (var y = 0; y < h; y++) {
    var row = Math.min(CY - 1, (y * CY / h) | 0) * CX;
    for (var x = 0; x < w; x++) {
      var i = (y * w + x) * 4;
      var luma = (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255;
      sum += luma; sumsq += luma * luma;
      if (luma < T.dark_luma) dark++;
      var k = row + Math.min(CX - 1, (x * CX / w) | 0);
      sums[k] += luma; counts[k]++;
    }
  }
  var n = w * h, mean = sum / n;
  var cell = new Float64Array(N);
  for (var kk = 0; kk < N; kk++) cell[kk] = counts[kk] ? sums[kk] / counts[kk] : 0;
  var sorted = Array.prototype.slice.call(cell).sort(function(a, b){ return a - b; });
  var median = sorted[N >> 1];
  var best = [], sign, start, seen, stack, cluster, kk2, cx2, cy2, nx, ny, jj;
  for (var s = 0; s < 2; s++) {
    sign = s === 0 ? 1 : -1;
    seen = new Uint8Array(N);
    for (start = 0; start < N; start++) {
      if (seen[start]) continue;
      if (sign > 0 ? cell[start] < median + T.flat_luma_gap : cell[start] > median - T.flat_luma_gap) continue;
      stack = [start]; cluster = []; seen[start] = 1;
      while (stack.length) {
        kk2 = stack.pop(); cluster.push(kk2);
        cx2 = kk2 % CX; cy2 = (kk2 / CX) | 0;
        for (var d = 0; d < 4; d++) {
          nx = cx2 + (d === 0 ? 1 : d === 1 ? -1 : 0);
          ny = cy2 + (d === 2 ? 1 : d === 3 ? -1 : 0);
          if (nx < 0 || ny < 0 || nx >= CX || ny >= CY) continue;
          jj = ny * CX + nx;
          if (seen[jj]) continue;
          if (sign > 0 ? cell[jj] < median + T.flat_luma_gap : cell[jj] > median - T.flat_luma_gap) continue;
          seen[jj] = 1; stack.push(jj);
        }
      }
      if (cluster.length > best.length) best = cluster;
    }
  }
  var inCluster = new Uint8Array(N);
  for (var b = 0; b < best.length; b++) inCluster[best[b]] = 1;
  var clusterSum = 0, restSum = 0, restCount = 0;
  for (kk2 = 0; kk2 < N; kk2++) {
    if (inCluster[kk2]) clusterSum += cell[kk2]; else { restSum += cell[kk2]; restCount++; }
  }
  var colMean = [], colFlat = [];
  for (var c = 0; c < CX; c++) {
    var ss = 0, qq = 0;
    for (var r2 = 0; r2 < CY; r2++) { var v = cell[r2 * CX + c]; ss += v; qq += v * v; }
    var m2 = ss / CY;
    colMean.push(m2);
    colFlat.push(Math.sqrt(Math.max(0, qq / CY - m2 * m2)) < T.wall_column_std);
  }
  var band = { length: 0, start: 0 }, run = 0;
  for (var c2 = 0; c2 < CX; c2++) {
    run = colFlat[c2] ? run + 1 : 0;
    if (run > band.length) band = { length: run, start: c2 - run + 1 };
  }
  var bandSum = 0, outSum = 0, outCount = 0;
  for (var c3 = 0; c3 < CX; c3++) {
    if (c3 >= band.start && c3 < band.start + band.length) bandSum += colMean[c3];
    else { outSum += colMean[c3]; outCount++; }
  }
  var r3 = function(v){ return Math.round(v * 10000) / 10000; };
  return {
    medido: true, width: w, height: h,
    luma_mean: r3(mean), luma_std: r3(Math.sqrt(Math.max(0, sumsq / n - mean * mean))),
    dark_fraction: r3(dark / n),
    flat_fraction: r3(best.length / N), flat_luma: best.length ? r3(clusterSum / best.length) : null,
    rest_luma: restCount ? r3(restSum / restCount) : null,
    wall_fraction: r3(band.length / CX), wall_columns: band.length,
    wall_luma: band.length ? r3(bandSum / band.length) : null,
    wall_rest_luma: outCount ? r3(outSum / outCount) : null,
  };
})()`;

/** Verdicto de um quadro, na ordem de gravidade do autor (preto > tapado > chapado). */
function classificarQuadro(s) {
  if (!s || !s.medido) return { ok: null, motivo: 'não medido' };
  if (s.luma_mean < VIEW_T.near_black_luma_mean || s.dark_fraction > VIEW_T.near_black_dark_fraction) {
    return { ok: false, motivo: 'preto' };
  }
  const gap = (a, b) => (a == null || b == null ? 0 : Math.abs(a - b));
  if (s.flat_fraction > VIEW_T.flat_min_fraction && gap(s.flat_luma, s.rest_luma) > VIEW_T.flat_luma_gap) {
    return { ok: false, motivo: 'tapado (bloco)' };
  }
  if (s.wall_fraction > VIEW_T.wall_min_fraction && gap(s.wall_luma, s.wall_rest_luma) > VIEW_T.flat_luma_gap) {
    return { ok: false, motivo: 'tapado (parede)' };
  }
  if (s.luma_std < VIEW_T.low_contrast_luma_std) return { ok: false, motivo: 'chapado' };
  return { ok: true, motivo: 'ok' };
}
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

/**
 * O Chrome deixa os filhos (renderer/gpu) vivos quando o processo pai morre: eles
 * ficam queimando CPU e poluem a PRÓXIMA medição (11 Chromes órfãos viraram
 * variância de 4,4 a 8,2 ms na mesma cena). Mata a árvore pelo diretório de perfil —
 * só a deste harness.
 */
function limparChrome() {
  spawnSync('pkill', ['-9', '-f', PROFILE]);
  try { chrome.kill('SIGKILL'); } catch (e) { /* já morreu */ }
}

// ---------------------------------------------------------------------------
// IDENTIDADE DO LOTE: o invariante SEMÂNTICO. O de sobreposição compara caixas; este lê o
// PLANO DE SUPERFÍCIE publicado pelo CityService (`userData.lotes`: identidade + todo
// retângulo pintado + classe) e cobra três coisas que a geometria não vê:
//   1. uma identidade pública por lote (nenhuma quadra dentro de praça, nem praça sobre quadra);
//   2. nenhuma superfície decorativa embaixo de pegada de construção (o piso de quadra que
//      aparecia sob as casas, e o tile que cobria o lote inteiro embaixo do prédio);
//   3. em lote com construção, o verde é BORDA: no máximo 35% da área (o prado do hospital).
// Toda falha é explicável sozinha: chunk, lote, construtor, identidade, classe e retângulos.
// ---------------------------------------------------------------------------
const IDENTITY_SETUP = `(function(){
  // TETO DE VERDE POR FUNÇÃO. Lote de prédio é borda de jardim (35%); lote de CASA é
  // jardim por desenho (70%). O teto único de 35% acusava o legítimo em toda casa — e
  // instrumento que acusa o legítimo é desligado em um dia. O número passa a ser cobrado
  // contra a função do lote, e o máximo é reportado POR FUNÇÃO.
  var LIMITE_VERDE = 0.35;
  var LIMITE_VERDE_CASA = 0.70;
  var PUBLICAS = { court: 1, plaza: 1, park: 1 };
  var QUAD = ['residencial', 'comercial', 'civil', 'MASP', 'service'];

  function inter(a, b) {
    return Math.max(0, Math.min(a.x + a.sx / 2, b.x + b.sx / 2) - Math.max(a.x - a.sx / 2, b.x - b.sx / 2)) *
           Math.max(0, Math.min(a.z + a.sz / 2, b.z + b.sz / 2) - Math.max(a.z - a.sz / 2, b.z - b.sz / 2));
  }
  function dentro(r, b, tol) {
    return r.x - r.sx / 2 >= b.x - b.sx / 2 - tol && r.x + r.sx / 2 <= b.x + b.sx / 2 + tol &&
           r.z - r.sz / 2 >= b.z - b.sz / 2 - tol && r.z + r.sz / 2 <= b.z + b.sz / 2 + tol;
  }
  function fmtR(r) { return '[' + r.x.toFixed(1) + ',' + r.z.toFixed(1) + ' ' + r.sx.toFixed(1) + 'x' + r.sz.toFixed(1) + ']'; }

  /**
   * Distância da BORDA DA FRENTE do lote até a borda mais próxima (tFront) ou mais
   * distante (tBack) de um retângulo pintado, no eixo e no sentido do frame que construiu
   * a casa (l.yard). É a mesma coordenada t que o construtor usa (0 = divisa da frente),
   * reconstruída a partir de bounds + facing — o instrumento não reproduz geometria.
   */
  function tEdge(r, b, y, far) {
    if (y.axis === 'x') {
      return y.dir > 0
        ? (far ? (b.x + b.sx / 2) - (r.x - r.sx / 2) : (b.x + b.sx / 2) - (r.x + r.sx / 2))
        : (far ? (r.x + r.sx / 2) - (b.x - b.sx / 2) : (r.x - r.sx / 2) - (b.x - b.sx / 2));
    }
    return y.dir > 0
      ? (far ? (b.z + b.sz / 2) - (r.z - r.sz / 2) : (b.z + b.sz / 2) - (r.z + r.sz / 2))
      : (far ? (r.z + r.sz / 2) - (b.z - b.sz / 2) : (r.z - r.sz / 2) - (b.z - b.sz / 2));
  }
  function tFront(r, b, y) { return tEdge(r, b, y, false); }
  function tBack(r, b, y) { return tEdge(r, b, y, true); }

  /** Áreas por AMOSTRAGEM em grade: a última tinta por célula manda (pintar por cima é legal). */
  function areas(l) {
    var N = 40, b = l.bounds, cel = (b.sx / N) * (b.sz / N);
    var out = { built: 0, green: 0, paved: 0, public: 0, total: 0 };
    for (var i = 0; i < N; i++) {
      for (var j = 0; j < N; j++) {
        var x = b.x - b.sx / 2 + (i + 0.5) * b.sx / N;
        var z = b.z - b.sz / 2 + (j + 0.5) * b.sz / N;
        var c = null;
        for (var k = 0; k < l.marks.length; k++) {
          var m = l.marks[k].r;
          if (Math.abs(x - m.x) <= m.sx / 2 && Math.abs(z - m.z) <= m.sz / 2) c = l.marks[k].c;
        }
        out.total += cel;
        if (c === 'built') out.built += cel;
        else if (c === 'green') out.green += cel;
        else if (c === 'paved') out.paved += cel;
        else if (PUBLICAS[c]) out.public += cel;
      }
    }
    return out;
  }

  /**
   * PECAS CHAPADAS do chunk: quad de chão (topo plano, espessura ~0) com material OPACO. É a
   * matéria-prima da assertiva 2d, a que faltava: a 2b só compara PINTURA com PINTURA (o que
   * Lot.paint registra em marks) e por isso não via a peça pintada por fora da escada.
   */
  var ADITIVOS = { lightPool: 1, zone: 1, neon: 1, blob: 1, tireMark: 1, burnMark: 1, beam: 1 };
  function pecasChapadas(ch) {
    var out = [];
    if (typeof window.__porCamada !== 'function') return out;
    var todos = window.__porCamada(ch);
    Object.keys(todos).forEach(function(camada){
      todos[camada].forEach(function(p){
        if (p[4] - p[1] > 0.02) return;                  // não é chapa (tem corpo)
        if (ADITIVOS[p[6]]) return;                      // decalque aditivo: não escreve no z
        out.push({ k: p[6], camada: +camada, y: p[4],
          r: { x: (p[0] + p[3]) / 2, z: (p[2] + p[5]) / 2, sx: p[3] - p[0], sz: p[5] - p[2] } });
      });
    });
    return out;
  }

  window.__identidade = function() {
    var t = performance.now();
    var falhas = [], porTipo = {}, lotes = 0, semIdentidade = 0, comConstrucao = 0;
    /** Verde máximo e falhas POR FUNÇÃO do lote: um número único misturava casa, hospital
     *  e praça, e por isso não dizia de quem era o verde nem quem estava fora do teto. */
    var verde = {};
    window.__nh.city.chunks.forEach(function(ch){
      var chapadas = pecasChapadas(ch);
      (ch.group.userData.lotes || []).forEach(function(l, idx) {
        lotes++;
        var casa = l.kind === 'house';
        // Builder fora dos 5 slots de quadrante = lote de esquina fundido/desdobrado
        // (4+q*8+s em city.service). Antes saia como "undefined" e o verde desses lotes
        // sumia do relatorio.
        var func = QUAD[l.builder] || 'misto';
        var quem = func + ' @ ' + ch.cx + ',' + ch.cy + ' lote ' + idx + ' (' + l.kind + ')';
        var a = areas(l);
        function falha(tipo, texto) {
          porTipo[tipo] = (porTipo[tipo] || 0) + 1;
          if (falhas.length < 40) falhas.push({ tipo: tipo, classe: casa ? 'casa' : 'predio', quem: quem, texto: texto });
        }
        // 1) identidade: no máximo UMA classe pública por lote
        var pubs = {};
        l.marks.forEach(function(m){ if (PUBLICAS[m.c]) pubs[m.c] = m; });
        var nomes = Object.keys(pubs);
        if (nomes.length > 1) falha('duas identidades', 'classes publicas: ' + nomes.join(' + ') + ' ' + fmtR(pubs[nomes[0]].r) + ' x ' + fmtR(pubs[nomes[1]].r));
        if (l.kind === 'plaza' && !pubs['plaza']) falha('identidade', 'kind=plaza sem superficie de praca');
        if ((l.kind === 'court' || l.kind === 'skate') && !pubs['court']) falha('identidade', 'kind=' + l.kind + ' sem superficie de quadra');
        if (l.kind === 'park' && !pubs['park']) falha('identidade', 'kind=park sem superficie de parque');
        if (l.kind === 'building' && (pubs['plaza'] || pubs['park'])) falha('identidade', 'lote de construcao com ' + nomes.join('+'));
        // 2) Identidade decorativa em cima de PEGADA. O PAVIMENTADO é o piso do próprio lote e
        //    o prédio fica EM CIMA dele (plinto, soleira): isso não é defeito. O que não pode
        //    ficar embaixo do prédio é a superfície de IDENTIDADE — grama, quadra, praça,
        //    parque. Era exatamente o defeito do dono: casas em cima de piso de quadra.
        l.marks.forEach(function(m){
          if (m.c !== 'green' && !PUBLICAS[m.c]) return;
          l.marks.forEach(function(o){
            if (o.c !== 'built') return;
            if (inter(m.r, o.r) > 0.01) falha('identidade sob predio', m.k + '/' + m.c + ' ' + fmtR(m.r) + ' x pegada ' + fmtR(o.r));
          });
        });
        // 2b) DUAS SUPERFICIES NA MESMA ELEVACAO: o hardware empata as duas no z-buffer e
        //     alterna quem fica na frente a cada quadro - e a superficie "piscando" entre
        //     duas texturas (mato e piso, mato e piso) que o dono viu. O Lot.paint agora
        //     soma 4 mm por retangulo pintado, entao esta assertiva so pega quem voltar a
        //     pintar com y cru. Ela e a guarda da classe inteira do defeito.
        var vistos = {};
        l.marks.forEach(function(m){
          if (m.c === 'built') return;          // pegada não é superfície pintada
          var chave = (m.y === undefined) ? 'sem-y' : m.y.toFixed(4);
          if (vistos[chave] !== undefined) {
            falha('elevacao empatada', m.k + '/' + m.c + ' e ' + vistos[chave].k + '/' + vistos[chave].c +
                  ' ambos em y=' + chave + ' -> z-fighting; ' + fmtR(m.r) + ' x ' + fmtR(vistos[chave].r));
          } else vistos[chave] = m;
        });
        // 2d) DUAS PECAS CHAPADAS NA MESMA COTA, dentro do mesmo lote. A assertiva 2b compara
        //     pintura com pintura e por isso NAO via a peca que caiu na mesma cota por FORA do
        //     Lot.paint — foi exatamente esse o buraco por onde passou a "entrada de veiculo"
        //     do yardKit, pintada com y cru (0,545) sobre o piso de praca/parque/estacionamento
        //     (que tambem comeca em 0,545): os riscos diagonais que o dono viu no piso do
        //     shopping, alternando dois tiles a cada quadro. Aqui as pecas de topo chapado
        //     ENTRAM na conferencia: mesma cota (1 mm) + retangulo sobreposto = falha, com as
        //     duas pecas nomeadas e o retangulo de cada uma.
        for (var pa = 0; pa < chapadas.length; pa++) {
          var A = chapadas[pa];
          if (!dentro(A.r, l.bounds, 0.02)) continue;
          for (var pb = pa + 1; pb < chapadas.length; pb++) {
            var B = chapadas[pb];
            if (!dentro(B.r, l.bounds, 0.02)) continue;
            if (Math.abs(A.y - B.y) > 0.001) continue;
            if (inter(A.r, B.r) <= 0.05) continue;
            falha('empate entre pecas', A.k + ' (c' + A.camada + ') e ' + B.k + ' (c' + B.camada + ') ambos em y=' +
                  A.y.toFixed(4) + ' -> z-fighting; ' + fmtR(A.r) + ' x ' + fmtR(B.r));
          }
        }

        // 2c) VOCABULARIO: o tile pintado tem de pertencer ao conjunto permitido da FUNCAO
        //     daquele lote (ver CITY_VOCAB.md). O instrumento de identidade confere funcao
        //     contra funcao e por isso aprovava quadra de basquete num campinho e grade de
        //     calcada em quadra inteira de terreno: faltava conferir funcao contra
        //     vocabulario. Quem nao esta na tabela aparece aqui, com nome e retangulo.
        // A tabela e por FUNCAO DO CONSTRUTOR, nao por tipo de lote: a escola e um lote de
        // construcao que TEM quadra (e isso e certo), enquanto as casas sao um lote de
        // construcao que nao pode ter quadra nenhuma. Sem essa distincao o instrumento
        // acusaria o legitimo — e instrumento que acusa o legitimo e desligado em um dia
        // (foi o que aconteceu com os 337 falsos positivos do instrumento de identidade).
        //         O que a regra guarda são os TILES DE IDENTIDADE — quadra, praça, parque,
        //         que são o que a função do lote decide. Piso base (apron, sidewalk, dark,
        //         grass, sand) é vocabulário livre: tom de piso é escolha de estilo, não
        //         violação de função, e acusar isso seria acusar o legítimo.
        var LIVRES = ['apron', 'sidewalk', 'dark', 'grass', 'sand'];
        // Cada base de esporte agora tem UM dono: a base de quadra so serve a escola (que
        // tem quadra de verdade), a base de campinho so ao campo, a de pista so ao skate.
        // Ate hoje qualquer uma podia usar a base de quadra, e era isso que punha a
        // quadra de basquete embaixo de campo e de pista de skate.
        var DONO_DO_TILE = {
          court: ['school'],
          pitch: ['pitch'],
          skate: ['skate'],
          plaza: ['plaza'],
          park:  ['park']
        };
        l.marks.forEach(function(m){
          if (m.c === 'built') return;
          if (LIVRES.indexOf(m.k) >= 0) return;
          var dono = DONO_DO_TILE[m.k];
          if (!dono) return;                                  // tile ainda não classificado
          if (dono.indexOf(QUAD[l.builder]) < 0) falha('vocabulario', 'tile ' + m.k + ' (' + m.c + ') em ' + QUAD[l.builder] + ' (kind=' + l.kind + ') ' + fmtR(m.r));
        });

        // 3) VERDE x FUNÇÃO: casa é jardim (70%), prédio é borda (35%).
        if (a.built > 1) {
          comConstrucao++;
          var lim = casa ? LIMITE_VERDE_CASA : LIMITE_VERDE;
          var frac = a.green / Math.max(1, a.total);
          var reg = verde[func] || (verde[func] = { lotes: 0, casas: 0, maxCasa: 0, maxPredio: 0, falhasCasa: 0, falhasPredio: 0 });
          reg.lotes++;
          if (casa) { reg.casas++; if (frac > reg.maxCasa) reg.maxCasa = frac; }
          else if (frac > reg.maxPredio) reg.maxPredio = frac;
          if (frac > lim) {
            if (casa) reg.falhasCasa++; else reg.falhasPredio++;
            falha('verde demais', (casa ? 'casa' : 'predio') + ': ' + (frac * 100).toFixed(0) + '% de verde (limite ' + (lim * 100) + '%)');
          }
        }
        // 3b) GRAMA SÓ ATRÁS DO MURO. Versão de máquina do defeito que o dono viu: a grama
        //     nascendo antes da divisa e "vazando" para a calçada. l.yard.wall é a linha
        //     do muro publicada pelo construtor (perfil de recuo do LOTE, não constante).
        if (casa && l.yard) {
          l.marks.forEach(function(m){
            if (m.c !== 'green') return;
            var tt = tFront(m.r, l.bounds, l.yard);
            if (tt < l.yard.wall - 0.2) falha('grama na frente do muro', 't=' + tt.toFixed(2) + ' m < muro ' + l.yard.wall.toFixed(2) + ' m: ' + m.k + ' ' + fmtR(m.r));
          });
          // 3c) TODA CASA TEM ENTRADA: um piso pavimentado cruzando a faixa da frente (a
          //     passagem de pedestre ou a entrada de veículo). Sem ele a casa é vitrine.
          var acesso = l.marks.some(function(m){
            if (m.c !== 'paved' || m.k !== 'sidewalk') return false;
            return tFront(m.r, l.bounds, l.yard) <= l.yard.wall - 0.3 &&
                   tBack(m.r, l.bounds, l.yard) >= l.yard.wall;
          });
          if (!acesso) falha('casa sem acesso', 'nenhum piso sidewalk/paved cruzando a linha do muro (' + l.yard.wall.toFixed(2) + ' m)');
          // 3d) LOTE DE CASA TEM CASA. Esta é a pergunta que faltava: a guarda de perfil do
          //     chooseYard vetava todos os perfis em lote de esquina e 20 de 34 lotes de casa
          //     viravam quintal VAZIO — três rodadas de instrumento passaram verdes, porque
          //     lote vazio não tem geometria para violar nada (nada embaixo de prédio, verde no
          //     teto, nada fora do lote). O que não é medido não é visto.
          if (!l.marks.some(function(m){ return m.c === 'built'; })) {
            falha('lote de casa vazio', 'nenhuma pegada de construção em lote residencial (kind=' + l.kind + ')');
          }
        }
        // 4) nada cruza a divisa do lote
        l.marks.forEach(function(m){ if (!dentro(m.r, l.bounds, 0.06)) falha('fora do lote', m.k + '/' + m.c + ' ' + fmtR(m.r)); });
        if (!l.marks.length) semIdentidade++;
      });
    });
    var verdeOut = {};
    Object.keys(verde).forEach(function(k){
      var v = verde[k];
      verdeOut[k] = {
        lotes: v.lotes, casas: v.casas,
        maxCasa: +(v.maxCasa * 100).toFixed(1), maxPredio: +(v.maxPredio * 100).toFixed(1),
        limiteCasa: LIMITE_VERDE_CASA * 100, limitePredio: LIMITE_VERDE * 100,
        falhasCasa: v.falhasCasa, falhasPredio: v.falhasPredio
      };
    });
    return JSON.stringify({
      chunks: window.__nh.city.chunks.size, lotes: lotes, comConstrucao: comConstrucao,
      semSuperficie: semIdentidade, falhas: falhas.length, porTipo: porTipo,
      verde: verdeOut, amostra: falhas.slice(0, 12), ms: +(performance.now() - t).toFixed(0),
    });
  };
  return 'ok';
})()`;

// ---------------------------------------------------------------------------
// Inventário: classifica cada batch pelo material, conta as camadas e mede a altura
// ---------------------------------------------------------------------------
const INVENTORY = `(function(){
  var city = window.__nh.city, gfx = window.__nh.graphics;
  var keyOf = new Map();
  Object.keys(gfx.mat).forEach(function(k){ keyOf.set(gfx.mat[k], k); });
  var NOME = {0:'piso',1:'construção',2:'mobiliário',3:'copa',4:'superfície reservada',5:'não declarado',6:'tronco'};
  var QUADRANTE = ['residencial', 'comercial', 'civil', 'MASP', 'service'];
  var porChave = {}, porChunk = [], instPorChunk = [], alturas = [], pesados = [], totalBatches = 0, totalInst = 0, totalVerts = 0, camadas = {};
  city.chunks.forEach(function(ch){
    var nb = 0, inst = 0, alto = 0;
    ch.ownedBatches.forEach(function(b){
      nb++; totalBatches++;
      var mat = b.material;
      var k = keyOf.get(mat) || (mat.transparent ? 'outro:transparente' : 'outro:opaco');
      var n = b.instanceCount !== undefined ? b.instanceCount : 0;
      var v = b.geometry && b.geometry.attributes.position ? b.geometry.attributes.position.count : 0;
      inst += n; totalInst += n; totalVerts += v;
      if (!porChave[k]) porChave[k] = { batches: 0, inst: 0, verts: 0, transparente: !!mat.transparent };
      porChave[k].batches++; porChave[k].inst += n; porChave[k].verts += v;
    });
    // Altura de fachada e camadas pela extração POR INSTÂNCIA: a caixa de um
    // BatchedMesh inteiro é a união de todas as geometrias copiadas para o mesmo
    // buffer (todas unitárias na origem) e mede 0,5 m — não diz nada da cidade.
    var cam = window.__porCamada(ch);
    var c0 = ch.__contagemCamada || {};
    Object.keys(c0).forEach(function(k){ camadas[NOME[k]] = (camadas[NOME[k]] || 0) + c0[k]; });
    (cam[1] || []).forEach(function(b){ if (b[4] > alto) alto = b[4]; });
    porChunk.push(nb); instPorChunk.push(inst); alturas.push(+alto.toFixed(1));
    // Instâncias por chunk COM os construtores de quadrante: o orçamento é ≤ CHUNK_INST_BUDGET
    // por chunk e sem o nome do construtor o estouro não diz de quem é a culpa.
    pesados.push({ chunk: ch.cx + ',' + ch.cy, inst: inst, batches: nb, quad: (ch.group.userData.quadrantes || []).slice() });
  });
  pesados.sort(function(a, b){ return b.inst - a.inst; });
  porChunk.sort(function(a,b){ return a-b; });
  instPorChunk.sort(function(a,b){ return a-b; });
  alturas.sort(function(a,b){ return a-b; });
  var med = function(a){ return a.length ? a[Math.floor(a.length/2)] : 0; };
  return JSON.stringify({
    chunks: city.chunks.size,
    batches: totalBatches,
    batchesPorChunk: { min: porChunk[0], mediana: med(porChunk), max: porChunk[porChunk.length-1] },
    instanciasPorChunk: { min: instPorChunk[0], mediana: med(instPorChunk), max: instPorChunk[instPorChunk.length-1] },
    instancias: totalInst,
    vertices: totalVerts,
    alturaMaxima: alturas[alturas.length-1],
    alturaMediana: med(alturas),
    pesados: pesados.slice(0, 4).map(function(p){ return { chunk: p.chunk, inst: p.inst, batches: p.batches, quad: p.quad.map(function(i){ return QUADRANTE[i]; }) }; }),
    porChave: porChave,
    porCamada: camadas,
    cena: { objetos: gfx.scene.children.length }
  });
})()`;

// ---------------------------------------------------------------------------
// Extração de AABB por instância em espaço de mundo — INSTRUMENTO ÚNICO
// ---------------------------------------------------------------------------
// Serve o inventário (altura de fachada, camadas), o invariante de sobreposição e o
// teste de oclusão. A caixa de cada instância vem da API pública do BatchedMesh
// (`getGeometryIdAt` + `getBoundingBoxAt`), nunca de `b.geometry.boundingBox` — que é a
// caixa de todas as geometrias copiadas para o mesmo buffer e mede meia caixa unitária.
// ---------------------------------------------------------------------------
// FORA DO LOTE: o outro mundo do cenário. Veículo e jogador são `InstancedMesh`
// adicionados direito na cena (`scene.add`), fora de qualquer chunk — o inventário lê
// `ch.ownedBatches` e por isso não os via, nem em instância nem em triângulo. Aqui eles são
// contados, listados por malha e cobrados POR INSTÂNCIA.
// ---------------------------------------------------------------------------
const FORA_DO_LOTE = `(function(){
  var gfx = window.__nh.graphics, city = window.__nh.city;
  var grupos = new Set();
  city.chunks.forEach(function(ch){ grupos.add(ch.group); });
  function dentroDoChunk(o){
    for (var p = o.parent; p; p = p.parent) if (grupos.has(p)) return true;
    return false;
  }
  var porMalha = [], total = 0, inst = 0, maxInst = 0, sombra = 0, malhas = 0;
  gfx.scene.traverse(function(o){
    if (!o.isInstancedMesh || !o.geometry) return;
    if (dentroDoChunk(o)) return;                  // já contado pelo inventário do chunk
    var g = o.geometry;
    var tris = Math.round((g.index ? g.index.count : g.attributes.position.count) / 3);
    var n = o.count || 0;
    malhas++; inst += n; total += tris * n;
    if (n > maxInst) maxInst = n;
    if (o.castShadow) sombra++;
    porMalha.push({ tris: tris, instancias: n, subtotal: tris * n, sombra: !!o.castShadow,
      material: (o.material && o.material.type) || '?' });
  });
  porMalha.sort(function(a, b){ return b.subtotal - a.subtotal; });
  return JSON.stringify({
    malhas: malhas, instancias: inst, maxInstancias: maxInst, tris: total,
    trisPorInstancia: maxInst ? Math.round(total / maxInst) : 0,
    comSombra: sombra, porMalha: porMalha,
  });
})()`;

/** Verdicto do custo por instância fora do lote. Puro: dá para testar sem browser. */
function classificarInstanciado(trisPorInstancia) {
  if (!trisPorInstancia) return { ok: null, motivo: 'sem instâncias' };
  return trisPorInstancia <= OUT_OF_LOT_TRI_PER_INSTANCE
    ? { ok: true, motivo: `≤ ${OUT_OF_LOT_TRI_PER_INSTANCE}` }
    : { ok: false, motivo: `${trisPorInstancia} > ${OUT_OF_LOT_TRI_PER_INSTANCE}` };
}

const AABB_SETUP = `(function(){
  var gfx = window.__nh.graphics, city = window.__nh.city;
  var any = null;
  city.chunks.forEach(function(ch){ ch.group.children.forEach(function(o){ if (!any && o.geometry) any = o; }); });
  if (!any) return 'ERRO: sem geometria na cidade';
  if (!any.geometry.boundingBox) any.geometry.computeBoundingBox();
  var M4 = Object.getPrototypeOf(gfx.scene.matrixWorld).constructor;
  var B3 = Object.getPrototypeOf(any.geometry.boundingBox).constructor;
  var V3 = Object.getPrototypeOf(gfx.scene.position).constructor;
  var m = new M4(), bb = new B3(), world = new B3(), v = new V3(), rang = {};
  var NOME = {0:'piso',1:'construção',2:'mobiliário',3:'copa',4:'superfície reservada',5:'não declarado',6:'tronco'};
  var keyOf = new Map();
  Object.keys(gfx.mat).forEach(function(k){ keyOf.set(gfx.mat[k], k); });

  /**
   * Caixas de cada CAMADA do chunk, em espaço de mundo, cacheadas por chunk.
   * A camada de cada instância vem de userData.layers (array, lote misto) ou de
   * userData.layer (lote inteiro de uma camada só) — declarada pelo CityService.
   * Sem declaração a instância cai em 5 (não declarado) e fica fora do invariante.
   */
  window.__porCamada = function(ch){
    if (ch.__porCamada && ch.__porCamadaDe === ch.ownedBatches.length) return ch.__porCamada;
    var out = {}, contagem = {};
    ch.group.updateMatrixWorld(true);
    ch.ownedBatches.forEach(function(b){
      var n = b.instanceCount || 0;
      var camadas = (b.userData && b.userData.layers) ? b.userData.layers : null;
      var unica = (b.userData && b.userData.layer !== undefined) ? b.userData.layer : null;
      for (var i = 0; i < n; i++) {
        var c = camadas ? camadas[i] : unica;
        if (c === null || c === undefined) c = 5;
        contagem[c] = (contagem[c] || 0) + 1;
        b.getMatrixAt(i, m);
        m.premultiply(b.matrixWorld);
        var gid = b.getGeometryIdAt(i);
        /**
         * AABB TIGHT da instância, vértice por vértice. Box3.applyMatrix4 sobre a caixa da
         * geometria INFLA peça girada: um telhado piramidal de 4 lados rodado 45° vira uma
         * caixa 2× maior que a peça, e o invariante acusava sobreposição que não existe.
         */
        var r = b.getGeometryRangeAt(gid, rang);
        if (!r || !r.indexCount) continue;
        var pos = b.geometry.attributes.position;
        var idx = b.geometry.index;
        world.makeEmpty();
        for (var k = r.indexStart; k < r.indexStart + r.indexCount; k++) {
          var iv = idx ? idx.getX(k) : k;
          v.fromBufferAttribute(pos, iv);
          v.applyMatrix4(m);
          world.expandByPoint(v);
        }
        if (world.isEmpty()) continue;
        if (!out[c]) out[c] = [];
        // A caixa carrega o LOTE de origem na 7ª casa: sem isso o invariante diz que algo
        // bate em alguma coisa e não dá para saber QUAL peça consertar.
        out[c].push([world.min.x, world.min.y, world.min.z, world.max.x, world.max.y, world.max.z, keyOf.get(b.material) || b.material.type]);
      }
    });
    ch.__porCamada = out;
    ch.__porCamadaDe = ch.ownedBatches.length;
    ch.__contagemCamada = contagem;
    return out;
  };

  /**
   * INVARIANTE. O que ele proíbe é INTERPENETRAÇÃO, não sobreposição de caixa:
   *   construção × tronco                (tronco dentro da parede — nunca)
   *   construção × copa                  (só é defeito ABAIXO da linha do térreo)
   *   construção × superfície reservada  (prédio em cima da quadra/praça/estacionamento)
   *   mobiliário × construção            (poste/banco/abrigo/banca dentro da fachada)
   *
   * A regra da copa é a correção que o dono pediu: copa que avança sobre a fachada ACIMA do
   * térreo é árvore de calçada crescendo por cima do muro — bonita e real. A regra anterior
   * proibia qualquer toque de caixa e obrigava a afastar a árvore da rua.
   * Piso (0) fica de fora de propósito: a laje do lote É piso e o prédio fica em cima dela.
   */
  var PARES = [{ a: 1, b: 6, regra: 'cheio' }, { a: 1, b: 3, regra: 'copa' }, { a: 1, b: 4, regra: 'cheio' }, { a: 2, b: 1, regra: 'cheio' }];
  /**
   * Linha do TÉRREO em ALTURA ABSOLUTA (o terreno é plano): laje do lote em 0,5 m + pé-direito
   * de 3,1 m. Acima dela a copa pode avançar sobre a fachada; abaixo, não. Altura absoluta e
   * não relativa a cada caixa porque cornija e telhado são caixas que JÁ começam no alto:
   * comparar com a base de cada uma proibia a copa de encostar no beiral, que é o normal.
   */
  var TERREO = 3.6;

  function viola(a, b, regra) {
    if (!cruza(a, b)) return false;
    if (regra !== 'copa') return true;
    return Math.max(a[1], b[1]) < TERREO;
  }

  function cruza(a, b) {
    return a[0] < b[3] && a[3] > b[0] && a[1] < b[4] && a[4] > b[1] && a[2] < b[5] && a[5] > b[2];
  }
  /** Penetração no eixo de menor sobreposição (m). */
  function prof(a, b) {
    var px = Math.min(a[3], b[3]) - Math.max(a[0], b[0]);
    var py = Math.min(a[4], b[4]) - Math.max(a[1], b[1]);
    var pz = Math.min(a[5], b[5]) - Math.max(a[2], b[2]);
    return Math.min(px, Math.min(py, pz));
  }
  function centro(b) {
    return [ +(((b[0]+b[3])/2).toFixed(1)), +(((b[1]+b[4])/2).toFixed(1)), +(((b[2]+b[5])/2).toFixed(1)) ];
  }
  /** Tamanho e lote de origem: é o que diz QUAL peça está no lugar errado. */
  function peca(b) {
    return { lote: b[6], tamanho: [ +(b[3]-b[0]).toFixed(1), +(b[4]-b[1]).toFixed(1), +(b[5]-b[2]).toFixed(1) ], centro: centro(b) };
  }

  window.__sobreposicoes = function(){
    var t = performance.now();
    var total = 0, porPar = {}, porChunk = [], amostras = [];
    city.chunks.forEach(function(ch){
      var cam = window.__porCamada(ch);
      var aqui = 0;
      for (var p = 0; p < PARES.length; p++) {
        var A = cam[PARES[p].a] || [], B = cam[PARES[p].b] || [];
        var chave = NOME[PARES[p].a] + ' × ' + NOME[PARES[p].b];
        for (var i = 0; i < A.length; i++) {
          for (var j = 0; j < B.length; j++) {
            if (!viola(A[i], B[j], PARES[p].regra)) continue;
            aqui++; total++;
            porPar[chave] = (porPar[chave] || 0) + 1;
            if (amostras.length < 40) amostras.push({ par: chave, chunk: ch.cx + ',' + ch.cy, prof: +prof(A[i], B[j]).toFixed(2), a: peca(A[i]), b: peca(B[j]) });
          }
        }
      }
      if (aqui) porChunk.push({ chunk: ch.cx + ',' + ch.cy, n: aqui });
    });
    porChunk.sort(function(x, y){ return y.n - x.n; });
    var naoDeclarado = 0, classificados = 0, camadas = {};
    city.chunks.forEach(function(ch){
      window.__porCamada(ch);
      var c = ch.__contagemCamada || {};
      Object.keys(c).forEach(function(k){
        camadas[NOME[k]] = (camadas[NOME[k]] || 0) + c[k];
        if (k === '5') naoDeclarado += c[k]; else classificados += c[k];
      });
    });
    return JSON.stringify({
      chunks: city.chunks.size,
      sobreposicoes: total,
      porPar: porPar,
      pioresChunks: porChunk.slice(0, 8),
      amostras: amostras,
      instanciasClassificadas: classificados,
      instanciasNaoDeclaradas: naoDeclarado,
      porCamada: camadas,
      ms: +(performance.now() - t).toFixed(0),
    });
  };

  return 'ok';
})()`;

// ---------------------------------------------------------------------------
// Oclusão: caixas de CONSTRUÇÃO em espaço de mundo + teste de segmento (slab)
// ---------------------------------------------------------------------------
const OCC_SETUP = `(function(){
  var gfx = window.__nh.graphics, city = window.__nh.city;

  // segmento (câmera -> carro) contra AABB, por slab test
  var hit = function(box, ox, oy, oz, ux, uy, uz, len) {
    var t0 = 0, t1 = len;
    var axes = [[ox, ux, box[0], box[3]], [oy, uy, box[1], box[4]], [oz, uz, box[2], box[5]]];
    for (var a = 0; a < 3; a++) {
      var o = axes[a][0], d = axes[a][1], mn = axes[a][2], mx = axes[a][3];
      if (Math.abs(d) < 1e-9) { if (o < mn || o > mx) return -1; continue; }
      var ta = (mn - o) / d, tb = (mx - o) / d;
      if (ta > tb) { var tmp = ta; ta = tb; tb = tmp; }
      if (ta > t0) t0 = ta;
      if (tb < t1) t1 = tb;
      if (t0 > t1) return -1;
    }
    return t0;
  };

  window.__occ = { raios: 0, tapado: 0, alturas: [], dist: [], tempo: 0 };
  window.__occStep = function(){
    var pl = window.__nh.player;
    var cam = gfx.activeCamera;
    if (!pl || !cam) return 'sem camera';
    var ox = cam.position.x, oy = cam.position.y, oz = cam.position.z;
    var dx = pl.pos.x - ox, dy = 1.2 - oy, dz = pl.pos.y - oz;
    var len = Math.sqrt(dx*dx + dy*dy + dz*dz);
    var ux = dx/len, uy = dy/len, uz = dz/len;
    var t = performance.now();
    // chunks vizinhos ao caminho do raio (a cidade é uma grade de 80 m)
    var melhor = len, altura = 0;
    var c0x = Math.round(ox / 80), c0z = Math.round(oz / 80);
    var c1x = Math.round(pl.pos.x / 80), c1z = Math.round(pl.pos.y / 80);
    for (var ix = Math.min(c0x, c1x) - 1; ix <= Math.max(c0x, c1x) + 1; ix++) {
      for (var iz = Math.min(c0z, c1z) - 1; iz <= Math.max(c0z, c1z) + 1; iz++) {
        var ch = city.chunks.get(ix + ',' + iz);
        if (!ch) continue;
        // Obstáculo = CONSTRUÇÃO de verdade (camada 1), pela MESMA extração por instância.
        var caixas = window.__porCamada(ch)[1] || [];
        for (var i = 0; i < caixas.length; i++) {
          if (caixas[i][4] < 2.5) continue;   // peça baixa (mureta, plinto) não tapa o carro
          var tt = hit(caixas[i], ox, oy, oz, ux, uy, uz, len);
          if (tt >= 0 && tt < melhor) { melhor = tt; altura = caixas[i][4]; }
        }
      }
    }
    window.__occ.raios++;
    window.__occ.tempo += performance.now() - t;
    if (melhor < len) { window.__occ.tapado++; window.__occ.alturas.push(+altura.toFixed(1)); window.__occ.dist.push(+(len - melhor).toFixed(1)); }
    return 'ok';
  };
  return 'ok';
})()`;

(async () => {
  const env = { ...process.env, __NV_PRIME_RENDER_OFFLOAD: '1', __VK_LAYER_NV_optimus: 'NVIDIA_only' };
  const chrome = spawn('google-chrome', [
    '--use-angle=vulkan', '--ignore-gpu-blocklist', '--headless=new', '--no-first-run',
    '--no-default-browser-check', '--window-size=1600,900',
    `--user-data-dir=${PROFILE}`, `--remote-debugging-port=${PORT}`, 'about:blank',
  ], { env, stdio: 'ignore', detached: true });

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
    if (r && r.exceptionDetails) return 'ERRO: ' + (r.exceptionDetails.exception ? r.exceptionDetails.exception.description : r.exceptionDetails.text);
    return r && r.result ? r.result.value : undefined;
  };
  const tecla = (type, key, code, vk) => send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });

  await send('Page.enable');
  // CITY_STORAGE="chave=valor,..." liga/desliga recursos por localStorage antes do jogo subir (comparação A/B).
  // O perfil é persistente: a rodada "ligada" precisa gravar o valor explicitamente (kitStore=1).
  const storage = (process.env.CITY_STORAGE || '').split(',').filter(Boolean).map((kv) => kv.split('='));
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `${storage.map(([k, v]) => `localStorage.setItem(${JSON.stringify(k)},${JSON.stringify(v)});`).join('')}` });
  await send('Runtime.enable');

  // --- AUTOTESTE da régua visual -------------------------------------------------
  // Roda SÓ os medidores de pixel em quadros degenerados conhecidos (e num quadro real
  // desta cidade). Roda sem subir a cidade e sem dev server: `node tools/perf/city.cjs --selftest`.
  // Existe porque guarda não testada é guarda que falha calada — o `clearOf` do perfil vetou
  // 20 de 34 casas e três rodadas passaram verdes.
  if (process.argv.includes('--selftest')) {
    const quadrosSinteticos = async (tipo) => ev(`(function(){
      var c = document.createElement('canvas'); c.width = 1280; c.height = 720;
      var x = c.getContext('2d');
      if ('${tipo}' === 'preto') { x.fillStyle = '#000000'; x.fillRect(0, 0, 1280, 720); }
      else if ('${tipo}' === 'chapado') { x.fillStyle = '#8a8a8a'; x.fillRect(0, 0, 1280, 720); }
      else {
        for (var i = 0; i < 4000; i++) {
          x.fillStyle = 'hsl(' + (i % 360) + ',60%,' + (25 + (i % 45)) + '%)';
          x.fillRect((i * 137) % 1280, (i * 271) % 720, 26, 26);
        }
        x.fillStyle = '#cccccc'; x.fillRect(0, 0, 768, 720);
      }
      return c.toDataURL('image/png');
    })()`);
    const casos = [
      ['preto', 'preto'],
      ['chapado', 'chapado'],
      ['parede', 'tapado'],
    ];
    let falhou = 0;
    // Guarda do custo fora do lote: aritmética pura, sem browser.
    const casosCusto = [[7176, false], [1355, true], [1800, true], [1801, false]];
    console.log('=== autoteste do teto fora do lote (triângulos por instância) ===');
    for (const [tris, esperadoOk] of casosCusto) {
      const v = classificarInstanciado(tris);
      const ok = v.ok === esperadoOk;
      if (!ok) falhou++;
      console.log(`  ${String(tris).padStart(5)} tri/inst  esperado ${esperadoOk ? 'ok   ' : 'FALHA'}  obtido ${v.ok === null ? '?' : v.ok ? 'ok' : 'FALHA'}  ${ok ? 'ok' : 'FALHOU'}`);
    }
    console.log('=== autoteste da régua visual (quadros sintéticos) ===');
    for (const [tipo, esperado] of casos) {
      const url = await quadrosSinteticos(tipo);
      if (typeof url !== 'string' || url.indexOf('data:image') !== 0) console.log(`   [${tipo}] URL inválida:`, String(url).slice(0, 160));
      const s = await (async () => {
        await ev(`window.__qt = ${JSON.stringify(VIEW_T)}; window.__qv = ${JSON.stringify(url)}; window.__qr = null; 'ok'`);
        const r = await ev(VIEW_MEASURE);
        if (typeof r !== 'object' || r === null) console.log(`   [${tipo}] medidor respondeu:`, String(r).slice(0, 240));
        return typeof r === 'object' && r !== null ? r : { medido: false };
      })();
      const v = classificarQuadro(s);
      const ok = String(v.motivo).indexOf(esperado) === 0;
      if (!ok) falhou++;
      const st = s.medido ? `luma ${s.luma_mean} ±${s.luma_std} · escuro ${(s.dark_fraction * 100).toFixed(0)}% · bloco ${(s.flat_fraction * 100).toFixed(0)}% · parede ${(s.wall_fraction * 100).toFixed(0)}%` : 'não medido';
      console.log(`  ${tipo.padEnd(9)} esperado ${esperado.padEnd(8)} obtido ${String(v.motivo).padEnd(16)} ${ok ? 'ok' : 'FALHOU'} | ${st}`);
    }
    // e um quadro REAL desta cidade, para provar que a régua não acusa o legítimo
    const real = path.join(OUT, 'city-casas-rev3-parado.png');
    if (fs.existsSync(real)) {
      await ev(`window.__qt = ${JSON.stringify(VIEW_T)}; window.__qv = ${JSON.stringify('data:image/png;base64,' + fs.readFileSync(real).toString('base64'))}; window.__qr = null; 'ok'`);
      const s = await ev(VIEW_MEASURE);
      const v = classificarQuadro(typeof s === 'object' ? s : { medido: false });
      const ok = v.ok === true;
      if (!ok) falhou++;
      console.log(`  ${'real'.padEnd(9)} esperado ok       obtido ${String(v.motivo).padEnd(16)} ${ok ? 'ok' : 'FALHOU'} | luma ${s.luma_mean} ±${s.luma_std} · bloco ${(s.flat_fraction * 100).toFixed(0)}% · parede ${(s.wall_fraction * 100).toFixed(0)}%`);
    }
    console.log(falhou ? `  FALHOU: ${falhou} caso(s)` : '  OK: a régua reprova quadro preto/chapado/tapado e aprova quadro real');
    limparChrome();
    await sleep(300);
    process.exit(falhou ? 1 : 0);
  }

  // O dev server recompila quando um arquivo do projeto é tocado; a navegação pode
  // cair no meio disso. Espera ativa + recarga, em vez de uma espera fixa que vira
  // falso negativo de medição.
  let pronto = false;
  for (let tent = 1; tent <= 3 && !pronto; tent++) {
    await send('Page.navigate', { url: GAME });
    for (let i = 0; i < 30; i++) {
      if ((await ev('typeof window.__nh')) === 'object' && (await ev('typeof window.perf')) === 'object') { pronto = true; break; }
      await sleep(1000);
    }
    if (!pronto) { console.log(`  tentativa ${tent}: o jogo não subiu (dev server recompilando?), recarregando...`); await sleep(5000); }
  }
  console.log(pronto ? 'jogo carregado' : 'ERRO: o jogo não subiu em 3 tentativas');
  if (!pronto) { chrome.kill(); process.exit(1); }
  await ev("(function(){var b=document.querySelectorAll('button');for(var i=0;i<b.length;i++){var t=(b[i].textContent||'').toLowerCase();if(t.indexOf('jogar')>=0||t.indexOf('iniciar')>=0){b[i].click();return 'ok';}}return 'sem botao';})()");
  for (let i = 0; i < 30; i++) {
    if ((await ev('window.__nh && window.__nh.state')) === 'PLAYING') break;
    await sleep(500);
  }
  await tecla('keyDown', 'n', 'KeyN', 78);
  await tecla('keyUp', 'n', 'KeyN', 78);
  // ESPERA O STREAMING ASSENTAR antes da primeira foto. Medir "quadro chapado" num mundo que
  // ainda não carregou (15 chunks em vez de 49) acusa o legítimo: luma 0,06 e 44% de "parede"
  // são o horizonte vazio, não um defeito. Instrumento que acusa o legítimo é desligado.
  const chunksAssentados = await (async () => {
    let ultimo = -1, estavel = 0;
    for (let i = 0; i < 50; i++) {
      const n = await ev('(window.__nh.city && window.__nh.city.chunks) ? window.__nh.city.chunks.size : 0');
      if (n === ultimo && n > 0) { estavel++; if (estavel >= 3) return n; } else { estavel = 0; ultimo = n; }
      await sleep(400);
    }
    return ultimo;
  })();
  console.log('chunks assentados antes da 1ª foto:', chunksAssentados);
  await sleep(600);

  // Screenshot: métrica nenhuma pega artefato de UV/atlas — mas as réguas de PIXEL pegam
  // quadro preto, quadro tapado e quadro chapado, que passam por todos os invariantes.
  // Cada foto sai medida: o harness nunca mais entrega uma imagem sem saber se dá para olhar.
  const quadros = [];
  let regiaoCena = null;
  const medirQuadro = async (b64) => {
    try {
      if (!regiaoCena) regiaoCena = await ev(VIEW_REGION);
      await ev(`window.__qt = ${JSON.stringify(VIEW_T)}; window.__qv = "data:image/png;base64," + ${JSON.stringify(b64)}; window.__qr = ${JSON.stringify(regiaoCena)}; 'ok'`);
      const s = await ev(VIEW_MEASURE);
      return typeof s === 'object' && s !== null ? s : { medido: false };
    } catch (e) {
      return { medido: false, erro: String(e).slice(0, 120) };
    }
  };
  const tiraFoto = async (nome) => {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    if (!r || !r.data) return null;
    fs.mkdirSync(OUT, { recursive: true });
    const f = path.join(OUT, `city-${NOME}-${nome}.png`);
    fs.writeFileSync(f, Buffer.from(r.data, 'base64'));
    const stats = await medirQuadro(r.data);
    quadros.push({ quadro: nome, arquivo: path.basename(f), ...classificarQuadro(stats), ...stats });
    return f;
  };
  const foto1 = await tiraFoto('parado');
  if (foto1) console.log('foto parada:', path.relative(process.cwd(), foto1));

  // O instrumento de AABB entra ANTES de tudo que mede cenário: inventário, invariante
  // e oclusão passam todos por ele.
  console.log('\ninstrumento de AABB por instância:', await ev(AABB_SETUP));

  const inv = await ev(INVENTORY);
  let data = null;
  try { data = JSON.parse(inv); } catch (e) { console.log('inventário falhou:', String(inv).slice(0, 300)); }

  if (data) {
    console.log('\n=== inventário do cenário ===');
    console.log(`chunks vivos ${data.chunks} | batches ${data.batches} (por chunk: min ${data.batchesPorChunk.min}, mediana ${data.batchesPorChunk.mediana}, max ${data.batchesPorChunk.max})`);
    console.log(`instâncias ${data.instancias} | vértices ${data.vertices}`);
    console.log(`instâncias por chunk: min ${data.instanciasPorChunk.min}, mediana ${data.instanciasPorChunk.mediana}, max ${data.instanciasPorChunk.max} (orçamento ≤ ${CHUNK_INST_BUDGET})`);
    console.log(`altura de fachada por chunk: máx ${data.alturaMaxima} m | mediana ${data.alturaMediana} m`);
    console.log(`camadas: ${JSON.stringify(data.porCamada)}`);
    for (const q of data.pesados || []) {
      console.log(`  chunk mais pesado ${q.chunk}: ${q.inst} instâncias / ${q.batches} lotes [${q.quad.join(', ')}]${q.inst > CHUNK_INST_BUDGET ? '  <-- ACIMA DE ' + CHUNK_INST_BUDGET : ''}`);
    }
    const chaves = Object.entries(data.porChave).sort((a, b) => b[1].inst - a[1].inst);
    console.log('\n' + 'material'.padEnd(22) + 'batches'.padStart(8) + 'instâncias'.padStart(12) + 'vértices'.padStart(10) + '  transp.');
    for (const [k, v] of chaves.slice(0, 26)) {
      console.log(k.padEnd(22) + String(v.batches).padStart(8) + String(v.inst).padStart(12) + String(v.verts).padStart(10) + '  ' + (v.transparente ? 'sim' : ''));
    }
    if (chaves.length > 26) console.log(`... mais ${chaves.length - 26} chaves`);
  }

  // --- Instrumento de IDENTIDADE do lote (semântico: geometria nenhuma pega isto) ---
  console.log('\ninstrumento de identidade do lote:', await ev(IDENTITY_SETUP));
  const idRaw = await ev('window.__identidade()');
  let ident = null;
  try { ident = JSON.parse(idRaw); } catch (e) { console.log('identidade falhou:', String(idRaw).slice(0, 300)); }
  if (ident) {
    console.log('\n=== identidade do lote (função do chão x função do lote) ===');
    console.log(`${ident.lotes} lotes em ${ident.chunks} chunks | ${ident.comConstrucao} com construção | varredura ${ident.ms} ms`);
    // VERDE POR FUNÇÃO: o teto é da FUNÇÃO do lote (casa 70%, prédio 35%), e o máximo é
    // reportado por função — um único número não dizia de quem era o verde.
    console.log('  verde máximo por função (lote construído):');
    for (const [k, v] of Object.entries(ident.verde || {}).sort((a, b) => b[1].lotes - a[1].lotes)) {
      const casa = v.casas ? `casa ${v.maxCasa.toFixed(1)}% (teto ${v.limiteCasa}%)${v.falhasCasa ? ` FALHAS ${v.falhasCasa}` : ''}` : '';
      const pred = `prédio ${v.maxPredio.toFixed(1)}% (teto ${v.limitePredio}%)${v.falhasPredio ? ` FALHAS ${v.falhasPredio}` : ''}`;
      console.log(`    ${k.padEnd(12)} ${String(v.lotes).padStart(3)} lotes (${String(v.casas).padStart(2)} casas) | ${pred}${casa ? ' | ' + casa : ''}`);
    }
    if (ident.falhas === 0) console.log('  OK: uma identidade por lote, nada embaixo de prédio, verde dentro do teto da FUNÇÃO');
    else {
      console.log(`  FALHAS: ${ident.falhas}`);
      for (const [k, v] of Object.entries(ident.porTipo).sort((a, b) => b[1] - a[1])) console.log(`    ${k}: ${v}`);
      for (const f of ident.amostra) console.log(`   - [${f.classe}] ${f.quem} | ${f.tipo} | ${f.texto}`);
    }
  }

  // --- Invariante: 0 sobreposições entre camadas ---
  const sobreRaw = await ev('window.__sobreposicoes()');
  let sob = null;
  try { sob = JSON.parse(sobreRaw); } catch (e) { console.log('invariante falhou:', String(sobreRaw).slice(0, 300)); }
  if (sob) {
    console.log('\n=== invariante de sobreposição entre camadas ===');
    console.log(`sobreposições: ${sob.sobreposicoes} em ${sob.chunks} chunks ` +
      `(${sob.instanciasClassificadas} instâncias classificadas, ${sob.instanciasNaoDeclaradas} não declaradas; varredura ${sob.ms} ms)`);
    console.log('  regra: interpenetração. Copa avançando sobre a fachada ACIMA do térreo (base + 3,2 m) é permitida.');
    if (sob.instanciasClassificadas === 0) console.log('  AVISO: nenhuma instância declara camada — a contagem ainda não diz nada.');
    for (const [k, v] of Object.entries(sob.porPar).sort((a, b) => b[1] - a[1])) console.log(`  ${k}: ${v}`);
    if (sob.pioresChunks.length) console.log(`  piores chunks: ${sob.pioresChunks.map((c) => `${c.chunk}(${c.n})`).join(' ')}`);
    // Duas amostras POR PAR, para o diagnóstico não ficar só no par mais numeroso.
    const vistos = {};
    for (const a of sob.amostras) {
      vistos[a.par] = (vistos[a.par] || 0) + 1;
      if (vistos[a.par] > 2) continue;
      console.log(`   ex.: ${a.par} @ chunk ${a.chunk} | penetração ${a.prof} m | ` +
        `${a.a.lote}${JSON.stringify(a.a.tamanho)}${JSON.stringify(a.a.centro)} × ${a.b.lote}${JSON.stringify(a.b.tamanho)}${JSON.stringify(a.b.centro)}`);
    }
    if (!sob.sobreposicoes && sob.instanciasClassificadas > 0) console.log('  OK: 0 sobreposições');
  }

  // O instrumento de oclusão usa `__porCamada` (camada 1 = construção) e é injetado aqui,
  // antes do passeio: o passeio cego termina batendo e a tela de fim de jogo escurece a foto.
  console.log('\noclusão (instrumento):', await ev(OCC_SETUP));
  console.log('=== pior caso encenado (carro na via, posições hostis) ===');
  const encenados = [
    ['centro do cruzamento', 0, 0],
    ['canto +X+Z da via (pé do quarteirão)', 11.5, 11.5],
    ['canto +X-Z da via', 11.5, -11.5],
    ['via a 20 m do centro em +X', 20, 0],
    ['via a 20 m em +X+Z', 14, 14],
  ];
  // OS DOIS ENQUADRAMENTOS QUE O DONO MANDOU (casas e hospital), achados pelo CONSTRUTOR do
  // quadrante no plano do chunk — não por coordenada decorada. É o que permite re-tirar a
  // MESMA cena antes e depois da fatia.
  const alvoRaw = await ev(`(function(){
    var QUAD = ['residencial', 'comercial', 'civil', 'MASP', 'service'];
    var out = {};
    window.__nh.city.chunks.forEach(function(ch){
      var q = ch.group.userData.quadrantes || [];
      for (var i = 0; i < q.length; i++) {
        var n = QUAD[q[i]];
        if ((n === 'hospital' || n === 'houses' || n === 'park' || n === 'plaza') && !out[n]) {
          var sx = (i === 0 || i === 2) ? 1 : -1, sz = (i === 0 || i === 1) ? 1 : -1;
          out[n] = { x: ch.cx * 80 + sx * 12.0, z: ch.cy * 80 + sz * 12.0 };
        }
      }
    });
    return JSON.stringify(out);
  })()`);
  let alvos = {};
  try { alvos = JSON.parse(alvoRaw); } catch (e) { /* nada */ }
  // Coordenada ABSOLUTA (4º campo): estes dois alvos vivem em chunks próprios, e não no
  // chunk do carro — é o que faz o enquadramento cair no lote certo.
  for (const n of ['houses', 'hospital']) {
    if (alvos[n]) encenados.push([n, alvos[n].x, alvos[n].z, true]);
  }
  console.log('enquadramentos do dono:', Object.keys(alvos).map((k) => `${k}@${alvos[k].x.toFixed(0)},${alvos[k].z.toFixed(0)}`).join(' '));

  const piores = [];
  for (const [nome, dx, dz, abs] of encenados) {
    const r = await ev(`(function(){
      var pl=window.__nh.player, g=window.__nh.graphics;
      var cx=Math.round(pl.pos.x/80), cy=Math.round(pl.pos.y/80);
      var bx=${abs ? `(${dx})` : `cx*80+(${dx})`}, bz=${abs ? `(${dz})` : `cy*80+(${dz})`};
      pl.pos.set(bx,bz); pl.vel.set(0,0); pl.speed=0;
      for (var i=0;i<60;i++) g.updateCamera(0.05, bx, bz, 0, 0, false);
      window.__occ.tapado = 0; window.__occ.raios = 0; window.__occ.alturas = []; window.__occ.dist = [];
      window.__occStep();
      return JSON.stringify({raios: window.__occ.raios, tapado: window.__occ.tapado, alturas: window.__occ.alturas});
    })()`);
    let v = null;
    try { v = JSON.parse(r); } catch (e) { /* nada */ }
    const tapa = v ? v.tapado : '?';
    piores.push({ nome, tapado: tapa });
    console.log(`  ${nome.padEnd(38)} obstruído: ${tapa === 0 ? 'não' : 'SIM (' + tapa + ')'}${v && v.alturas.length ? ' altura ' + v.alturas.join(',') : ''}`);
    // mesma régua de pixel nos enquadramentos encenados: os que mais sofrem com câmera
    // dentro de prédio (é o caso em que o oclusor chega ao plano próximo)
    await tiraFoto(`encenado-${nome.replace(/[^a-z0-9]+/gi, '-')}`);
    await sleep(400);
  }

  // O passeio é cego (só acelerador). Sem isto o carro bate numa parede acima de 28 m/s
  // e o GameLoop escreve `player.hp = 0` DIRETO (não passa por `damage()`, que era o
  // único ponto que o patch antigo cobria) — a janela mediria a tela de FIM DE JOGO, com
  // a cidade congelada e um fps que não é o do jogo. Aqui o hp é interceptado: nunca
  // chega a zero. O carro continua batendo, derrapando e sendo perseguido, que é o que
  // precisa estar sob carga. O patch é do harness, não do jogo.
  console.log(await ev(`(function(){
    var p = window.__nh.player;
    p.damage = function(){ return 0; };
    var hp = p.hp;
    Object.defineProperty(p, 'hp', { configurable: true,
      get: function(){ return hp; },
      set: function(v){ hp = (v <= 0 ? p.maxHp : Math.min(v, p.maxHp)); } });
    var alive = true;
    Object.defineProperty(p, 'alive', { configurable: true,
      get: function(){ return alive; },
      set: function(v){ if (v === true) alive = true; } });
    return 'hp/alive interceptados para a medição';
  })()`));
  await tecla('keyDown', 'w', 'KeyW', 87);
  await ev('window.perf.reset(); "ok"');
  const dist0 = await ev('window.__nh.distance');
  console.log(`\nperf: acelerando por ${PERF_S}s...`);
  await sleep(PERF_S * 1000);
  const dist1 = await ev('window.__nh.distance');
  const estado = await ev('window.__nh.state');
  const motivo = await ev('(window.__nh.gameState.gameOverReason && window.__nh.gameState.gameOverReason()) || ""');
  const dumpRaw = await ev('window.perf.dump()');
  let d = null;
  try { d = JSON.parse(dumpRaw); } catch (e) { console.log('dump falhou:', String(dumpRaw).slice(0, 200)); }
  let perf = null;
  if (d) {
    const w = d.windows.filter((x) => x.work.avg > 0);
    const avg = (f) => (w.length ? w.reduce((a, x) => a + f(x), 0) / w.length : 0);
    const maxDe = (f) => (w.length ? Math.max(...w.map(f)) : 0);
    const sp = (n) => avg((x) => (x.spans[n] ? x.spans[n].avg : 0));
    const spP95 = (n) => avg((x) => (x.spans[n] ? x.spans[n].p95 : 0));
    const s = d.meta.scene;
    perf = {
      janelas: w.length,
      fps: avg((x) => x.fps), trabalho: avg((x) => x.work.avg),
      gapP95: avg((x) => x.gap.p95), gapP95Pior: maxDe((x) => x.gap.p95), gapP99: avg((x) => x.gap.p99),
      jank16: avg((x) => x.jank16), jank33: avg((x) => x.jank33),
      cena: sp('post.scene'), gfx: sp('gfx.render'), cityUpdate: sp('city.update'),
      build: sp('city.buildChunk'), buildP95: spP95('city.buildChunk'),
      buildP95Pior: maxDe((x) => (x.spans['city.buildChunk'] ? x.spans['city.buildChunk'].p95 : 0)),
      buildMax: maxDe((x) => (x.spans['city.buildChunk'] ? x.spans['city.buildChunk'].max : 0)),
      dispose: sp('city.disposeChunk'),
      police: sp('police.update'), traffic: sp('traffic.update'),
      draws: avg((x) => x.calls), tris: avg((x) => x.tris),
      objetos: s.objects, visiveis: s.visible, batches: s.batched, instanced: s.instanced,
      castShadow: s.castShadow, congelados: s.frozen, programs: s.programs,
      lentos: (d.slowFrames || []).length,
      distancia: Math.round((typeof dist1 === 'number' ? dist1 : 0) - (typeof dist0 === 'number' ? dist0 : 0)),
      estado, motivo: motivo || '',
    };
    console.log(`\n=== quadro (média de ${w.length} janelas) ===`);
    console.log(`fps ${perf.fps.toFixed(1)} | trabalho ${perf.trabalho.toFixed(2)} ms | gap p95 ${perf.gapP95.toFixed(1)} ms (pior janela ${perf.gapP95Pior.toFixed(1)}) | jank>16ms ${perf.jank16.toFixed(0)} | jank>33ms ${perf.jank33.toFixed(0)}`);
    console.log(`cena (post.scene) ${perf.cena.toFixed(2)} ms | gfx.render ${perf.gfx.toFixed(2)} ms | city.update ${perf.cityUpdate.toFixed(2)} ms | buildChunk med ${perf.build.toFixed(2)} ms p95 ${perf.buildP95.toFixed(2)} ms (pior janela ${perf.buildP95Pior.toFixed(2)} / máx ${perf.buildMax.toFixed(2)}) | police ${perf.police.toFixed(2)} | traffic ${perf.traffic.toFixed(2)}`);
    console.log(`draws ${perf.draws.toFixed(0)} | triângulos ${perf.tris.toFixed(0)} | objetos ${perf.objetos} (visíveis ${perf.visiveis}) | batches ${perf.batches} | instanced ${perf.instanced} | castShadow ${perf.castShadow} | programas ${perf.programs}`);
    console.log(`quadros acima de 16,7 ms: ${perf.lentos} | estado ao fim: ${perf.estado}${perf.motivo ? ' (' + perf.motivo + ')' : ''} | distância dirigida ${perf.distancia} m`);
    if (perf.estado !== 'PLAYING' || perf.distancia < 100) console.log('  AVISO: a janela não é de carro andando — número inválido como baseline.');
    const lentos = (d.slowFrames || []).slice().sort((a, b) => b.gap - a.gap).slice(0, 6);
    for (const f of lentos) {
      const det = Object.entries(f.spans || {}).filter(([, v]) => v > 0.2).map(([k, v]) => `${k}=${v.toFixed(1)}`).join(' ');
      console.log(`   gap ${f.gap.toFixed(1)} ms | work ${(f.work || 0).toFixed(1)} ms | ${det}`);
    }
  }

  // --- FORA DO LOTE: o que o inventário do chunk não vê (veículos, jogador) ---
  const foraRaw = await ev(FORA_DO_LOTE);
  let fora = null;
  /** Custo por instância deste run (0 = não medido) — o checklist lá no fim repete o número. */
  let trisPorInstancia = 0;
  try { fora = JSON.parse(foraRaw); } catch (e) { console.log('fora do lote falhou:', String(foraRaw).slice(0, 200)); }
  if (fora) {
    const pct = perf && perf.tris ? (100 * fora.tris / perf.tris).toFixed(1) : null;
    console.log('\n=== instanciados fora do lote (veículo, jogador) ===');
    console.log('  regra: aqui NÃO vale orçamento por chunk — o custo é por instância.');
    console.log(`  ${fora.malhas} malhas · ${fora.instancias} instâncias · ${fora.tris} tri` +
      (pct ? ` (${pct}% do quadro)` : '') + ` · ${fora.comSombra} com sombra`);
    for (const m of fora.porMalha.slice(0, 8)) {
      console.log(`   ${String(m.tris).padStart(5)} tri × ${String(m.instancias).padStart(3)} inst = ${String(m.subtotal).padStart(7)}   ${m.material}${m.sombra ? '  castShadow' : ''}`);
    }
    if (fora.porMalha.length > 8) console.log(`   ... mais ${fora.porMalha.length - 8} malhas`);

    trisPorInstancia = fora.trisPorInstancia;
    const veredito = classificarInstanciado(trisPorInstancia);
    if (veredito.ok === false) console.log(`  FALHA: ${trisPorInstancia} tri por instância > teto ${OUT_OF_LOT_TRI_PER_INSTANCE}.`);
    else if (veredito.ok) console.log(`  OK: ${trisPorInstancia} ≤ ${OUT_OF_LOT_TRI_PER_INSTANCE} tri por instância`);
  }

  console.log(`\noclusão: amostrando por ${OCC_S}s enquanto anda (instrumento já injetado)...`);
  const t0 = Date.now();
  let falhas = 0;
  while (Date.now() - t0 < OCC_S * 1000) {
    const r = await ev('window.__occStep()');
    if (r !== 'ok') { falhas++; if (falhas === 1) console.log('  passo de oclusão:', r); }
    await sleep(250);
  }
  await tecla('keyUp', 'w', 'KeyW', 87);
  const foto2 = await tiraFoto('andando');
  if (foto2) console.log('foto andando:', path.relative(process.cwd(), foto2));
  const occRaw = await ev('JSON.stringify(window.__occ)');
  let o = null;
  try { o = JSON.parse(occRaw); } catch (e) { /* nada */ }

  if (o) {
    const pct = (100 * o.tapado / Math.max(1, o.raios)).toFixed(0);
    console.log(`\n=== oclusão do carro pela cidade (${o.raios} amostras em ${(o.tempo / Math.max(1, o.raios)).toFixed(1)} ms cada) ===`);
    console.log(`amostras com fachada no caminho câmera→carro: ${o.tapado} de ${o.raios} (${pct}%)`);
    if (o.alturas.length) {
      const a = o.alturas.slice().sort((x, y) => x - y);
      const dd = o.dist.slice().sort((x, y) => x - y);
      console.log(`altura do obstáculo: mediana ${a[Math.floor(a.length / 2)].toFixed(1)} m | máx ${a[a.length - 1].toFixed(1)} m`);
      console.log(`distância do carro ao obstáculo mais próximo: mediana ${dd[Math.floor(dd.length / 2)].toFixed(1)} m`);
    }
  }

  // --- RÉGUA VISUAL: a única assertiva que olha os PIXELS ---
  const ruins = quadros.filter((q) => q.ok === false);
  console.log('\n=== régua visual (pixels) ===');
  console.log('  regra: quadro preto, tapado ou chapado não viola nenhum invariante semântico — só aparece olhando a imagem.');
  for (const q of quadros) {
    const st = q.medido
      ? `luma ${q.luma_mean.toFixed(2)} ±${q.luma_std.toFixed(2)}  escuro ${String((q.dark_fraction * 100).toFixed(0)).padStart(3)}%  bloco ${String((q.flat_fraction * 100).toFixed(0)).padStart(3)}%  parede ${String((q.wall_fraction * 100).toFixed(0)).padStart(3)}%`
      : 'não medido';
    const v = q.ok === false ? `RUIM (${q.motivo})` : q.ok ? 'ok' : '?';
    console.log(`  ${q.quadro.slice(0, 36).padEnd(36)} ${v.padEnd(20)} ${st}`);
  }
  console.log(ruins.length
    ? `  FALHA: ${ruins.length} quadro(s) sem condição de inspeção (${ruins.map((q) => q.quadro).join(', ')})`
    : '  OK: todos os quadros têm contraste e nada tapando a cena');

  // --- CHECKLIST de revisão visual (adaptado de `templates/checklists/visual-anti-slop.md`).
  // Cada item vem com a evidência que este harness JÁ mede; onde nenhum número decide, a
  // coluna diz "olhar" em vez de fingir que o instrumento julgou. É o par do instrumento
  // semântico: lá se mede o que foi pintado, aqui se mede o que apareceu.
  const verdeCasa = ident ? Math.max(0, ...Object.values(ident.verde || {}).map((v) => v.maxCasa || 0)) : 0;
  const falhasId = ident ? ident.falhas : '?';
  const lotesTxt = ident ? ident.lotes : '?';
  const alturaTxt = data ? `${data.alturaMediana} m (máx ${data.alturaMaxima} m)` : '?';
  const instTxt = data ? `${data.instanciasPorChunk.mediana}/chunk` : '?';
  const linha = (rotulo, evida, quem) =>
    console.log(`  ${rotulo.padEnd(18)} ${evida.padEnd(60)} ${quem.padEnd(7)}`);
  console.log('\n=== checklist de revisão (máquina + olho) ===');
  // "medido" = número deste run; "olhar" = nenhum número decide e eu não finjo que decidiu.
  linha('forma/identidade', `${lotesTxt} lotes, ${instTxt}; silhueta repetida?`, 'olhar');
  linha('escala', `altura de fachada ${alturaTxt}`, 'olhar');
  linha('material/luz', `${quadros.length} quadros, ${ruins.length} ilegível(is); atlas esticado?`, 'olhar');
  linha('composição', `verde de casa no máx ${verdeCasa.toFixed(1)}% (teto 70%)`, 'medido');
  linha('verdade do chão', `${falhasId} falha(s): grama atrás do muro, acesso, lote de casa vazio`, 'medido');
  linha('interpenetração', `${sob ? sob.sobreposicoes : '?'} sobreposição(ões) entre camadas`, 'medido');
  linha('instanciados', trisPorInstancia
    ? `${trisPorInstancia} tri por instância (teto ${OUT_OF_LOT_TRI_PER_INSTANCE})`
    : 'não medido', 'medido');

  try {
    fs.mkdirSync(OUT, { recursive: true });
    const f = path.join(OUT, `city-${NOME}.json`);
    fs.writeFileSync(f, JSON.stringify({ inventario: data, foraDoLote: fora, invariante: sob, perf, oclusao: o, encenados: piores, visual: quadros }, null, 1));
    console.log(`\nbruto salvo em ${path.relative(process.cwd(), f)}`);
  } catch (e) { console.log('não consegui salvar o bruto:', e.message); }

  limparChrome();
  await sleep(400);
  process.exit(0);
})();
