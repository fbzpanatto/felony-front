import * as THREE from 'three';

const forward = new THREE.Vector3();

export function renderedForward(mesh: THREE.Object3D, out: THREE.Vector3): THREE.Vector3 {
  return out.set(0, 0, 1).applyQuaternion(mesh.quaternion);
}

export function renderedYaw(mesh: THREE.Object3D): number {
  renderedForward(mesh, forward);
  return Math.atan2(forward.x, forward.z);
}

interface Pose {
  readonly p: THREE.Vector3;
  readonly q: THREE.Quaternion;
  seen: number;
}

interface Saved {
  o: THREE.Object3D;
  readonly p: THREE.Vector3;
  readonly q: THREE.Quaternion;
}

const SNAP_SQ = 8 * 8;

export class RenderInterpolator {
  private readonly prev = new Map<THREE.Object3D, Pose>();
  private readonly saved: Saved[] = [];
  private savedCount = 0;
  private generation = 0;

  capture(objects: Iterable<THREE.Object3D | null | undefined>): void {
    this.restore();
    const gen = ++this.generation;
    for (const o of objects) {
      if (!o) continue;
      let pose = this.prev.get(o);
      if (!pose) {
        pose = { p: new THREE.Vector3(), q: new THREE.Quaternion(), seen: gen };
        this.prev.set(o, pose);
      }
      pose.p.copy(o.position);
      pose.q.copy(o.quaternion);
      pose.seen = gen;
    }
    for (const [o, pose] of this.prev) if (pose.seen !== gen) this.prev.delete(o);
  }

  apply(alpha: number): void {
    this.restore();
    const t = Math.min(1, Math.max(0, alpha));
    if (t === 1) return;
    for (const [o, pose] of this.prev) {
      if (pose.p.distanceToSquared(o.position) > SNAP_SQ) continue;
      const slot = this.saved[this.savedCount] ??= { o, p: new THREE.Vector3(), q: new THREE.Quaternion() };
      slot.o = o;
      slot.p.copy(o.position);
      slot.q.copy(o.quaternion);
      this.savedCount++;
      o.position.lerpVectors(pose.p, slot.p, t);
      o.quaternion.slerpQuaternions(pose.q, slot.q, t);
    }
  }

  lagX(o: THREE.Object3D | null | undefined): number {
    const s = this.savedOf(o);
    return s ? o!.position.x - s.p.x : 0;
  }

  lagY(o: THREE.Object3D | null | undefined): number {
    const s = this.savedOf(o);
    return s ? o!.position.y - s.p.y : 0;
  }

  lagZ(o: THREE.Object3D | null | undefined): number {
    const s = this.savedOf(o);
    return s ? o!.position.z - s.p.z : 0;
  }

  restore(): void {
    for (let i = 0; i < this.savedCount; i++) {
      const s = this.saved[i];
      s.o.position.copy(s.p);
      s.o.quaternion.copy(s.q);
    }
    this.savedCount = 0;
  }

  private savedOf(o: THREE.Object3D | null | undefined): Saved | null {
    if (!o) return null;
    for (let i = 0; i < this.savedCount; i++) if (this.saved[i].o === o) return this.saved[i];
    return null;
  }
}
