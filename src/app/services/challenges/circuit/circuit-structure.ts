import * as T from 'three';
import { bindSceneInk } from '../../graphics/anime-light';
import { circuitOrigin } from './circuit-track';

export type XYZ = [x: number, y: number, z: number];

export function enamel(map?: T.Texture) {
  const material = new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: .78, map: map ?? null });
  material.onBeforeCompile = shader => bindSceneInk(shader);
  return material;
}

export class Structure {
  private readonly vertices: number[] = [];
  private readonly colors: number[] = [];
  private readonly uv: number[] = [];
  private readonly indices: number[] = [];
  private readonly tint = new T.Color();

  get vertexCount() { return this.vertices.length / 3; }

  face(a: XYZ, b: XYZ, c: XYZ, d: XYZ, color: number, u = 0, v = 0, u1 = 0, v1 = 0) {
    const first = this.vertices.length / 3;
    this.vertices.push(...a, ...b, ...c, ...d);
    this.tint.setHex(color);
    for (let i = 0; i < 4; i++) this.tint.toArray(this.colors, this.colors.length);
    this.uv.push(u, v, u1, v, u1, v1, u, v1);
    this.indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }

  box(x: number, y: number, z: number, w: number, h: number, depth: number, color: number, rise = 0) {
    const l = x - w / 2, r = x + w / 2, back = z - depth / 2, front = z + depth / 2;
    const low = y - (h + rise) / 2, high = low + h;
    const a: XYZ = [l, low, back], b: XYZ = [r, low, back], c: XYZ = [r, low + rise, front], d: XYZ = [l, low + rise, front];
    const e: XYZ = [l, high, back], f: XYZ = [r, high, back], g: XYZ = [r, high + rise, front], i: XYZ = [l, high + rise, front];
    this.face(d, c, g, i, color);
    this.face(b, a, e, f, color);
    this.face(a, d, i, e, color);
    this.face(c, b, f, g, color);
    this.face(i, g, f, e, color);
    this.face(a, b, c, d, color);
  }

  band(x: number, y: number, z: number, w: number, h: number, color: number, u = 0, v = 0, u1 = 1, v1 = 1) {
    const l = x - w / 2, r = x + w / 2, b = y - h / 2, t = y + h / 2;
    this.face([l,b,z], [r,b,z], [r,t,z], [l,t,z], color, u, v, u1, v1);
  }

  mesh(material: T.Material, name: string) {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.vertices, 3));
    geometry.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3));
    geometry.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2));
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    const mesh = new T.Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.name = name;
    return mesh;
  }
}

// Local +Z faces the track. The endpoints run along the front edge.
export function frontage(a: number[], b: number[], y: number, name: string) {
  const group = new T.Group();
  group.name = name;
  group.position.set(circuitOrigin.x + (a[0] + b[0]) / 2, circuitOrigin.y + y, circuitOrigin.z + (a[1] + b[1]) / 2);
  group.rotation.y = -Math.atan2(b[1] - a[1], b[0] - a[0]);
  return { group, width: Math.hypot(b[0] - a[0], b[1] - a[1]) };
}
