import * as T from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { canopyShadowMaterial } from '../../graphics/canopy-shadow';

const silhouettes = new WeakMap<T.BufferGeometry, T.BufferAttribute>();

function silhouette(model: T.BufferGeometry): T.BufferAttribute {
  const cached = silhouettes.get(model);
  if (cached) return cached;
  const positions = model.getAttribute('position');
  const points = new Map<number, T.Vector3>();
  // Sample the corners, eaves and ridge once, independently of the camera's LOD.
  for (const x of [-1, 0, 1]) for (const z of [-1, 0, 1]) {
    for (const y of [-1, .25, 1, 4]) {
      let best = -Infinity, index = 0;
      for (let i = 0; i < positions.count; i++) {
        const score = x*positions.getX(i) + y*positions.getY(i) + z*positions.getZ(i);
        if (score > best) {
          best = score;
          index = i;
        }
      }
      if (!points.has(index)) points.set(index, new T.Vector3().fromBufferAttribute(positions, index));
    }
  }
  const hull = new ConvexGeometry([...points.values()]);
  const vertices = hull.getAttribute('position') as T.BufferAttribute;
  silhouettes.set(model, vertices);
  return vertices;
}

export class BuildingShadows {
  private readonly vertices: number[] = [];
  private readonly point = new T.Vector3();

  add(model: T.BufferGeometry, matrix: T.Matrix4): void {
    const shape = silhouette(model);
    for (let i = 0; i < shape.count; i++) {
      const p = this.point.fromBufferAttribute(shape, i);
      // Keep the caster inside the facade to avoid darkening the sunlit wall.
      p.multiplyScalar(.96).applyMatrix4(matrix);
      this.vertices.push(p.x, p.y, p.z);
    }
  }

  attach(root: T.Group): void {
    if (!this.vertices.length) return;
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.vertices, 3));
    geometry.computeBoundingSphere();
    const mesh = new T.Mesh(geometry, canopyShadowMaterial);
    mesh.name = 'Campos · Building shadows';
    mesh.castShadow = true;
    root.add(mesh);
  }
}
