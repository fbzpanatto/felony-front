/**
 * Harness do roteiro automático de fases (`perf.phases()`), com relógio falso e stubs
 * de browser. Não faz parte do projeto.
 */
const created = [];
globalThis.window = {
  location: { search: '?perf' },
  localStorage: { getItem: () => null },
  innerWidth: 1920,
  innerHeight: 1080,
  devicePixelRatio: 1,
};
globalThis.navigator = { userAgent: 'harness' };
globalThis.document = {
  createElement: () => {
    const el = { style: { cssText: '' }, textContent: '', click() {}, remove() {} };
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

// Espelha o comportamento real: o pixelRatio do ambiente reflete a escala aplicada.
let scale = 1;
const applied = [];
probe.perfRegisterPixelScale((s) => { scale = s; applied.push(s); });
probe.perfRegisterEnvInfo(() => ({ tier: 'low', shadows: false, pixelRatio: scale, programs: 20 }));

console.log('1) perf.phases() sem argumentos ->', window.perf.phases());

function frame() {
  probe.perfFrameStart();
  const a = probe.perfBegin();
  t += 1.2; probe.perfEnd('city.update', a);
  const b = probe.perfBegin();
  t += 1.0; probe.perfEnd('traffic.update', b);
  const c = probe.perfBegin();
  t += 10.0; probe.perfEnd('gfx.render', c);
  const d = probe.perfBegin();
  t += 9.6; probe.perfEnd('post.scene', d);
  probe.perfFrameEnd({ render: { calls: 274, triangles: 23243 }, memory: { geometries: 748, textures: 757 } });
  t += 20 - 11.2;   // cadência de 20 ms
}

for (let i = 0; i < 4500; i++) frame();   // ~90 s simulados

console.log('2) escalas aplicadas na ordem:', applied.join(' → '));
const data = JSON.parse(probe.perfDump());
const porEscala = {};
for (const w of data.windows) {
  const k = w.env.pixelRatio;
  porEscala[k] = porEscala[k] || [];
  porEscala[k].push(w.spans['post.scene'].avg);
}
for (const k of Object.keys(porEscala).sort()) {
  const v = porEscala[k];
  const med = v.slice().sort((a, b) => a - b)[Math.floor(v.length / 2)];
  console.log(`3) pixelRatio ${k}: ${v.length} janelas | cena mediana ${med.toFixed(2)} ms`);
}
console.log('4) fases encerradas depois de concluir ->', applied[applied.length - 1] === 1);
