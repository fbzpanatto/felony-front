const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '../..');
process.chdir(root);
const read = (file) => fs.readFileSync(file, 'utf8');
const json = (file) => JSON.parse(read(file));
const hash = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const walk = (directory) => fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
  const file = path.join(directory, entry.name);
  return entry.isDirectory() ? walk(file) : [file];
});
const slug = (heading) => heading.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/ /g, '-');

function validateLinks(file, input = read(file)) {
  const content = input.replace(/^```[^\n]*\n[\s\S]*?^```/gm, '');
  for (const match of content.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
    const href = match[1].replace(/^<|>$/g, '');
    if (/^(?:https?:|mailto:)/.test(href)) continue;
    const [relative, fragment] = href.split('#');
    const target = relative ? path.resolve(path.dirname(file), decodeURIComponent(relative)) : path.resolve(file);
    assert.ok(target.startsWith(root + path.sep), `Link escapes repository: ${file}: ${href}`);
    assert.ok(fs.existsSync(target), `Missing link: ${file}: ${href}`);
    if (!fragment) continue;
    assert.equal(path.extname(target), '.md', `Unexpected fragment target: ${href}`);
    const headings = [...read(target).matchAll(/^#{1,6}\s+(.+)$/gm)].map((heading) => slug(heading[1]));
    assert.ok(headings.includes(decodeURIComponent(fragment)), `Missing anchor: ${file}: ${href}`);
  }
}

const skillRoot = '.agents/skills/car-rig';
const skillFiles = walk(skillRoot);
for (const file of skillFiles) {
  const claude = file.replace('.agents/', '.claude/');
  assert.ok(fs.lstatSync(claude).isSymbolicLink(), `Claude entry must be a symlink: ${claude}`);
  assert.equal(fs.realpathSync(claude), fs.realpathSync(file), `Drifting Claude entry: ${claude}`);
  assert.equal(read(claude), read(file));
}
const skill = read(`${skillRoot}/SKILL.md`);
for (const required of ['read [Vehicle production]', 'Update the vehicle record', 'Never advance a stage without explicit human approval', 'Never infer human approval', 'Preserve approved decisions', 'Stop when the current authorized stage is complete']) {
  assert.ok(skill.includes(required), `Missing workflow requirement: ${required}`);
}
for (const file of ['AGENTS.md', 'CLAUDE.md']) {
  assert.ok(!read(file).includes('.Codex/skills/'), `Obsolete skill path: ${file}`);
  assert.ok(read(file).includes('.agents/skills/car-rig/SKILL.md'), `Canonical discovery missing: ${file}`);
  assert.ok(read(file).includes('docs/vehicle-production/README.md'));
}

const markdown = ['AGENTS.md', 'CLAUDE.md', ...walk('docs/vehicle-production').filter((file) => file.endsWith('.md')), ...skillFiles.filter((file) => file.endsWith('.md'))];
markdown.forEach((file) => validateLinks(file));
assert.throws(() => validateLinks('AGENTS.md', '[missing](docs/vehicle-production/no-such-evidence.png)'), /Missing link/);
assert.throws(() => validateLinks('AGENTS.md', '[missing](docs/vehicle-production/README.md#no-such-stage)'), /Missing anchor/);
assert.throws(() => validateLinks('AGENTS.md', '[escape](../../outside.md)'), /Link escapes/);
const manifest = json('docs/vehicle-production/evidence/manifest.json');
for (const entry of manifest.owned_files) {
  assert.equal(hash(entry.path), entry.sha256, `Evidence changed: ${entry.path}`);
  assert.equal(fs.statSync(entry.path).size, entry.bytes);
}
const source = json('docs/vehicle-production/source-state.json');
const baseline = source.committed_baseline;
assert.match(baseline.commit, /^[0-9a-f]{40}$/, 'Committed baseline needs a full commit id');
const plan = json('docs/vehicle-production/preservation-plan.json');
const archivedPaths = new Set(plan.groups.C.files.map((entry) => entry.path));
const archiveCommit = '43fba023cfe838303bcbddbd933167780555bab5';
const archivedHash = (file) => {
  const blob = spawnSync('git', ['show', `${archiveCommit}:${file}`]);
  assert.ifError(blob.error);
  assert.equal(blob.status, 0, `Archived source unavailable: ${file}`);
  return createHash('sha256').update(blob.stdout).digest('hex');
};
const baselinePaths = baseline.files.map((entry) => entry.path);
for (const required of source.prototype_dependency_paths) assert.ok(baselinePaths.includes(required), `Committed baseline omits prototype dependency: ${required}`);
const drift = baseline.files.filter((entry) => {
  if (archivedPaths.has(entry.path) && !fs.existsSync(entry.path)) {
    return archivedHash(entry.path) !== entry.sha256;
  }
  assert.ok(fs.existsSync(entry.path), `Committed baseline source missing: ${entry.path}`);
  return hash(entry.path) !== entry.sha256;
}).map((entry) => entry.path);
for (const file of drift) console.warn(`WARN: source differs from ${baseline.commit.slice(0, 7)}; revalidate evidence: ${file}`);

const types = read('src/app/models/types.ts').match(/export type VehicleType\s*=([\s\S]*?);/);
assert.ok(types, 'VehicleType union missing');
const identifiers = [...types[1].matchAll(/'([^']+)'/g)].map((match) => match[1]);
const specs = read('src/app/models/street-config.ts').match(/export const VEHICLE_SPECS[^=]*=\s*\{([\s\S]*?)^};/m);
assert.ok(specs, 'VEHICLE_SPECS missing');
const specIds = [...specs[1].matchAll(/^  '?([\w-]+)'?:\s*\{/gm)].map((match) => match[1]);
assert.deepEqual(specIds.sort(), [...identifiers].sort(), 'Vehicle specifications differ from production types');
const tracker = read('docs/vehicle-production/README.md');
const trackedIds = [...tracker.matchAll(/^\| `([^`]+)` \|/gm)].map((match) => match[1]);
assert.deepEqual(trackedIds.sort(), identifiers.sort(), 'Fleet tracker differs from production types');
const paths = Object.entries(plan.groups).filter(([key]) => key !== 'F').flatMap(([, group]) => group.files.map((entry) => entry.path));
assert.equal(new Set(paths).size, paths.length, 'Inventory groups overlap');
for (const entry of ['A', 'B', 'C'].flatMap((key) => plan.groups[key].files)) {
  if (entry.status === ' D') assert.ok(!fs.existsSync(entry.path), `Deleted path reappeared: ${entry.path}`);
  else if (archivedPaths.has(entry.path) && !fs.existsSync(entry.path)) {
    assert.equal(archivedHash(entry.path), entry.sha256, `Archived inventory changed: ${entry.path}`);
  } else {
    assert.ok(fs.existsSync(entry.path), `Inventory path missing: ${entry.path}`);
    if (!entry.sha256) continue;
    const current = entry.symlink_target
      ? createHash('sha256').update(fs.readlinkSync(entry.path)).digest('hex')
      : hash(entry.path);
    assert.equal(current, entry.sha256, `Inventory fingerprint changed: ${entry.path}`);
  }
}
const proposed = ['A', 'B', 'C', 'D'].flatMap((key) => plan.groups[key].files.filter((entry) => entry.status !== ' D' && !archivedPaths.has(entry.path)).map((entry) => entry.path));
const ignored = spawnSync('git', ['check-ignore', '--no-index', '--stdin'], { input: proposed.join('\n') + '\n', encoding: 'utf8' });
assert.ifError(ignored.error);
assert.ok(ignored.status === 0 || ignored.status === 1, ignored.stderr);
assert.equal(ignored.stdout.trim(), '', `Preservation paths still ignored: ${ignored.stdout}`);
const localOnly = manifest.external_dependencies.map((entry) => entry.local_only_path);
for (const entry of manifest.external_dependencies) {
  if (fs.existsSync(entry.local_only_path)) assert.equal(hash(entry.local_only_path), entry.sha256, `External input changed: ${entry.local_only_path}`);
}
const excluded = spawnSync('git', ['check-ignore', '--no-index', '--stdin'], { input: localOnly.join('\n') + '\n', encoding: 'utf8' });
assert.ifError(excluded.error);
assert.equal(excluded.status, 0, excluded.stderr);
assert.deepEqual(excluded.stdout.trim().split('\n').sort(), localOnly.sort(), 'External photographs/composites must remain ignored');
console.log(`PASS: Markdown links, canonical/Claude links, approval gates, evidence hashes, committed source baseline (${drift.length}/${baseline.files.length} drifted), roster and inventory (${markdown.length} Markdown files).`);
console.log('Documentation-level validation only. No clean-checkout build or external URL availability test. Uncommitted files are not preserved in Git.');
