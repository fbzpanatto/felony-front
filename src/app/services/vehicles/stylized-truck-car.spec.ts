import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import { wheelSlotsFor } from './factory/wheels';
import { getStylizedRigModule } from './stylized/registry';
import { TRUCK_LIVERY_COLORS } from '../../models/vehicle-liveries';
import { buildTruckLiveryGeometry } from './factory/decals';
import { Pt } from './stylized/types';
import {
  StylizedTruckRig,
  TRUCK_COVER_GAP,
  TRUCK_LIVERY_ASPECT,
  TRUCK_LIVERY_OFFSET,
  buildProceduralTruckRig,
  disposeStylizedTruckAssets,
  truckArchLayout,
  truckBoxFloor,
  truckBoxFront,
  truckCabRear,
  truckCabRoof,
  truckLayering,
  truckLiverySegments,
  truckUnderbodyBottom,
  truckWheelClearance,
  truckWheelHalfWidth,
} from './stylized-truck-car';

const BODY = 0;
const TRIM = 1;
const GLASS = 2;
const TRIANGLE_CAP = 35000;

function insidePolygon(poly: readonly Pt[], z: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [zi, yi] = poly[i];
    const [zj, yj] = poly[j];
    if (yi > y !== yj > y && z < ((zj - zi) * (y - yi)) / (yj - yi) + zi) inside = !inside;
  }
  return inside;
}

function partAt(rig: StylizedTruckRig, index: number): THREE.Mesh {
  return rig.root.children[index] as THREE.Mesh;
}

function triangleCount(root: THREE.Object3D): number {
  let total = 0;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const geo = mesh.geometry;
    total += (geo.index ? geo.index.count : geo.getAttribute('position').count) / 3;
  });
  return total;
}

