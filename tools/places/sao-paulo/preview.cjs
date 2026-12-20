const fs = require('node:fs');
const path = require('node:path');
const { buildSync } = require('esbuild');
const root = path.resolve(__dirname, '../../../public/assets/places/sao-paulo/v1');
const manifest = require(path.join(root, 'manifest.json'));
const tiles = manifest.tiles.map(({ i, j }) => require(path.join(root, `t_${i}_${j}.json`)));
const out = path.join(__dirname, 'out');
fs.mkdirSync(out, { recursive: true });
const js = buildSync({ entryPoints: [path.join(__dirname, 'preview.ts')], bundle: true, minify: true, write: false }).outputFiles[0].text;
const file = path.join(out, 'sao-paulo.html');
fs.writeFileSync(file, `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>São Paulo • Felony Grid</title>
<style>body{margin:0;background:#162526;color:white;font:14px system-ui}header,footer{position:absolute;left:22px;padding:14px 18px;background:#122123e8;border-radius:10px}
header{top:20px;max-width:calc(100% - 80px)}footer{bottom:18px;font-size:12px;pointer-events:none}nav{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}
button{font:inherit;background:#324243;border:0;border-radius:5px;cursor:pointer;color:white;padding:6px 10px}button:hover{background:#536360}.active{color:#182728;background:#ffcb68}b{font-size:20px;margin-right:16px}</style>
<body><header><b>São Paulo</b>Malha viária e relevo · <output></output><nav></nav></header>
<footer>Arraste para girar · Botão direito para mover · Roda para aproximar | © OpenStreetMap contributors (ODbL) · Mapzen / AWS</footer>
<script>const survey=${JSON.stringify({ manifest, tiles }).replaceAll('<', '\\u003c')};</script><script>${js.replaceAll('</script>', '<\\/script>')}</script></body></html>`);
console.log(file);
