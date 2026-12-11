import * as THREE from 'three';

const LIFT = 1.4;
const BOB_AMP = 0.25;
const BOB_CADENCE = 3.2;
const SCREEN_SCALE = 0.045;

export class PlayerMarker {
  private readonly mesh: THREE.Mesh;
  private phase = 0;

  constructor() {
    const geo = new THREE.ConeGeometry(0.55, 1.2, 4, 1);
    geo.rotateX(Math.PI);
    const mat = new THREE.MeshBasicMaterial({ color: 0x46ff7a, depthTest: false, depthWrite: false, transparent: true, opacity: 0.92, fog: false });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.renderOrder = 999;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  update(scene: THREE.Scene, dt: number, visible: boolean, x: number, topY: number, z: number, camD: number): void {
    if (this.mesh.parent !== scene) scene.add(this.mesh);
    this.mesh.visible = visible;
    if (!visible) return;
    this.phase = (this.phase + dt * BOB_CADENCE) % (Math.PI * 2);
    const scale = camD * SCREEN_SCALE;
    this.mesh.scale.setScalar(scale);
    this.mesh.position.set(x, topY + LIFT + 0.6 * scale + Math.sin(this.phase) * BOB_AMP, z);
    this.mesh.rotation.y += dt * 1.5;
  }
}
