/**
 * Harness headless da sonda: stubs de browser + relógio falso (não faz parte do projeto).
 * Exercita ligar/desligar, overlay, quadros lentos e a exportação JSON.
 */
const created = [];

globalThis.window = {
  location: { search: '?perf' },
  localStorage: { getItem: () => null },
  innerWidth: 1100,
  innerHeight: 870,
  devicePixelRatio: 1,
};

globalThis.navigator = { userAgent: 'harness' };

globalThis.document = {
  createElement: (tag) => {
    const el = {
      tagName: tag,
      style: { cssText: '' },
      textContent: '',
      removed: false,
      click() {
        this.clicked = true;
      },
      remove() {
        this.removed = true;
      },
    };
    created.push(el);
    return el;
  },
  body: { appendChild: () => {} },
};

globalThis.URL = { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} };
globalThis.Blob = class {
  constructor(parts) {
    this.parts = parts;
  }
};

let t = 0;
globalThis.performance = { now: () => t };

const probe = require('./probe.cjs');

function frame(hitch, calls) {
  probe.perfFrameStart();
  const a = probe.perfBegin();
  t += hitch ? 60 : 8;
  probe.perfEnd('city.update', a);
  const b = probe.perfBegin();
  t += hitch ? 30 : 4;
  probe.perfEnd('city.buildChunk', b);
  const c = probe.perfBegin();
  t += hitch ? 5 : 1;
  probe.perfEnd('police.update', c);
  const d = probe.perfBegin();
  t += 9;
  probe.perfEnd('gfx.render', d);
  const e = probe.perfBegin();
  t += 7;
  probe.perfEnd('post.scene', e);
  t += 6;
  probe.perfFrameEnd({
    render: { calls, triangles: 130000 },
    memory: { geometries: 1200, textures: 700 },
  });
}

console.log('1) ligada por ?perf ->', probe.perfIsOn());

// ~15 s de jogo: quadro liso e, a partir do meio, engasgo em cada 25º quadro.
for (let i = 0; i < 900; i++) {
  frame(i % 25 === 24 && i > 600, 420 + (i % 9));
}

console.log('2) linhas do overlay:', created[0].textContent.split('\n').length);

const json = probe.perfDump();
const data = JSON.parse(json);
console.log('3) JSON valido ->', data.meta.schema);
console.log('   janelas:', data.windows.length, '| quadros lentos:', data.slowFrames.length);
console.log('4) ultima janela:', JSON.stringify(data.windows[data.windows.length - 1]));
console.log('5) quadro lento (o que importa):', JSON.stringify(data.slowFrames[0]));

const saved = probe.perfSave();
console.log('6) perfSave() devolveu o mesmo texto ->', typeof saved === 'string' && saved.length === json.length);

probe.perfReset();
console.log('7) depois de perfReset():', JSON.parse(probe.perfDump()).windows.length, 'janelas');
