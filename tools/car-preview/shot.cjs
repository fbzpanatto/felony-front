#!/usr/bin/env node
// Bench renders of a stylized rig. Usage:
//   npm run car:preview -- <type> [--color 0xf07a10] [--livery 0] [--views front34,rear34,side] [--lamps on] [--steer 0.55] [--studio on] [--cam az_el_dist_fov_targetY[_targetX_targetZ]] [--game on] [--context on] [--style latin]
const { execFileSync, spawn } = require('node:child_process');
const http = require('node:http');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const OUT = path.join(__dirname, 'out');
const DEFAULT_VIEWS = 'front34,rear34,side,front,rear,top,cabin,flank,wheel';

function flag(args, name, fallback) {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
}

const args = process.argv.slice(2);
const type = args[0];
if (!type || type.startsWith('--')) {
  console.error('usage: npm run car:preview -- <type> [--color 0xRRGGBB] [--views a,b,c]');
  process.exit(1);
}
const color = flag(args, '--color', '0xc4cbd6');
const views = flag(args, '--views', DEFAULT_VIEWS).split(',');
const lamps = flag(args, '--lamps', 'off');
const steer = flag(args, '--steer', '0');
const studio = flag(args, '--studio', 'off');
const cam = flag(args, '--cam', '');
const game = flag(args, '--game', 'off');
const livery = flag(args, '--livery', '');
const context = flag(args, '--context', 'off');
const style = flag(args, '--style', 'latin');
const hitch = flag(args, '--hitch', '0');
const chrome = process.env.CHROME_BIN || 'google-chrome';

fs.mkdirSync(OUT, { recursive: true });
execFileSync(path.join(ROOT, 'node_modules/.bin/esbuild'), [
  path.join(__dirname, 'preview.ts'),
  '--bundle',
  '--format=iife',
  '--log-level=error',
  `--outfile=${path.join(OUT, 'preview.js')}`,
], { stdio: 'inherit', cwd: ROOT });
const html = path.join(OUT, 'preview.html');
fs.writeFileSync(html, '<body style="margin:0"><script src="preview.js"></script>');

async function capture(view) {
  const suffix = `${lamps === 'on' ? '-lit' : ''}${steer !== '0' ? `-steer${steer}` : ''}${studio === 'on' ? '-studio' : ''}${game === 'on' ? '-game' : ''}${livery ? `-livery${livery}` : ''}${context === 'on' ? `-context-${style}` : ''}`;
  const file = path.join(OUT, `${type}-${view}${suffix}.png`);
  const id = randomUUID();
  const query = new URLSearchParams({ type, view, color, lamps, steer, studio, cam, game, livery, context, style, hitch, capture: id });
  let done, fail;
  const frame = new Promise((resolve, reject) => { done = resolve; fail = reject; });
  const server = http.createServer(async (req, res) => {
    const route = new URL(req.url, 'http://localhost').pathname;
    if (req.method === 'POST' && route === `/capture/${id}`) {
      try {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const png = Buffer.concat(chunks);
        if (!png.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) throw new Error('Invalid canvas PNG');
        fs.writeFileSync(file, png);
        res.end();
        done();
      } catch (error) { res.destroy(); fail(error); }
      return;
    }
    const asset = route === '/' ? html : route === '/preview.js' ? path.join(OUT, 'preview.js')
      : /^\/(assets|hud)\/[\w./-]+$/.test(route) ? path.join(ROOT, 'public', route) : null;
    if (!asset || req.method !== 'GET') { res.writeHead(404).end(); return; }
    fs.createReadStream(asset).on('error', () => res.writeHead(404).end()).pipe(res);
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const browser = spawn(chrome, [
    '--headless=new', '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader', '--no-first-run',
    `http://127.0.0.1:${server.address().port}/?${query}`,
  ], { stdio: 'ignore' });
  const closed = new Promise(resolve => browser.once('close', code => { resolve(); fail(new Error(`Chrome exited with ${code}`)); }));
  browser.once('error', fail);
  const timeout = setTimeout(() => fail(new Error(`Timed out rendering ${type} ${view}`)), 90000);
  try {
    await frame;
    console.log(file);
  } finally {
    clearTimeout(timeout);
    browser.kill();
    server.close();
    await closed;
  }
}

async function main() {
  for (const view of views) await capture(view);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
