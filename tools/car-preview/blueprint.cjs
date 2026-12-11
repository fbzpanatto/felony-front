#!/usr/bin/env node
// Eight-view blueprint of a stylized rig. Usage:
//   npm run car:blueprint -- <type> [--color 0xc4cbd6] [--refs <dir>]
// <dir> holds <view>.jpg or .png, and an optional cams.json { "<view>": "az_el_dist_fov_targetY" } that matches each photo's camera.
// With a prep.json in <dir>, prep-refs.py rebuilds each <view>.png from its raw source at the scale of the fresh render.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const VIEWS = ['front34', 'front', 'side34', 'side', 'rear34', 'rear', 'top34', 'top'];

function flag(args, name, fallback) {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
}

const args = process.argv.slice(2);
const type = args[0];
if (!type || type.startsWith('--')) {
  console.error('usage: npm run car:blueprint -- <type> [--color 0xRRGGBB] [--refs <dir>]');
  process.exit(1);
}
const color = flag(args, '--color', '0xc4cbd6');
const refs = flag(args, '--refs', '');
const camsFile = refs ? path.join(refs, 'cams.json') : '';
const cams = camsFile && fs.existsSync(camsFile) ? JSON.parse(fs.readFileSync(camsFile, 'utf8')) : {};

for (const view of VIEWS) {
  const shot = [path.join(__dirname, 'shot.cjs'), type, '--studio', 'on', '--color', color, '--views', `bp-${view}`];
  if (cams[view]) shot.push('--cam', cams[view]);
  execFileSync('node', shot, { stdio: 'ignore' });
}
if (refs && fs.existsSync(path.join(refs, 'prep.json'))) {
  execFileSync('python3', [path.join(__dirname, 'prep-refs.py'), type, '--refs', refs], { stdio: 'inherit' });
}
execFileSync('python3', [path.join(__dirname, 'blueprint.py'), type, ...VIEWS, ...(refs ? ['--refs', refs] : [])], { stdio: 'inherit' });
