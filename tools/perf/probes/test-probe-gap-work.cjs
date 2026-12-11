/**
 * Harness headless da sonda v2: separa cadência (`gap`) de trabalho (`work`), valida o
 * inventário de cena, o gancho de resolução e o JSON. Não faz parte do projeto.
 */
const created = [];

globalThis.window = {
  location: { search: '?perf' },
  localStorage: { getItem: () => null },
  innerWidth: 508,
  innerHeight: 1172,
  devicePixelRatio: 0.75,
};
globalThis.navigator = { userAgent: 'harness' };
globalThis.document = {
  createElement: () => {
    const el = { style: { cssText: '' }, textContent: '', removed: false, click() {}, remove() { this.removed = true; } };
    created.push(el);
    return el;
  },
  body: { appendChild: () => {} },
};
globalThis.URL = { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} };
globalThis.Blob = class { constructor(p) { this.parts = p; } };

let t = 0;
globalThis.performance = { now: () => t };

const probe = require('./probe.cjs');

let sceneInfoCalls = 0;
probe.perfRegisterSceneInfo(() => ({ objects: 4213, visible: 3980, lights: 3, batched: 372, sceneInfoCalls: ++sceneInfoCalls }));
let appliedScale = 0;
probe.perfRegisterPixelScale((s) => { appliedScale = s; });
let envReads = 0;
probe.perfRegisterEnvInfo(() => ({ tier: 'low', shadows: false, programs: 37 + (++envReads % 2) }));

console.log('1) ligada ->', probe.perfIsOn());
console.log('2) perf.pixel(0.15) ->', window.perf.pixel(0.15), '| gancho recebeu', appliedScale);

/** Simula um quadro com cadência `gap` e trabalho `work` (ms). */
function frame(gap, work) {
  probe.perfFrameStart();          // aqui o gap desde o start anterior é medido
  const a = probe.perfBegin();     // city.update
  t += work * 0.15; probe.perfEnd('city.update', a);
  const b = probe.perfBegin();     // gfx.render
  t += work * 0.80; probe.perfEnd('gfx.render', b);
  const c = probe.perfBegin();     // post.scene (dentro do gfx)
  t += work * 0.78; probe.perfEnd('post.scene', c);
  probe.perfFrameEnd({ render: { calls: 262, triangles: 20915 }, memory: { geometries: 994, textures: 764 } });
  t += gap - work;                 // ocioso até o próximo quadro começar
}

// 600 quadros a 20 ms de cadência com 8 ms de trabalho (=> 50 fps, sem engasgo)
for (let i = 0; i < 600; i++) frame(20, 8);
// e 100 quadros com cadência de 26 ms (=> perde o vsync de 16,7 ms)
for (let i = 0; i < 100; i++) frame(26, 9);

const data = JSON.parse(probe.perfDump());
const w = data.windows[data.windows.length - 1];
console.log('3) meta.scene =', JSON.stringify(data.meta.scene));
console.log('4) inventario chamado', sceneInfoCalls, 'vez(es) — deve ser 1');
console.log('5) meta.viewport', data.meta.viewport, 'dpr', data.meta.devicePixelRatio, 'schema', data.meta.schema);
console.log('6) janela:', JSON.stringify({ fps: w.fps, gap: w.gap, work: w.work, jank16: w.jank16, jank33: w.jank33, calls: w.calls }));
console.log('7) spans da janela:', JSON.stringify(w.spans['gfx.render']), JSON.stringify(w.spans['post.scene']));
console.log('7b) env na janela:', JSON.stringify(w.env), '| leituras de env:', envReads);
const s0 = data.slowFrames[0];
console.log('8) quadro lento:', JSON.stringify({ gap: s0.gap, work: s0.work, calls: s0.calls, spans: s0.spans, env: s0.env }));
console.log('9) quadros lentos:', data.slowFrames.length);
console.log('10) perfSave() ok ->', probe.perfSave().length > 0);
