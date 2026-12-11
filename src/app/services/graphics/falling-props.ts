import * as THREE from 'three';

interface Falling {
  pivot: THREE.Group;
  axis: THREE.Vector3;
  angle: number;
  omega: number;
  slideX: number;
  slideZ: number;
  t: number;
  owned: THREE.Material[];
}

const FALL_ANGLE = Math.PI / 2 - 0.08;
const REST_TIME = 2.6;
const SINK_TIME = 0.9;

/** Postes e semáforos derrubados: tombam na direção do carro, descansam e afundam no chão. */
export class FallingProps {
  private readonly list: Falling[] = [];

  constructor(private readonly scene: () => THREE.Scene) {}

  /** `meshes` já posicionados relativos à base; `owned` são materiais clonados para descartar no fim. */
  spawn(meshes: THREE.Object3D[], baseX: number, baseY: number, baseZ: number, dirX: number, dirZ: number, speed: number, owned: THREE.Material[]): void {
    const len = Math.hypot(dirX, dirZ) || 1;
    const fx = dirX / len, fz = dirZ / len;
    const pivot = new THREE.Group();
    pivot.position.set(baseX, baseY, baseZ);
    for (const m of meshes) pivot.add(m);
    this.scene().add(pivot);
    this.list.push({
      pivot, axis: new THREE.Vector3(fz, 0, -fx), angle: 0, omega: 1.2 + speed * 0.06,
      slideX: fx * speed * 0.25, slideZ: fz * speed * 0.25, t: 0, owned,
    });
  }

  update(dt: number): void {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const f = this.list[i];
      f.t += dt;
      if (f.angle < FALL_ANGLE || f.omega !== 0) {
        f.omega += (2.5 + 7 * Math.sin(f.angle)) * dt;
        f.angle += f.omega * dt;
        if (f.angle >= FALL_ANGLE) {
          f.angle = FALL_ANGLE;
          f.omega = Math.abs(f.omega) > 1.2 ? -f.omega * 0.18 : 0;
        }
        f.pivot.quaternion.setFromAxisAngle(f.axis, f.angle);
      }
      const decay = Math.exp(-3 * dt);
      f.slideX *= decay; f.slideZ *= decay;
      f.pivot.position.x += f.slideX * dt;
      f.pivot.position.z += f.slideZ * dt;
      if (f.t > REST_TIME) f.pivot.position.y -= dt * 1.2;
      if (f.t < REST_TIME + SINK_TIME) continue;
      f.pivot.removeFromParent();
      for (const m of f.owned) m.dispose();
      this.list.splice(i, 1);
    }
  }
}
