/**
 * Harness headless da sonda de performance: stubs mínimos de browser + relógio falso,
 * para exercitar a sonda fora do navegador (não faz parte do projeto).
 */
const created = [];

globalThis.window = {
  location: { search: '?perf' },
  localStorage: { getItem: () => null },
};

globalThis.document = {
  createElement: () => {
    const el = { style: { cssText: '' }, textContent: '', removed: false, remove() { this.removed = true; } };
    created.push(el);
    return el;
  },
  body: { appendChild: () => {} },
};

let t = 0;
globalThis.performance = { now: () => t };

const probe = require('./probe.cjs');

console.log('1) ligada por ?perf ->', probe.perfIsOn());
console.log('2) api global exposta ->', typeof window.perf === 'object', '| enabled =', window.perf.enabled);

// 300 quadros; a cada 50 quadros um pico de 96 ms (simula o hitch da fronteira de chunk).
for (let i = 0; i < 300; i++) {
  probe.perfFrameStart();
  const hitch = i % 50 === 49;

  const a = probe.perfBegin();
  t += hitch ? 60 : 8;
  probe.perfEnd('city.update', a);

  const b = probe.perfBegin();
  t += hitch ? 30 : 4;
  probe.perfEnd('city.buildChunk', b);

  const c = probe.perfBegin();
  t += 1;
  probe.perfEnd('police.update', c);

  t += 6;
  probe.perfFrameEnd({
    render: { calls: 400 + (i % 7), triangles: 120000 },
    memory: { geometries: 1200 + (i % 3), textures: 84 },
  });
}

console.log('3) overlay criado ->', created.length === 1);
console.log('4) texto do overlay:');
console.log(created[0] ? created[0].textContent : '(nenhum)');

console.log('5) relatorio manual:');
probe.perfReport();

console.log('6) desligando via window.perf.off():');
window.perf.off();
const before = probe.perfBegin();
console.log('   perfBegin() desligada devolve', before, '| overlay removido ->', created[0].removed === true);

console.log('7) relatorio com a sonda desligada (deve ser no-op):');
probe.perfReport();

console.log('8) religando e medindo de novo:');
window.perf.on();
t += 100;
probe.perfFrameStart();
const d = probe.perfBegin();
t += 5;
probe.perfEnd('gfx.render', d);
perfFrameEndSafe(probe);

function perfFrameEndSafe(p) {
  p.perfFrameEnd({ render: { calls: 12, triangles: 900 }, memory: { geometries: 1000, textures: 80 } });
  p.perfReport();
}
