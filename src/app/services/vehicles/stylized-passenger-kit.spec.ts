import { cutOpenings, solid } from './stylized/passenger/fascia';
import { capFaceMap } from './stylized/passenger/groove';
import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import { wheelSlotsFor } from './factory/wheels';
import { PartBin } from './stylized/kit';
import { roundedSlab } from './stylized/passenger/shell';
import { FlankShape, flankCarve, flankOffset, flankPlanes, sliceCarve } from './stylized/passenger/carves';
import { addBumper } from './stylized/passenger/bumper';
import { dimsFor } from './stylized/hatch/dims';
import { FRONT_BUMPER, REAR_BUMPER, archesFor, capFrame, frontCap, rearCap } from './stylized/hatch/body';

const SLAB: [number, number][] = [[-1, 0], [1, 0], [1, 1], [0.2, 1.2], [-1, 1]];
const SHAPE: FlankShape = { shellX: 0.5, rows: [{ y: 0.1, dx: -0.03 }, { y: 0.6, dx: 0 }, { y: 0.9, dx: 0.02 }] };

function triangleArea(pos: THREE.BufferAttribute, i: number): number {
  const a = new THREE.Vector3().fromBufferAttribute(pos, i);
  const b = new THREE.Vector3().fromBufferAttribute(pos, i + 1).sub(a);
  const c = new THREE.Vector3().fromBufferAttribute(pos, i + 2).sub(a);
  return b.cross(c).length() / 2;
}

function totalArea(geo: THREE.BufferGeometry): number {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  let sum = 0;
  for (let i = 0; i < pos.count; i += 3) sum += triangleArea(pos, i);
  return sum;
}

function slabWithColor(): THREE.BufferGeometry {
  const geo = roundedSlab(SLAB, 1, 0.05, 3);
  const count = geo.getAttribute('position').count;
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3).fill(1), 3));
  geo.deleteAttribute('uv');
  return geo;
}

describe('passenger kit carves', () => {
  it('slices without crossing a plane and keeps the area', () => {
    const planes = [{ n: [0, 1, 0] as [number, number, number], d: 0.5 }, { n: [0, 0, 1] as [number, number, number], d: 0.1 }];
    const before = slabWithColor();
    const area = totalArea(before);
    const geo = sliceCarve(planes)(before);
    expect(totalArea(geo)).toBeCloseTo(area, 4);
    const pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i += 3) {
      for (const [axis, d] of [[1, 0.5], [2, 0.1]] as const) {
        const v = [0, 1, 2].map((k) => (axis === 1 ? pos.getY(i + k) : pos.getZ(i + k)) - d);
        expect(v.some((s) => s > 1e-5) && v.some((s) => s < -1e-5)).toBeFalse();
      }
    }
  });

  it('bends a sliced flank with unit normals', () => {
    const geo = flankCarve(SHAPE)(sliceCarve(flankPlanes(SHAPE))(slabWithColor()));
    const pos = geo.getAttribute('position');
    const nor = geo.getAttribute('normal');
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      expect(nor.getX(i) ** 2 + nor.getY(i) ** 2 + nor.getZ(i) ** 2).toBeCloseTo(1, 4);
      if (Math.abs(pos.getX(i)) < 0.45) continue;
      lo = Math.min(lo, pos.getX(i));
      hi = Math.max(hi, pos.getX(i));
    }
    expect(hi - lo).toBeGreaterThan(0.01);
  });

  it('reads the same offset the carve applies', () => {
    expect(flankOffset(SHAPE, 0.1, 0)).toBeCloseTo(-0.03, 6);
    expect(flankOffset(SHAPE, 0.9, 0)).toBeCloseTo(0.02, 6);
    expect(flankOffset(SHAPE, 5, 0)).toBeCloseTo(0.02, 6);
  });
});

