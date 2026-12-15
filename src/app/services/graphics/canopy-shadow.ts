import * as THREE from 'three';

export const canopyShadowMaterial = new THREE.MeshBasicMaterial({ visible: false, shadowSide: THREE.DoubleSide });

export class CanopyShadow {
  private readonly vertices: number[] = [];
  private readonly indices: number[] = [];
  private readonly bounds = new THREE.Box3();
  private readonly point = new THREE.Vector3();

  leaf(x: number, y: number, z: number, width: number, height: number, depth: number): void {
    this.bounds.expandByPoint(this.point.set(x - width / 2, y - height / 2, z - depth / 2));
    this.bounds.expandByPoint(this.point.set(x + width / 2, y + height / 2, z + depth / 2));
  }

  finishTree(): void {
    if (this.bounds.isEmpty()) return;
    const { x, y, z } = this.bounds.getCenter(this.point);
    const { x: width, z: depth } = this.bounds.getSize(this.point);
    this.bounds.makeEmpty();
    const start = this.vertices.length / 3;
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      this.vertices.push(x + Math.cos(a) * width / 2, y, z + Math.sin(a) * depth / 2);
      if (i >= 2) this.indices.push(start, start + i - 1, start + i);
    }
  }

  attach(group: THREE.Group): void {
    if (!this.vertices.length) return;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.vertices, 3));
    geometry.setIndex(this.indices);
    const mesh = new THREE.Mesh(geometry, canopyShadowMaterial);
    mesh.castShadow = true;
    group.add(mesh);
  }
}
