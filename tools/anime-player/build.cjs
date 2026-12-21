const fs = require('node:fs');
const path = require('node:path');
const { buildSync } = require('esbuild');

const bytes = fs.readFileSync(path.join(__dirname, '../../public/assets/characters/urban-man.glb'));
const size = bytes.readUInt32LE(12);
const source = JSON.parse(bytes.subarray(20, 20 + size));
const nodes = source.nodes.map(({ name, children, translation, rotation, scale }) =>
  ({ name, children, translation, rotation, scale }));
const accessors = [], bufferViews = [], blocks = [], lookup = new Map();
let offset = 0;
function track(index) {
  if (lookup.has(index)) return lookup.get(index);
  const accessor = source.accessors[index];
  const view = source.bufferViews[accessor.bufferView];
  const start = 28 + size + (view.byteOffset ?? 0);
  blocks.push(bytes.subarray(start, start + view.byteLength));
  bufferViews.push({ ...view, byteOffset: offset });
  offset += view.byteLength;
  const result = accessors.push({ ...accessor, bufferView: bufferViews.length - 1 }) - 1;
  lookup.set(index, result);
  return result;
}
const animations = source.animations.map(clip => ({ ...clip,
  samplers: clip.samplers.map(s => ({ ...s, input: track(s.input), output: track(s.output) })),
}));
const rig = { asset: { version: '2.0' }, nodes, animations, accessors, bufferViews, skins: [{ joints: source.skins[0].joints }],
  scenes: [{ nodes: [source.skins[0].joints[0]] }], scene: 0,
  buffers: [{ byteLength: offset, uri: 'data:application/octet-stream;base64,' + Buffer.concat(blocks).toString('base64') }] };
if (process.argv.includes('--rig')) {
  fs.writeFileSync(path.join(__dirname, '../../public/assets/characters/urban-man-rig.gltf'), JSON.stringify(rig));
}
function art(name) {
  const image = fs.readFileSync(path.join(__dirname, '../../public/assets/characters/protagonist-' + name + '.webp'));
  return JSON.stringify('data:image/webp;base64,' + image.toString('base64'));
}
const script = buildSync({
  entryPoints: [path.join(__dirname, 'preview.ts')], bundle: true, write: false, minify: true,
  define: { PORTRAIT: art('face'), OUTFIT: art('outfit'), RIG: JSON.stringify(JSON.stringify(rig)) },
}).outputFiles[0].text;
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const out = path.join(__dirname, 'out');
fs.mkdirSync(out, { recursive: true });
function viewer(name, page, bundle) {
  fs.writeFileSync(path.join(out, name), page.replace('<!-- viewer -->',
    () => '<script>' + bundle.replaceAll('</script>', '<\\/script>') + '</script>'));
}
viewer('index.html',html,script);
viewer('protagonista.html',html,script);
const sources = {};
for (const name of ['anime-officer.glb','anime-passengers.glb','urban-man-rig.gltf','protagonist-face.webp','protagonist-outfit.webp']) {
  const data = fs.readFileSync(path.join(__dirname,'../../public/assets/characters',name));
  const mime = name.endsWith('webp') ? 'image/webp' : name.endsWith('glb') ? 'model/gltf-binary' : 'model/gltf+json';
  sources['assets/characters/'+name]='data:'+mime+';base64,'+data.toString('base64');
}
const cast = buildSync({
  entryPoints:[path.join(__dirname,'cast-preview.ts')],bundle:true,write:false,minify:true,
  define:{ SOURCES:JSON.stringify(sources) },
}).outputFiles[0].text;
viewer('elenco.html',fs.readFileSync(path.join(__dirname,'cast.html'),'utf8'),cast);