describe('passenger kit bumper', () => {
  const spec = CONFIG.VEHICLES.hatch;
  const rigSpec = { len: spec.len, wid: spec.wid, hgt: spec.hgt };
  const d = dimsFor(rigSpec);
  const arches = archesFor(d, wheelSlotsFor('hatch', spec));

  for (const [name, cap, opts] of [['front', frontCap(d), FRONT_BUMPER], ['rear', rearCap(d), REAR_BUMPER]] as const) {
    it(`wraps the ${name} bumper to the shell and stops at the arch`, () => {
      const bin = new PartBin();
      addBumper(bin, capFrame(d), cap, arches, opts);
      const geo = bin.build();
      const pos = geo.getAttribute('position');
      const nor = geo.getAttribute('normal');
      const arch = arches.find((a) => a.side === 1 && a.z * cap.dir > 0)!;
      const mid = (opts.y0 + opts.y1) / 2;
      let maxX = 0;
      let nearest = Infinity;
      for (let i = 0; i < pos.count; i++) {
        maxX = Math.max(maxX, Math.abs(pos.getX(i)));
        if (pos.getX(i) < 0.9 || Math.abs(pos.getY(i) - mid) > 0.02) continue;
        nearest = Math.min(nearest, Math.abs(pos.getZ(i) - arch.z));
      }
      expect(maxX).toBeGreaterThanOrEqual(d.shellX);
      expect(Math.abs(nearest - (arch.rx + opts.gap))).toBeLessThan(opts.gap + 0.01);
      let outer = 0, inner = 0;
      for (let i = 0; i < pos.count; i++) {
        if (Math.abs(pos.getX(i)) > 0.05) continue;
        const depth = pos.getZ(i) * cap.dir - cap.tipZ;
        if (Math.abs(depth - opts.face) < 0.001) {
          expect(nor.getZ(i) * cap.dir).toBeGreaterThan(0.7);
          outer++;
        }
        if (Math.abs(depth + opts.under) < 0.001 && pos.getY(i) > opts.y0 + 0.001) {
          expect(nor.getZ(i) * cap.dir).toBeLessThan(-0.7);
          inner++;
        }
      }
      expect(outer).toBeGreaterThan(0);
      expect(inner).toBeGreaterThan(0);
    });
  }
});

describe('Passenger slab normals', () => {
  it('keeps roundedSlab flank normals exactly sideways', () => {
    const profile: [number, number][] = [[-1, 0], [1, 0], [1, 1], [0.2, 1.2], [-1, 1]];
    for (const steps of [1, 3]) {
      const geo = roundedSlab(profile, 1, 0.05, steps);
      const pos = geo.getAttribute('position');
      const nor = geo.getAttribute('normal');
      let flank = 0;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        if (Math.abs(x) < 0.5 - 1e-6) continue;
        flank++;
        expect(nor.getX(i)).toBe(Math.sign(x));
        expect(nor.getY(i)).toBe(0);
        expect(nor.getZ(i)).toBe(0);
      }
      expect(flank).toBeGreaterThan(0);
    }
  });
});


describe('Passenger fascia construction', () => {
  it('cuts a real aperture while retaining the surrounding panel', () => {
    const plane = new THREE.PlaneGeometry(2,2);
    const cut = cutOpenings(plane, [[[-0.3,-0.4],[-0.3,0.4],[0.3,0.4],[0.3,-0.4]]]);
    const material = new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
    const mesh = new THREE.Mesh(cut,material);
    mesh.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(new THREE.Vector3(0,0,1),new THREE.Vector3(0,0,-1));
    expect(ray.intersectObject(mesh).length).toBe(0);
    ray.set(new THREE.Vector3(0.7,0,1),new THREE.Vector3(0,0,-1));
    expect(ray.intersectObject(mesh).length).toBeGreaterThan(0);
    cut.dispose(); material.dispose();
  });

  it('keeps curved solid faces visible from the nose and tail with real thickness', () => {
    const d = dimsFor(CONFIG.VEHICLES.hatch);
    for(const cap of [frontCap(d),rearCap(d)]) {
      const map=capFaceMap(capFrame(d),cap), bin=new PartBin();
      solid(bin,map,[[0.4,-0.8],[0.5,-0.8],[0.5,0.8],[0.4,0.8]],-0.05,0.015,0xffffff);
      const geo=bin.build(),mat=new THREE.MeshBasicMaterial(),mesh=new THREE.Mesh(geo,mat);
      mesh.updateMatrixWorld(true);
      const p=map.at(0.45,0,0);
      const ray=new THREE.Raycaster(new THREE.Vector3(p[0],p[1],p[2]+cap.dir),new THREE.Vector3(0,0,-cap.dir));
      const hits=ray.intersectObject(mesh);
      expect(hits.length).toBeGreaterThan(0);
      expect(hits[0].distance).toBeCloseTo(0.985,2);
      ray.set(new THREE.Vector3(p[0],p[1],p[2]-cap.dir),new THREE.Vector3(0,0,cap.dir));
      expect(ray.intersectObject(mesh)[0].distance).toBeCloseTo(0.95,2);
      geo.dispose();mat.dispose();
    }
  });
});
