import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
const folder=process.argv[2] ?? '/tmp/organic-recovery';
const load=async name=>JSON.parse(await readFile(join(folder,name+'.json'),'utf8'));
const control=await load('control'), blocked=await load('blocked');
assert.equal(blocked.sha256,control.sha256);
assert.equal(blocked.gl.webgl,2);assert.equal(control.gl.webgl,2);
assert.ok(control.cohort?.length>0);
assert.deepEqual(blocked.cohort,control.cohort,'Initial ambient traffic cohort must match');
assert.equal(control.cohort.length,control.initial.traffic);
for(const key of ['x','z','lane','targets','heat','traffic','hp','cell']) assert.deepEqual(blocked.initial[key],control.initial[key]);
const blockedHold=blocked.records.filter(r=>r.t<=blocked.hold.t);
const after=blocked.records.filter(r=>r.t>blocked.hold.t);
const sampleCrossed=rows=>rows.find(r=>r.z>42);
const distance=r=>Math.hypot(r.x-r.targets[0],r.z-r.targets[1]);
assert.ok(sampleCrossed(control.records.filter(r=>r.t<=6)),'Open route should cross z=42');
assert.ok(blockedHold.length>=55 && !sampleCrossed(blockedHold),'Obstruction should hold for six seconds');
assert.ok(blockedHold.every(r=>r.obstacles.every(bus=>bus.registered&&Math.abs(bus.z-36)<3)));
assert.ok(blockedHold.some(r=>r.state==='chase') && blockedHold.some(r=>r.state==='reverse'||r.gapPlan||r.blockTime>0.2));
assert.ok(blocked.records.every(r=>r.found&&r.alive&&r.id===blocked.initial.id));
assert.ok(blocked.maxStep<2);
const recovered=after.find(r=>r.z>42 && (r.cell.some((v,k)=>v!==blocked.hold.cell[k]) || distance(r)<distance(blocked.hold)-15));
assert.ok(recovered,'Same subject should resume pursuit beyond the obstruction');
console.log(JSON.stringify({traffic:control.cohort.length,controlCrossedAt:sampleCrossed(control.records).t,
  blockedSameUnit:blocked.initial.id,blockedHoldZ:blocked.hold.z,firstRecoveryAt:recovered.t,firstRecoveryZ:recovered.z,
  maxSingleStep:blocked.maxStep}));
