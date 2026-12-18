import { Matrix3, Matrix4, Mesh, Vector3, Vector4 } from 'three';
import { fractureGlass } from './glass-fracture';
import { attachPlayerGlass } from './player-glass';
import { WindowImpact } from './window-impact';
import type { Vehicle } from './vehicle';

function sites(): Vector4[] {
  return Array.from({ length: 4 }, () => new Vector4(0, 0, 0, 0));
}

function smooth(min: number, max: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - min) / (max - min)));
  return t * t * (3 - 2 * t);
}

function preparePart(mesh: Mesh, local: Matrix4, axle: number, body: boolean) {
  const source = mesh.geometry;
  const geometry = source.clone();
  const position = geometry.getAttribute('position');
  const rest = source.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  if (body) geometry.setAttribute('restPoint', position.clone());
  const point = new Vector3();
  const coords = new Float32Array(position.count * 4);
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(rest, i).applyMatrix4(local).toArray(coords, i * 4);
    const arch = 1 - smooth(.25, .65, Math.abs(Math.abs(point.z) - axle));
    coords[i * 4 + 3] = 1 - .84 * arch * (1 - smooth(.5, .86, point.y));
  }
  mesh.geometry = geometry;
  const inverse = new Matrix3().setFromMatrix4(local).invert();
  const normalMatrix = new Matrix3().setFromMatrix4(local).transpose()
    .multiplyScalar(1 / new Vector3().setFromMatrixColumn(local, 0).length());
  return { mesh, source, geometry, position, normal, rest, coords, body, inverse, normalMatrix };
}

export class PanelDamage {
  private readonly dents = sites();
  private readonly axes = sites();
  private readonly glassHits = sites();
  private readonly parts: ReturnType<typeof preparePart>[] = [];
  private readonly restoreGlass?: () => void;
  private readonly detachGlass?: () => void;
  private readonly windows?: WindowImpact;
  private readonly slope = new Vector3();
  private readonly shift = new Vector3();
  private readonly normal = new Vector3();

  constructor(private readonly car: Vehicle, panel: Mesh, local: Matrix4) {
    this.detachGlass = attachPlayerGlass(panel);
    const rootInverse = car.body.matrixWorld.clone().invert();
    const glass = car.body.getObjectByName('glb_glass');
    if (glass instanceof Mesh) {
      this.restoreGlass = fractureGlass(glass, rootInverse, this.glassHits);
      if (!['sedan', 'bavarian', 'taxi'].includes(car.type)) {
        this.windows = new WindowImpact(glass, rootInverse.clone().multiply(glass.matrixWorld), car);
      }
    }
    const add = (mesh: Mesh, matrix: Matrix4, main = false) => {
      this.parts.push(preparePart(mesh, matrix, car.wheelbase / 2, main));
      for (const lamp of mesh.children) {
        if (lamp instanceof Mesh && lamp.name.startsWith('glb_lamp_')) {
          this.parts.push(preparePart(lamp, matrix, car.wheelbase / 2, false));
        }
      }
    };
    add(panel, local, true);
    const extra = car.type === 'truck' ? ['cargo_shell', 'cargo_trim'] :
      car.type === 'semi' ? ['tractor_chassis'] : car.type === 'moto' ? ['moto_steer'] : [];
    for (const name of extra) {
      const mesh = car.body.getObjectByName(name);
      if (!(mesh instanceof Mesh)) continue;
      mesh.matrixWorldNeedsUpdate = true;
      mesh.updateWorldMatrix(true, false);
      add(mesh, rootInverse.clone().multiply(mesh.matrixWorld));
    }
  }

