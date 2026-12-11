import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import { wheelSlotsFor } from './factory/wheels';
import { getStylizedRigModule } from './stylized/registry';
import { BUS_LIVERY_COLORS } from '../../models/vehicle-liveries';
import { buildBusLiveryGeometry } from './factory/decals';
import { Pt } from './stylized/types';
import {
  BUS_COVER_GAP,
  BUS_LIVERY_OFFSET,
  StylizedBusRig,
  buildStylizedBusRig,
  busArchLayout,
  busLayering,
  busWheelClearance,
  busWheelHalfWidth,
  busLiverySegments,
  disposeStylizedBusAssets,
} from './stylized-bus-car';

const BODY = 0;
const TRIM = 1;
const GLASS = 2;
const TRIANGLE_CAP = 40000;

function insidePolygon(poly: readonly Pt[], z: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [zi, yi] = poly[i];
    const [zj, yj] = poly[j];
    if (yi > y !== yj > y && z < ((zj - zi) * (y - yi)) / (yj - yi) + zi) inside = !inside;
  }
  return inside;
}

function partAt(rig: StylizedBusRig, index: number): THREE.Mesh {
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

describe('stylized bus rig', () => {
  const spec = CONFIG.VEHICLES.bus;
  const glbSlots = wheelSlotsFor('bus', spec);
  const slots = [0.32, -0.34].flatMap(z => [1, -1].map(side => ({
    x: side * (spec.wid / 2 - 0.44 * 0.12), y: 0.58, z: z * spec.len, r: 0.58, w: 0.44, front: z > 0,
  })));
  const mats = {
    head: new THREE.MeshBasicMaterial(),
    tail: new THREE.MeshBasicMaterial(),
    blinker: new THREE.MeshBasicMaterial(),
  };
  const rigSpec = { len: spec.len, wid: spec.wid, hgt: spec.hgt };

  afterAll(() => {
    disposeStylizedBusAssets();
    mats.head.dispose();
    mats.tail.dispose();
    mats.blinker.dispose();
  });

  it('registers the bus module', () => {
    expect(getStylizedRigModule('bus')).not.toBeNull();
  });

  it('aligns the two production axles to the GLB fitted inside the procedural envelope', () => {
    expect(glbSlots.length).toBe(4);
    expect(glbSlots.filter(slot => slot.front).length).toBe(2);
    const front = glbSlots.find(slot => slot.front)!;
    const rear = glbSlots.find(slot => !slot.front)!;
    expect((front.z - rear.z) / 0.5188).toBeCloseTo(11.96, 2);
    expect(Math.abs(front.x) / 0.32665).toBeCloseTo(3.48, 2);
    expect(front.r / 0.19173).toBeCloseTo(3.2, 2);
  });

  it('builds one wheel per slot and two steering pivots', () => {
    const rig = buildStylizedBusRig(rigSpec, slots, mats);
    expect(rig.wheels.length).toBe(slots.length);
    expect(rig.frontWheelPivots.length).toBe(2);
    expect(rig.blinkerL.visible).toBeFalse();
    expect(rig.blinkerR.visible).toBeFalse();
    for (const blinker of [rig.blinkerL, rig.blinkerR]) {
      expect((blinker.children[0] as THREE.Mesh).geometry.getAttribute('position').count).toBeGreaterThan(12);
    }
  });

  it('reuses cached geometries and materials across builds', () => {
    const a = buildStylizedBusRig(rigSpec, slots, mats);
    const b = buildStylizedBusRig(rigSpec, slots, mats);
    expect(a.root).not.toBe(b.root);
    expect(partAt(a, BODY).geometry).toBe(partAt(b, BODY).geometry);
    expect(partAt(a, TRIM).geometry).toBe(partAt(b, TRIM).geometry);
    expect(partAt(a, GLASS).geometry).toBe(partAt(b, GLASS).geometry);
    expect(a.wheels[0].geometry).toBe(b.wheels[0].geometry);
    expect(partAt(a, BODY).material).toBe(partAt(b, BODY).material);
  });

  it('stays under the triangle budget and inside the spec envelope', () => {
    const rig = buildStylizedBusRig(rigSpec, slots, mats);
    const triangles = triangleCount(rig.root);
    console.log(`stylized bus triangles: ${triangles}`);
    expect(triangles).toBeLessThan(TRIANGLE_CAP);
    const box = new THREE.Box3().setFromObject(rig.root);
    expect(box.max.z).toBeLessThanOrEqual(spec.len / 2 + 1e-6);
    expect(box.min.z).toBeGreaterThanOrEqual(-spec.len / 2 - 1e-6);
    expect(box.max.y).toBeCloseTo(spec.hgt, 3);
  });

  it('fills every part bin', () => {
    const rig = buildStylizedBusRig(rigSpec, slots, mats);
    for (const index of [BODY, TRIM, GLASS]) {
      expect(partAt(rig, index).geometry.getAttribute('position').count).toBeGreaterThan(0);
    }
  });

  it('curves the painted nose into the sides and the roof into the shoulders', () => {
    const { bodyMesh } = buildStylizedBusRig(rigSpec, slots, mats);
    const caster = new THREE.Raycaster();
    const sample = (x: number, y: number, z: number, direction: THREE.Vector3) => {
      caster.set(new THREE.Vector3(x, y, z), direction);
      return caster.intersectObject(bodyMesh, false)[0];
    };
    const front = new THREE.Vector3(0, 0, -1);
    const straight = sample(0, 1.6, 7, front);
    const corner = sample(spec.wid / 2 - 0.1, 1.6, 7, front);
    expect(straight.point.z - corner.point.z).toBeGreaterThan(0.08);
    expect(corner.normal!.x).toBeGreaterThan(0.35);
    expect(corner.normal!.z).toBeGreaterThan(0.35);

    const down = new THREE.Vector3(0, -1, 0);
    const roof = sample(0, 4, 0, down);
    const shoulder = sample(spec.wid / 2 - 0.1, 4, 0, down);
    expect(roof.point.y - shoulder.point.y).toBeGreaterThan(0.03);
    expect(shoulder.normal!.x).toBeGreaterThan(0.25);
  });

  it('uses the same opaque smoked finish across all panes', () => {
    const rig = buildStylizedBusRig(rigSpec, slots, mats);
    const glass = partAt(rig, GLASS);
    const material = glass.material as THREE.MeshStandardMaterial;
    expect(material.transparent).toBeFalse();
    expect(material.color.getHex()).toBe(0x232b38);
    expect(material.roughness).toBe(0.3);
    expect(material.envMapIntensity).toBe(0.45);
    expect(glass.receiveShadow).toBeTrue();
  });

  describe('livery layout', () => {
    const layout = busLiverySegments(rigSpec, slots);
    const layering = busLayering(rigSpec);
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
      const geo = buildBusLiveryGeometry(rigSpec, slots);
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

    it('sits on the shell between skirt and belt', () => {
      for (const s of layout.segments) {
        expect(s.x).toBeCloseTo(shellX + BUS_LIVERY_OFFSET, 9);
        expect(s.y0).toBeCloseTo(spec.hgt * 0.094 + 0.14, 5);
        expect(s.y1).toBeCloseTo(spec.hgt * 0.60 - 0.04, 5);
        expect(s.z1).toBeGreaterThan(s.z0);
      }
    });

    it('keeps every cover layer in front of the livery plane', () => {
      expect(layering.liveryX).toBeCloseTo(shellX + 0.012, 9);
      const min = layering.liveryX + BUS_COVER_GAP;
      for (const x of [layering.archHoleOuterX, layering.archRimOuterX, layering.doorFrameOuterX, layering.doorLeafOuterX]) {
        expect(x).toBeGreaterThanOrEqual(min - 1e-9);
        expect(x).toBeGreaterThanOrEqual(layering.liveryX + 0.008 - 1e-9);
      }
    });
  });

  describe('wheel arches', () => {
    const arches = busArchLayout(rigSpec, slots);
    const layering = busLayering(rigSpec);

    it('centers one arch on every wheel slot', () => {
      expect(arches.length).toBe(slots.length);
      for (const slot of slots) {
        const match = arches.find((a) => Math.abs(a.z - slot.z) < 1e-6 && a.side === (slot.x < 0 ? -1 : 1));
        expect(match).toBeDefined();
        expect(match!.cy).toBeCloseTo(slot.y, 9);
        expect(match!.rx).toBeGreaterThan(slot.r);
        expect(match!.ry).toBeGreaterThan(slot.r);
      }
    });

    it('puts hole panels outside the livery plane', () => {
      for (const arch of arches) {
        expect(arch.holeOuterX).toBeGreaterThanOrEqual(layering.liveryX + BUS_COVER_GAP - 1e-9);
        expect(arch.rimOuterX).toBeGreaterThanOrEqual(layering.liveryX + BUS_COVER_GAP - 1e-9);
      }
      expect(layering.doorFrameOuterX).toBeGreaterThan(layering.liveryX);
      expect(layering.archRimOuterX - layering.archHoleOuterX).toBeGreaterThanOrEqual(0.008 + 0.015 - 1e-9);
      expect(layering.doorLeafOuterX - layering.doorFrameOuterX).toBeGreaterThanOrEqual(0.008 - 1e-9);
    });
  });

  describe('wheel wells', () => {
    const arches = busArchLayout(rigSpec, slots);
    const clearance = busWheelClearance();
    const steerMax = spec.steerMax;
    const rig = buildStylizedBusRig(rigSpec, slots, mats);

    function wheelCenter(index: number): THREE.Vector3 {
      const slot = slots[index];
      const pivot = slot.front ? rig.wheels[index].parent as THREE.Object3D : rig.wheels[index];
      return pivot.position.clone();
    }

    function archFor(index: number): (typeof arches)[number] {
      return arches[index];
    }

    it('keeps every swept wheel point inside its cavity at all steer angles', () => {
      const pos = rig.wheels[0].geometry.getAttribute('position');
      slots.forEach((slot, index) => {
        const arch = archFor(index);
        const center = wheelCenter(index);
        const angles = slot.front ? [-steerMax, 0, steerMax] : [0];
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

    it('raycasts inward and upward from every wheel center with clearance', () => {
      const solid = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
      const meshes = [partAt(rig, BODY), partAt(rig, TRIM)].map((m) => new THREE.Mesh(m.geometry, solid));
      const caster = new THREE.Raycaster();
      slots.forEach((slot, index) => {
        const center = wheelCenter(index);
        const steer = slot.front ? steerMax : 0;
        const half = busWheelHalfWidth(slot);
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

    it('keeps livery vertices out of every arch notch', () => {
      const pos = buildBusLiveryGeometry(rigSpec, slots).getAttribute('position');
      for (const arch of arches) {
        for (let i = 0; i < pos.count; i++) {
          if (Math.sign(pos.getX(i)) !== arch.side) continue;
          expect(insidePolygon(arch.outline, pos.getZ(i), pos.getY(i))).toBeFalse();
        }
      }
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
      const rig = buildStylizedBusRig(rigSpec, slots, mats);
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
      for (let i = 0; i < 7; i++) {
        const rig = buildStylizedBusRig(rigSpec, slots, mats, BUS_LIVERY_COLORS[i]);
        const hex = (partAt(rig, BODY).material as THREE.MeshStandardMaterial).color.getHex();
        expect((hex >> 16) & 0xff).toBeLessThanOrEqual(0xee);
        expect((hex >> 8) & 0xff).toBeLessThanOrEqual(0xee);
        expect(hex & 0xff).toBeLessThanOrEqual(0xee);
      }
    });
  });
});
