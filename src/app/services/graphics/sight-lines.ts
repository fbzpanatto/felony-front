import * as THREE from 'three';

const MAX = 32;
const COLORS = {
  sight: new THREE.Color(0xff2b2b),
  radio: new THREE.Color(0xffc23f),
  prediction: new THREE.Color(0x278bff),
  following: new THREE.Color(0x35ec70),
};

export class SightLines {
  private readonly pos = new Float32Array(MAX * 6);
  private readonly col = new Float32Array(MAX * 6);
  private readonly geo = new THREE.BufferGeometry();
  private readonly lines: THREE.LineSegments;
  private n = 0;

  constructor() {
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    const mat = new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true });
    this.lines = new THREE.LineSegments(this.geo, mat);
    this.lines.frustumCulled = false;
    this.lines.renderOrder = 999;
  }

  begin(): void { this.n = 0; }

  add(ax: number, az: number, bx: number, bz: number, y: number, kind: keyof typeof COLORS): void {
    if (this.n >= MAX) return;
    const o = this.n++ * 6, c = COLORS[kind];
    this.pos.set([ax, y, az, bx, y, bz], o);
    this.col.set([c.r, c.g, c.b, c.r, c.g, c.b], o);
  }

  commit(scene: THREE.Scene): void {
    if (this.lines.parent !== scene) scene.add(this.lines);
    this.geo.setDrawRange(0, this.n * 2);
    (this.geo.attributes['position'] as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes['color'] as THREE.BufferAttribute).needsUpdate = true;
  }
}
