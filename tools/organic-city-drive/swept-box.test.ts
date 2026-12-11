import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sweepBox, sweepObb } from './swept-box';

const start = { x: 0, z: 0, angle: 0 };
const wall = { minX: 1.01, maxX: 2, minZ: -1, maxZ: 1 };

test('a clear start can retreat while steering near a wall', () => {
  assert.equal(sweepBox(start, { x: -0.02, z: 0, angle: 0.01 }, wall, 1, 2), null);
});

test('a straight high-speed sweep hits a thin box between the endpoints', () => {
  const hit = sweepBox(start, { x: 10, z: 0, angle: 0 }, { ...wall, minX: 4, maxX: 4.01 }, 1, 2);
  assert(hit);
  assert.equal(hit.time, 0.3);
  assert.equal(hit.nx, -1);
  assert.equal(Math.abs(hit.nz), 0);
});

test('rotational contact is detected while the center retreats from the wall', () => {
  const hit = sweepBox(start, { x: -0.01, z: 0, angle: 0.12 }, wall, 1, 2);
  assert(hit);
  assert(hit.time > 0 && hit.time < 1);
  assert(hit.nx < 0);
});

test('a rotating footprint cannot tunnel through a wall between clear endpoint poses', () => {
  const between = { ...wall, minX: 1.25 };
  const end = { ...start, angle: Math.PI };
  assert.equal(sweepBox(start, start, between, 1, 2), null);
  assert.equal(sweepBox(end, end, between, 1, 2), null);
  const hit = sweepBox(start, end, between, 1, 2);
  assert(hit && hit.time > 0 && hit.time < 1);
});

const close = (a: number, b: number) => assert(Math.abs(a - b) < 1e-9, `${a} !== ${b}`);

test('an unrotated oriented box sweeps like the axis-aligned box', () => {
  const to = { x: 10, z: 0, angle: 0 };
  const box = { minX: 4, maxX: 4.01, minZ: -1, maxZ: 1 };
  const aligned = sweepBox(start, to, box, 1, 2);
  const oriented = sweepObb(start, to, { x: 4.005, z: 0, hw: 0.005, hd: 1, yaw: 0 }, 1, 2);
  assert(aligned && oriented);
  close(oriented.time, aligned.time);
  close(oriented.nx, aligned.nx);
  close(oriented.nz, aligned.nz);
});

test('a box turned 45 degrees is hit on its slanted face and not on its empty corner side', () => {
  const quarter = Math.PI / 4;
  const obb = { x: 6, z: 0, hw: 0.5, hd: 3, yaw: quarter };
  const hit = sweepObb(start, { x: 12, z: 0, angle: 0 }, obb, 0.1, 0.1);
  assert(hit && hit.time > 0 && hit.time < 1);
  close(Math.hypot(hit.nx, hit.nz), 1);
  close(hit.nx, -Math.SQRT1_2);
  close(Math.abs(hit.nz), Math.SQRT1_2);
  assert.equal(sweepObb({ x: 0, z: 4, angle: 0 }, { x: 12, z: 4, angle: 0 }, { ...obb, z: -4 }, 0.1, 0.1), null);
});

const touching = { x: 0.5, z: 0, angle: 0 };

test('a touching pose may move away from the box', () => {
  assert.equal(sweepBox(touching, { x: 0.4, z: 0, angle: 0 }, wall, 1, 2), null);
  assert.equal(sweepBox(touching, { x: 0.4, z: 0, angle: 0.05 }, wall, 1, 2), null);
});

test('a touching pose may slide along the face', () => {
  assert.equal(sweepBox(touching, { x: 0.5, z: -3, angle: 0 }, wall, 1, 2), null);
});

test('a touching pose still cannot move into the box', () => {
  const hit = sweepBox(touching, { x: 0.6, z: 0, angle: 0 }, wall, 1, 2);
  assert(hit);
  assert.equal(hit.time, 0);
  assert.equal(hit.nx, -1);
});