  private bake(): void {
    const { shift, slope, normal } = this;
    for (const part of this.parts) {
      const { position, rest, coords, body, source } = part;
      for (let i = 0; i < position.count; i++) {
        const j = i * 4, x = coords[j], y = coords[j + 1], z = coords[j + 2];
        shift.set(0, 0, 0);
        slope.set(0, 0, 0);
        for (let k = 0; k < this.dents.length; k++) {
          const hit = this.dents[k], axis = this.axes[k];
          if (!hit.w) break;
          const dx = x - hit.x, dy = y - hit.y, dz = z - hit.z;
          const radius = .54 + hit.w * 1.85;
          const weight = 1 - (dx * dx + dy * dy + dz * dz) / (radius * radius);
          if (weight <= 0) continue;
          const depth = hit.w * coords[j + 3] * (1 - smooth(.78, 1 + .18 * Math.abs(axis.y), y));
          const fold = dx * 8 + dy * 17 + dz * 9;
          const amount = depth * weight * weight;
          const push = amount * (1 + .13 * Math.sin(fold));
          shift.x += axis.x * push;
          shift.z += axis.y * push;
          shift.y += amount * .45 * Math.sin(3 * dy);
          if (!body) continue;
          const gradient = depth * 4 * weight / (radius * radius);
          const crease = amount * .13 * Math.cos(fold);
          slope.x += dx * gradient - 8 * crease;
          slope.y += dy * gradient - 17 * crease;
          slope.z += dz * gradient - 9 * crease;
        }
        shift.applyMatrix3(part.inverse);
        position.setXYZ(i, rest.getX(i) + shift.x, rest.getY(i) + shift.y, rest.getZ(i) + shift.z);
        if (!body) continue;
        normal.fromBufferAttribute(source.attributes['normal'], i);
        if (slope.lengthSq()) normal.addScaledVector(slope.applyMatrix3(part.normalMatrix), -.66).normalize();
        part.normal.setXYZ(i, normal.x, normal.y, normal.z);
      }
      position.needsUpdate = true;
      if (body) part.normal.needsUpdate = true;
    }
  }

  hit(x: number, z: number, speed: number, nx: number, nz: number): void {
    if (speed <= 5) return;
    const { spec, type } = this.car;
    const side = Math.abs(nx) > Math.abs(nz);
    const limit = type === 'moto' ? .075 : side ? .195 : .34;
    const depth = limit * Math.min(1, (speed - 5) / 25);
    let index = 0;
    for (let i = 0; i < this.dents.length; i++) {
      const d = this.dents[i];
      if (d.w && Math.hypot(x - d.x, z - d.z) < .52) { index = i; break; }
      if (d.w < this.dents[index].w) index = i;
    }
    const dent = this.dents[index];
    const near = dent.w > 0 && Math.hypot(x - dent.x, z - dent.z) < .52;
    if (near || depth > dent.w) {
      const amount = near ? Math.min(limit, Math.hypot(depth, dent.w)) : depth;
      const edge = spec.len / 2 - (type === 'truck' || type === 'semi' ? .6 : 0);
      dent.set(x, Math.min(.7, spec.hgt * .41), Math.max(-spec.len / 2, Math.min(edge, z)), amount);
      this.axes[index].set(nx, nz, 0, 0);
      this.bake();
    }
    if (speed < (side ? 12 : 16)) return;
    const sedan = type === 'sedan' || type === 'taxi';
    const slot = side ? (x > 0 ? 0 : 1) : (z > 0 ? 2 : 3);
    const pane = this.glassHits[slot];
    const strength = Math.min(1, Math.hypot(pane.w, (speed - (side ? 9 : 13)) / 17));
    if (this.windows) return this.windows.place(pane, slot, x, z, strength);
    const y = sedan ? 1.19 : 1.07;
    if (side) pane.set(Math.sign(x) * .78, y, Math.max(-1.06, Math.min(.43, z)), -strength);
    else pane.set(Math.max(-.58, Math.min(.58, x)), y, z > 0 ? (sedan ? .89 : .66) : -1.49, strength);
  }

  reset(): void {
    for (const pane of this.glassHits) pane.w = 0;
    if (!this.dents[0].w) return;
    for (const dent of this.dents) dent.w = 0;
    for (const part of this.parts) {
      part.position.array.set(part.rest.array);
      part.position.needsUpdate = true;
      if (!part.body) continue;
      part.normal.array.set(part.source.attributes['normal'].array);
      part.normal.needsUpdate = true;
    }
  }

  dispose(): void {
    this.restoreGlass?.();
    for (const { mesh, source, geometry } of this.parts) {
      if (mesh.geometry === geometry) mesh.geometry = source;
      geometry.dispose();
    }
    this.detachGlass?.();
  }
}
