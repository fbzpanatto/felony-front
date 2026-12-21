import * as T from 'three';
import type { Vehicle } from '../../models/vehicle';
import { ROAD_DEPTH } from './road-depth';

const limit = 32;

export function visibleParkedCar(car: Vehicle | undefined, scene: T.Scene): Vehicle | null {
  if (car?.role !== 'player' || car.isStored || !car.mesh?.visible || !car.body?.visible) return null;
  return car.mesh.parent === scene ? car : null;
}

export class VehicleContact {
  private readonly transform = new T.Matrix4();
  private readonly size = new T.Vector3();
  private readonly batch = new T.InstancedMesh(
    new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new T.ShaderMaterial({
      ...ROAD_DEPTH, transparent: true, depthWrite: false,
      vertexShader: `
        varying vec2 offset;
        varying vec4 contact;
        void main() {
          offset = position.xz * 2.;
          contact = vec4(instanceMatrix[0].w, instanceMatrix[1].w, instanceMatrix[2].w, instanceMatrix[3].w);
          vec3 p = (instanceMatrix * vec4(position, 1.)).xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
        }`,
      fragmentShader: `
        varying vec2 offset;
        varying vec4 contact;
        void main() {
          vec2 q = offset * offset;
          float belly = 1. - smoothstep(.06, 1., q.x + q.y * (.55 + .45 * q.y));
          vec2 dz = abs(offset.y - contact.zw);
          vec2 pad = vec2(abs(offset.x) - contact.y, min(dz.x, dz.y)) * vec2(3.6, 5.);
          float tires = 1. - smoothstep(.0, 1., dot(pad, pad));
          gl_FragColor = vec4(.003, .004, .006, contact.x * (belly + (1. - belly) * tires));
          #include <colorspace_fragment>
        }`,
    }), limit
  );

  constructor() {
    this.batch.name = 'Vehicle contact';
    this.batch.frustumCulled = false;
    this.batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
  }

  begin(scene: T.Scene): void {
    if (this.batch.parent !== scene) scene.add(this.batch);
    this.batch.count = 0;
    this.batch.visible = false;
  }

  add(car: Vehicle | null, distanceSq = 0): void {
    if (!car?.mesh?.visible || car.mesh.parent !== this.batch.parent || car.isStored ||
        this.batch.count >= limit || distanceSq >= 42 ** 2) return;
    const { mesh, spec } = car;
    this.size.set(spec.wid * 1.32, 1, spec.len * 1.12);
    const m = this.transform.compose(mesh.position, mesh.quaternion, this.size);
    m.elements[13] += .055;
    let track = 0, front = -Infinity, rear = Infinity;
    const wheels = car.wheelContacts;
    for (let i = 0; i < wheels.length; i++) {
      const { x, z } = wheels[i];
      track = Math.max(track, Math.abs(x));
      front = Math.max(front, z);
      rear = Math.min(rear, z);
    }
    // The shader uses only xyz for position, leaving the last row for contact data.
    m.elements[3] = .61 * (1 - T.MathUtils.smoothstep(distanceSq, 25 ** 2, 42 ** 2));
    m.elements[7] = wheels.length ? Math.min(.71, 2 * track / this.size.x) : .63;
    m.elements[11] = Math.min(.79, (wheels.length ? 2 * front : car.wheelbase) / this.size.z);
    m.elements[15] = Math.max(-.79, (wheels.length ? 2 * rear : -car.wheelbase) / this.size.z);
    this.batch.setMatrixAt(this.batch.count++, m);
  }

  submit(): void {
    if (!this.batch.count) return;
    this.batch.visible = true;
    const buffer = this.batch.instanceMatrix;
    buffer.clearUpdateRanges();
    buffer.addUpdateRange(0, this.batch.count * 16);
    buffer.needsUpdate = true;
  }

  dispose(): void {
    this.batch.removeFromParent();
    this.batch.dispose();
    this.batch.geometry.dispose();
    this.batch.material.dispose();
  }
}
