#!/usr/bin/env node
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const OUT = path.join(__dirname, 'out');
const chrome = process.env.CHROME_BIN || 'google-chrome';
const times = (process.argv[2] || 'afternoon').split(',');
const seed = process.argv[3] || '4';
const mode = process.argv[4] || 'street';
const zoom = process.argv[5] || '27';
const style = process.argv[6] || 'japanese';
const set = process.argv[7] || 'zones';
const surface = process.argv[8] || '1';

fs.mkdirSync(OUT, { recursive: true });
execFileSync(path.join(ROOT, 'node_modules/.bin/esbuild'), [
  path.join(__dirname, 'preview.ts'), '--bundle', '--format=iife', '--log-level=error',
  `--outfile=${path.join(OUT, 'preview.js')}`,
], { stdio: 'inherit', cwd: ROOT });
const html = path.join(OUT, 'preview.html');
fs.writeFileSync(html, '<body style="margin:0"><script src="preview.js"></script>');
for (const time of times) {
  const file = process.env.OUT_FILE || path.join(OUT, mode === 'catalog' ? `${mode}-${set}-${style}-${time}-s${surface}.png` : `${mode}-${time}.png`);
  const flags = ['--headless=new', '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--allow-file-access-from-files', `--window-size=${process.env.SIZE || '1040,634'}`, '--virtual-time-budget=12000'];
  execFileSync(chrome, [...flags, `--screenshot=${file}`, `file://${html}?time=${time}&seed=${seed}&mode=${mode}&zoom=${zoom}&style=${style}&set=${set}&surface=${surface}&at=${process.env.AT || ''}${process.env.EXTRA || ''}`], { stdio: 'ignore', timeout: 120000 });
  console.log(file);
}
