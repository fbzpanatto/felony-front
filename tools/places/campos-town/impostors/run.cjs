const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { spawn } = require('node:child_process');
const { build } = require('esbuild');
const serra = process.argv.includes('--serra');
const ground = process.argv.includes('--ground');
const pathData = process.argv.includes('--drive') ? require('./lod-drive.json')[serra ? 'serra' : 'town'] : null;
const neighborhoods = process.argv.includes('--neighborhoods');
const lod = neighborhoods || !!pathData || process.argv.includes('--lod');
const glbOnly = lod || process.argv.includes('--glb-only');
const out = neighborhoods ? path.join(__dirname,'..','out','neighborhoods') : path.join(__dirname, '../out', (serra ? 'serra' : 'impostors') + (pathData ? '-drive' : lod ? '-lod' : glbOnly ? '-glb-only' : ground ? '-ground' : '-live'));
const assets = 'public/assets/places/campos-town/forest';
const bake = process.argv.includes('--bake');
const farTrees = process.argv.includes('--far');
const map = 'public/assets/places/campos-town/v1';
const names = [
  'araucaria',
  'pinheiro',
  'copa-larga',
  'rocha-granitica',
  'samambaia',
  'conjunto-rochas',
  'capim-serrano',
];
fs.mkdirSync(out, { recursive: true });
const manifest = JSON.parse(fs.readFileSync(map + '/manifest.json'));
const tiles = manifest.tiles.map(({ i, j }) => JSON.parse(fs.readFileSync(map + '/t_' + i + '_' + j + '.json')));
async function run() {
  const bundle = await build({
    entryPoints: [path.join(__dirname, farTrees ? 'far-trees.ts' : bake ? 'atlas.ts' : 'bench.ts')],
    bundle: true,
    write: false,
  });
  const files = new Map([
    ['/assets/places/real-road/guard-post.glb', fs.readFileSync('public/assets/places/real-road/guard-post.glb')],
    ['/', '<body><script>var vehicleAssets={}</script><script src="/bench.js"></script>'],
    ['/bench.js', bundle.outputFiles[0].contents],
    ['/map', JSON.stringify({ manifest, tiles, serra, ground, glbOnly, lod, pathData })],
  ]);
  for (const file of [...names.map((n) => n + '.glb'), ...(!bake ? ['color.png', 'normal.png'] : [])]) {
    const data = fs.readFileSync(path.join(assets, file));
    files.set('/' + assets.slice(7) + '/' + file, data);
    if (bake) files.set('/' + file.slice(0, -4), data);
  }
  let chrome;
  const server = http.createServer((req, res) => {
    if ((neighborhoods || farTrees) && /^\/assets\/[a-zA-Z0-9_\/-]+\.(glb|png|webp|json)$/.test(req.url) && fs.existsSync('public'+req.url)) return res.end(fs.readFileSync('public'+req.url));
    if (files.has(req.url)) return res.end(files.get(req.url));
    if (req.method !== 'POST' || !/^\/(result|error|far-trees\.bin|color\.png|normal\.png|[a-z]+-\d+\.png)$/.test(req.url))
      return res.writeHead(404).end();
    const parts = [];
    req.on('data', (c) => parts.push(c));
    req.on('end', () => {
      const body = Buffer.concat(parts);
      res.end('ok');
      if (req.url === '/far-trees.bin') {
        fs.writeFileSync(path.join(map, 'far-trees.bin'), body);
        console.log('far trees', body.length / 20);
        chrome.kill();
        return server.close();
      }
      if (bake && ['/color.png', '/normal.png'].includes(req.url))
        return fs.writeFileSync(path.join(assets, req.url.slice(1)), body);
      if (req.url.endsWith('.png')) return fs.writeFileSync(path.join(out, req.url.slice(1)), body);
      if (req.url === '/error') {
        console.error(body.toString());
        process.exitCode = 1;
      } else if (!bake) {
        fs.writeFileSync(path.join(out, 'result.json'), body);
        try {
          if (neighborhoods) {
            const rows = JSON.parse(body);
            console.log(rows.length, 'frames, collisions', Math.max(...rows.map(r=>r.hits)));
          } else if (pathData) {
            const { drive } = JSON.parse(body);
            if (drive.length !== pathData.length || !drive.some(r => r.drift && r.speed > 100))
              throw Error('Incomplete high-speed replay');
            for (const variant of ['base', 'test']) {
              const mean = key => drive.reduce((n, r) => n + r[variant][key], 0) / drive.length;
              console.log(variant, { ms: mean('ms'), calls: mean('calls'), triangles: mean('triangles') });
            }
            const transitions = drive.map(r => r.test.levels.transition);
            const immediate = transitions.reduce((n, t) => n + t.immediate, 0);
            if (immediate || !transitions.some(t => t.blending)) throw Error('Transition failure: ' + immediate);
          } else require('./summary.cjs')(JSON.parse(body));
        } catch (e) {
          console.error(e);
          process.exitCode = 1;
        }
      }
      chrome.kill();
      server.close();
    });
  });
  server.listen(0, '127.0.0.1', () => {
    const args = [
      '--headless=new',
      '--disable-background-networking',
      '--no-first-run',
      '--user-data-dir=' + out + '/profile',
    ];
    if (process.env.SOFTWARE) args.push('--use-angle=swiftshader', '--enable-unsafe-swiftshader');
    chrome = spawn(
      process.env.CHROME_BIN || 'google-chrome',
      [...args, 'http://127.0.0.1:' + server.address().port + (neighborhoods ? '/#neighborhoods' : '/')],
      { stdio: ['ignore', 'ignore', 'inherit'] }
    );
    const timeout = setTimeout(() => chrome.kill(), farTrees ? 1800000 : 300000);
    chrome.on('exit', () => {
      clearTimeout(timeout);
      if (server.listening) {
        server.close();
        process.exitCode = 1;
      }
    });
  });
}
run();
