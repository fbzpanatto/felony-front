import * as THREE from 'three';

export class CircuitStrip {
  private readonly vertices: number[] = [];
  private readonly colors: number[] = [];
  private readonly uv: number[] = [];
  private readonly indices: number[] = [];
  private readonly tint = new THREE.Color();
  private start = 0;

  begin(): void {
    this.start = this.vertices.length / 3;
  }

  point(x: number, y: number, z: number, color: number, u = 0, v = 0): void {
    this.vertices.push(x, y, z);
    this.tint.setHex(color).toArray(this.colors, this.colors.length);
    this.uv.push(u, v);
  }

  end(stride: number, reverse = false): void {
    const end = this.vertices.length / 3;
    for (let i = this.start; i < end - stride; i += stride) {
      for (let p = i; p < i + stride - 1; p++) {
        const q = p + stride;
        if (reverse) this.indices.push(p, q, p + 1, p + 1, q, q + 1);
        else this.indices.push(p, p + 1, q, p + 1, q + 1, q);
      }
    }
  }

  mesh(material: THREE.Material, name: string): THREE.Mesh {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.vertices, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.receiveShadow = true;
    return mesh;
  }
}
