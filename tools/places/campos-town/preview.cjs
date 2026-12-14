const fs = require('node:fs');
const path = require('node:path');
const { buildSync } = require('esbuild');
const root = path.resolve(__dirname, '../../../public/assets/places/campos-town/v1');
const vehicleAssets = {};
const mime = { '.glb': 'model/gltf-binary', '.png': 'image/png' };
for (const type of ['sedan', 'bus', 'interceptor']) {
  const dir = path.resolve(root, '../../../cars', type);
  for (const name of fs.readdirSync(dir)) {
    const format = mime[path.extname(name)];
    if (!format) continue;
    vehicleAssets[`assets/cars/${type}/${name}`] = `data:${format};base64,${fs.readFileSync(path.join(dir, name)).toString('base64')}`;
  }
}
const manifest = require(path.join(root, 'manifest.json'));
const tiles = manifest.tiles.map(({ i, j }) => require(path.join(root, `t_${i}_${j}.json`)));
const out = path.join(__dirname, 'out');
fs.mkdirSync(out, { recursive: true });
const js = buildSync({ entryPoints: [path.join(__dirname, 'preview.ts')], bundle: true, minify: true, write: false }).outputFiles[0].text;
const file = path.join(out, 'campos.html');
fs.writeFileSync(file, `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Campos do Jordão • Felony Grid</title>
<style>
body{margin:0;background:#162526;color:white;font:14px system-ui}header,footer{position:absolute;left:22px;padding:14px 18px;background:#122123e8;border-radius:10px}
header{top:20px}footer{bottom:18px;font-size:12px;pointer-events:none}nav{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}
button{font:inherit;background:#324243;border:0;border-radius:5px;cursor:pointer;color:white;padding:6px 10px}
button:hover{background:#536360}.active{color:#182728;background:#ffcb68}b{font-size:20px;margin-right:16px}
header{max-width:calc(100% - 80px)}section{margin-top:8px;display:flex;gap:6px;flex-wrap:wrap}#info{color:#ffdc99;margin-top:9px}#views{margin-left:8px}button:disabled{opacity:.55}
@media(max-width:850px){body{font-size:11px}header,footer{left:6px;padding:7px 9px}header{top:6px;max-width:calc(100% - 32px)}button{padding:4px}footer{font-size:10px;bottom:5px}}
</style><body><header><b>Campos do Jordão</b>Malha viária e relevo &nbsp; · &nbsp; <output></output> &nbsp; <button class="active" id="contours">Curvas de nível · 10 m</button><nav></nav><section id="streets"></section><div id="info">Carregando veículos…</div></header>
<footer>Anel amarelo · SP-123 km 46 &nbsp; | &nbsp; Arraste para girar · Botão direito para mover · Roda para aproximar &nbsp; | &nbsp; © OpenStreetMap contributors (ODbL) · Mapzen / AWS · DER-SP</footer>
<script>const vehicleAssets=${JSON.stringify(vehicleAssets)};const survey=${JSON.stringify({ manifest, tiles }).replaceAll('<','\\u003c')};</script><script>${js.replaceAll('</script>', '<\\/script>')}</script></body></html>`);
console.log(file);