describe('procedural truck fallback', () => {
  const spec = CONFIG.VEHICLES.truck;
  const slots = wheelSlotsFor('truck', spec);
  const mats = {
    head: new THREE.MeshBasicMaterial(),
    tail: new THREE.MeshBasicMaterial(),
    blinker: new THREE.MeshBasicMaterial(),
  };
  const rigSpec = { len: spec.len, wid: spec.wid, hgt: spec.hgt };

  afterAll(() => {
    disposeStylizedTruckAssets();
    mats.head.dispose();
    mats.tail.dispose();
    mats.blinker.dispose();
  });

  it('registers the truck module', () => {
    expect(getStylizedRigModule('truck')).not.toBeNull();
  });

  it('derives two front wheels and a dual rear axle on the physics wheelbase', () => {
    expect(slots.length).toBe(6);
    const axle = (spec.len * CONFIG.WHEELBASE_RATIO) / 2;
    const front = slots.filter((slot) => slot.front);
    const rear = slots.filter((slot) => !slot.front);
    expect(front.length).toBe(2);
    expect(rear.length).toBe(4);
    for (const slot of front) expect(slot.z).toBeCloseTo(axle, 9);
    for (const slot of rear) expect(slot.z).toBeCloseTo(-axle, 9);
    for (const side of [1, -1]) {
      const own = rear.filter((slot) => Math.sign(slot.x) === side);
      expect(own.length).toBe(2);
      expect(Math.abs(own[0].x)).toBeGreaterThan(Math.abs(own[1].x));
    }
  });

  it('builds one wheel per slot and two steering pivots', () => {
    const rig = buildProceduralTruckRig(rigSpec, slots, mats);
    expect(rig.wheels.length).toBe(slots.length);
    expect(rig.frontWheelPivots.length).toBe(2);
    expect(rig.blinkerL.visible).toBeFalse();
    expect(rig.blinkerR.visible).toBeFalse();
  });

  it('reuses cached geometries and materials across builds', () => {
    const a = buildProceduralTruckRig(rigSpec, slots, mats);
    const b = buildProceduralTruckRig(rigSpec, slots, mats);
    expect(a.root).not.toBe(b.root);
    expect(partAt(a, BODY).geometry).toBe(partAt(b, BODY).geometry);
    expect(partAt(a, TRIM).geometry).toBe(partAt(b, TRIM).geometry);
    expect(partAt(a, GLASS).geometry).toBe(partAt(b, GLASS).geometry);
    expect(a.wheels[0].geometry).toBe(b.wheels[0].geometry);
    expect(partAt(a, BODY).material).toBe(partAt(b, BODY).material);
  });

  it('stays under the triangle budget, keeps the roof at spec height and the nose inside the envelope', () => {
    const rig = buildProceduralTruckRig(rigSpec, slots, mats);
    const triangles = triangleCount(rig.root);
    console.log(`stylized truck triangles: ${triangles}`);
    expect(triangles).toBeLessThan(TRIANGLE_CAP);
    const box = new THREE.Box3().setFromObject(rig.root);
    expect(box.max.z).toBeLessThanOrEqual(spec.len / 2 + 1e-6);
    expect(box.max.y).toBeGreaterThanOrEqual(spec.hgt - 1e-6);
    expect(box.max.y).toBeLessThanOrEqual(spec.hgt + 0.02);
  });

  it('fills every part bin', () => {
    const rig = buildProceduralTruckRig(rigSpec, slots, mats);
    for (const index of [BODY, TRIM, GLASS]) {
      expect(partAt(rig, index).geometry.getAttribute('position').count).toBeGreaterThan(0);
    }
  });

  it('tints glass per part through vertex colors', () => {
    const rig = buildProceduralTruckRig(rigSpec, slots, mats);
    const glass = partAt(rig, GLASS);
    expect((glass.material as THREE.MeshStandardMaterial).vertexColors).toBeTrue();
    const color = glass.geometry.getAttribute('color');
    const tints = new Set<string>();
    for (let i = 0; i < color.count; i++) tints.add(`${color.getX(i).toFixed(4)},${color.getY(i).toFixed(4)},${color.getZ(i).toFixed(4)}`);
    expect(tints.size).toBeGreaterThanOrEqual(3);
  });

  it('keeps the overall length at about 85% of the bus', () => {
    const bus = CONFIG.VEHICLES.bus;
    expect(spec.len / bus.len).toBeCloseTo(0.85, 2);
    const rig = buildProceduralTruckRig(rigSpec, slots, mats);
    const box = new THREE.Box3().setFromObject(rig.root);
    const length = box.max.z - box.min.z;
    expect(length / bus.len).toBeGreaterThan(0.8);
    expect(length / bus.len).toBeLessThan(0.89);
  });

  it('keeps the cab lower and in front of the box with a gap', () => {
    expect(truckCabRoof(spec)).toBeLessThan(spec.hgt);
    expect(truckCabRear(spec)).toBeGreaterThan(truckBoxFront(spec));
  });

  it('keeps the box floor and underbody above the wheel tops', () => {
    const clearance = truckWheelClearance();
    for (const slot of slots) {
      const wheelTop = slot.y + slot.r;
      expect(truckBoxFloor(spec)).toBeGreaterThan(wheelTop + clearance);
      expect(truckUnderbodyBottom(spec)).toBeGreaterThanOrEqual(wheelTop + clearance - 1e-9);
    }
  });

  describe('livery layout', () => {
    const layout = truckLiverySegments(rigSpec, slots);
    const layering = truckLayering(rigSpec);
    const shellX = spec.wid / 2 - 0.04;

    it('has exactly one full-length segment per side', () => {
      expect(layout.segments.length).toBe(2);
      for (const side of [1, -1]) {
        const own = layout.segments.filter((s) => s.side === side);
        expect(own.length).toBe(1);
        expect(own[0].z0).toBe(layout.zLo);
        expect(own[0].z1).toBe(layout.zHi);
      }
    });

    it('maps each side to the full uv range', () => {
      const geo = buildTruckLiveryGeometry(rigSpec, slots);
      const uv = geo.getAttribute('uv');
      const pos = geo.getAttribute('position');
      for (const side of [1, -1]) {
        const us: number[] = [];
        const vs: number[] = [];
        for (let i = 0; i < uv.count; i++) {
          if (Math.sign(pos.getX(i)) !== side) continue;
          us.push(uv.getX(i));
          vs.push(uv.getY(i));
        }
        expect(us.length).toBeGreaterThan(0);
        expect(Math.min(...us)).toBeCloseTo(0, 6);
        expect(Math.max(...us)).toBeCloseTo(1, 6);
        expect(Math.min(...vs)).toBeCloseTo(0, 6);
        expect(Math.max(...vs)).toBeCloseTo(1, 6);
      }
    });

    it('sits on the box side between floor and roof', () => {
      for (const s of layout.segments) {
        expect(s.x).toBeCloseTo(shellX + TRUCK_LIVERY_OFFSET, 9);
        expect(s.y0).toBeGreaterThan(truckBoxFloor(spec));
        expect(s.y1).toBeLessThan(spec.hgt);
        expect(s.z1).toBeGreaterThan(s.z0);
      }
      expect(layout.y1 - layout.y0).toBeCloseTo((layout.zHi - layout.zLo) / TRUCK_LIVERY_ASPECT, 9);
    });

    it('keeps every cover layer in front of its livery plane', () => {
      expect(layering.liveryX).toBeCloseTo(spec.wid * 0.44 - 0.04 + TRUCK_LIVERY_OFFSET, 9);
      expect(layering.boxLiveryX).toBeCloseTo(shellX + TRUCK_LIVERY_OFFSET, 9);
      expect(layering.boxRailOuterX - layering.boxLiveryX).toBeGreaterThanOrEqual(TRUCK_COVER_GAP - 1e-9);
      const min = layering.liveryX + TRUCK_COVER_GAP;
      for (const x of [layering.archHoleOuterX, layering.archRimOuterX, layering.doorFrameOuterX, layering.doorLeafOuterX]) {
        expect(x).toBeGreaterThanOrEqual(min - 1e-9);
        expect(x).toBeGreaterThanOrEqual(layering.liveryX + 0.008 - 1e-9);
      }
    });
  });

  describe('wheel arches', () => {
    const arches = truckArchLayout(rigSpec, slots);
    const layering = truckLayering(rigSpec);
    const openX = spec.wid * 0.44 - 0.04;

    it('centers one arch on every front wheel slot', () => {
      expect(arches.length).toBe(2);
      for (const slot of slots) {
        if (!slot.front) continue;
        const match = arches.find((a) => Math.abs(a.z - slot.z) < 1e-6 && a.side === (slot.x < 0 ? -1 : 1));
        expect(match).toBeDefined();
        expect(match!.cy).toBeCloseTo(slot.y, 9);
        expect(match!.rx).toBeGreaterThan(slot.r);
        expect(match!.ry).toBeGreaterThan(slot.r);
      }
    });

    it('puts hole panels outside the livery plane and inside the cab skin', () => {
      for (const arch of arches) {
        expect(arch.holeOuterX).toBeGreaterThanOrEqual(layering.liveryX + TRUCK_COVER_GAP - 1e-9);
        expect(arch.rimOuterX).toBeGreaterThanOrEqual(layering.liveryX + TRUCK_COVER_GAP - 1e-9);
        expect(arch.rimOuterX).toBeGreaterThan(openX);
        expect(arch.z - arch.rx - 0.02).toBeGreaterThanOrEqual(truckCabRear(spec) - 1e-9);
      }
      expect(layering.doorFrameOuterX).toBeGreaterThan(layering.liveryX);
      expect(layering.archRimOuterX - layering.archHoleOuterX).toBeGreaterThanOrEqual(0.008 + 0.015 - 1e-9);
      expect(layering.doorLeafOuterX - layering.doorFrameOuterX).toBeGreaterThanOrEqual(0.008 - 1e-9);
    });
  });

  describe('wheel wells', () => {
    const arches = truckArchLayout(rigSpec, slots);
    const clearance = truckWheelClearance();
    const steerMax = spec.steerMax;
    const rig = buildProceduralTruckRig(rigSpec, slots, mats);

    function wheelCenter(index: number): THREE.Vector3 {
      const slot = slots[index];
      const pivot = slot.front ? rig.wheels[index].parent as THREE.Object3D : rig.wheels[index];
      return pivot.position.clone();
    }

    function archFor(index: number): (typeof arches)[number] {
      return arches[index];
    }

    it('keeps every swept front wheel point inside its cavity at all steer angles', () => {
      const pos = rig.wheels[0].geometry.getAttribute('position');
      slots.forEach((slot, index) => {
        if (!slot.front) return;
        const arch = archFor(index);
        const center = wheelCenter(index);
        const angles = [-steerMax, 0, steerMax];
        for (const steer of angles) {
          const cos = Math.cos(steer);
          const sin = Math.sin(steer);
          for (let i = 0; i < pos.count; i++) {
            const lx = pos.getX(i) * slot.w;
            const ly = pos.getY(i) * slot.r;
            const lz = pos.getZ(i) * slot.r;
            const x = Math.abs(center.x + lx * cos + lz * sin);
            const z = center.z - lx * sin + lz * cos;
            const y = center.y + ly;
            expect(x).toBeGreaterThanOrEqual(arch.innerWallX + clearance - 1e-6);
            if (steer === 0) expect(x).toBeLessThanOrEqual(arch.rimOuterX);
            expect(y).toBeLessThan(arch.crownY);
            expect(Math.abs(z - arch.z)).toBeLessThan(arch.rx);
            if (y >= arch.outline[0][1]) expect(insidePolygon(arch.outline, z, y)).toBeTrue();
          }
        }
      });
    });

    it('raycasts inward and upward from every front wheel center with clearance', () => {
      const solid = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
      const meshes = [partAt(rig, BODY), partAt(rig, TRIM)].map((m) => new THREE.Mesh(m.geometry, solid));
      const caster = new THREE.Raycaster();
      slots.forEach((slot, index) => {
        if (!slot.front) return;
        const center = wheelCenter(index);
        const steer = 0;
        const half = truckWheelHalfWidth(slot);
        const xInner = half * Math.cos(steer) + slot.r * Math.sin(steer);
        const inward = new THREE.Vector3(-Math.sign(center.x), 0, 0);
        caster.set(center, inward);
        const sideHit = caster.intersectObjects(meshes, false)[0];
        expect(sideHit).toBeDefined();
        expect(sideHit.distance).toBeGreaterThanOrEqual(xInner + clearance - 1e-6);
        caster.set(center, new THREE.Vector3(0, 1, 0));
        const upHit = caster.intersectObjects(meshes, false)[0];
        expect(upHit).toBeDefined();
        expect(upHit.distance).toBeGreaterThanOrEqual(slot.r + clearance - 1e-6);
      });
      solid.dispose();
    });
  });

  describe('window backing', () => {
    const BACKING_COLORS = [0x2a3039, 0x0d1015].map((hex) => new THREE.Color(hex));

    function triangles(geo: THREE.BufferGeometry): THREE.Vector3[][] {
      const pos = geo.getAttribute('position');
      const out: THREE.Vector3[][] = [];
      const count = geo.index ? geo.index.count : pos.count;
      for (let i = 0; i < count; i += 3) {
        out.push([0, 1, 2].map((k) => {
          const v = geo.index ? geo.index.getX(i + k) : i + k;
          return new THREE.Vector3().fromBufferAttribute(pos, v);
        }));
      }
      return out;
    }

    function isBacking(geo: THREE.BufferGeometry, tri: number): boolean {
      const color = geo.getAttribute('color');
      const index = geo.index ? geo.index.getX(tri * 3) : tri * 3;
      return BACKING_COLORS.some((c) => Math.abs(c.r - color.getX(index)) < 1e-3 && Math.abs(c.g - color.getY(index)) < 1e-3 && Math.abs(c.b - color.getZ(index)) < 1e-3);
    }

    function contains(tri: THREE.Vector3[], p: THREE.Vector3, n: THREE.Vector3): boolean {
      const [a, b, c] = tri;
      const eps = 1e-4;
      return [[a, b], [b, c], [c, a]].every(([u, v]) => {
        const side = new THREE.Vector3().subVectors(v, u).cross(new THREE.Vector3().subVectors(p, u)).dot(n);
        return side >= -eps;
      });
    }

    it('places dark backing quads 0.004 to 0.02 behind every glass pane', () => {
      const rig = buildProceduralTruckRig(rigSpec, slots, mats);
      const trimGeo = partAt(rig, TRIM).geometry;
      const trim = triangles(trimGeo);
      const backing = trim.filter((_, i) => isBacking(trimGeo, i));
      expect(backing.length).toBeGreaterThan(0);
      const glass = triangles(partAt(rig, GLASS).geometry);
      expect(glass.length).toBeGreaterThan(0);
      const center = new THREE.Vector3(0, spec.hgt / 2, 0);
      for (const tri of glass) {
        const centroid = tri[0].clone().add(tri[1]).add(tri[2]).divideScalar(3);
        const normal = new THREE.Vector3().subVectors(tri[1], tri[0]).cross(new THREE.Vector3().subVectors(tri[2], tri[0])).normalize();
        if (normal.dot(centroid.clone().sub(center)) < 0) normal.negate();
        const found = backing.some((b) => {
          const bn = new THREE.Vector3().subVectors(b[1], b[0]).cross(new THREE.Vector3().subVectors(b[2], b[0])).normalize();
          if (Math.abs(bn.dot(normal)) < 0.999) return false;
          const depth = centroid.clone().sub(b[0]).dot(normal);
          if (depth < 0.004 || depth > 0.02) return false;
          const projected = centroid.clone().addScaledVector(normal, -depth);
          return contains(b, projected, bn) || contains(b, projected, bn.clone().negate());
        });
        expect(found).toBeTrue();
      }
    });

    it('caps body material channels at 0xee', () => {
      for (const color of TRUCK_LIVERY_COLORS) {
        const rig = buildProceduralTruckRig(rigSpec, slots, mats, color);
        const hex = (partAt(rig, BODY).material as THREE.MeshStandardMaterial).color.getHex();
        expect((hex >> 16) & 0xff).toBeLessThanOrEqual(0xee);
        expect((hex >> 8) & 0xff).toBeLessThanOrEqual(0xee);
        expect(hex & 0xff).toBeLessThanOrEqual(0xee);
      }
    });
  });

  it('keeps livery vertices on the box side, clear of the cab', () => {
    const pos = buildTruckLiveryGeometry(rigSpec, slots).getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      expect(pos.getZ(i)).toBeLessThan(truckCabRear(spec));
    }
  });
});
