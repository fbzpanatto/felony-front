import * as THREE from 'three';
import { markStaticShadowDirty } from '../../graphics/shadow-cache';

/** crease: the body drags along. dent: a hit. tear: the beam snaps but still holds. open: the car goes through. */
export type RailBlow = 'crease' | 'dent' | 'tear' | 'open';

const REACH: Record<RailBlow, number> = { crease: 3, dent: 6, tear: 6, open: 6 };
const HOLE = 2.3;
const TEAR = 2.6;
const TEAR_GAP = 4;
const LEVEL = 2;

/** A point on the rail and the horizontal direction out of the road. */
export interface RailSite { x: number; y: number; z: number; outX: number; outZ: number }

/** Bends and opens the W-beam where the car hit it. Tiles are cached between runs, so every change is undone by `restore`. */
export class RailDamage {
  private readonly saved = new Map<THREE.BufferAttribute, ArrayLike<number>>();
  private readonly at = new THREE.Vector3();
  private readonly axis = new THREE.Vector3();
  private readonly matrix = new THREE.Matrix4();
  private readonly lean = new THREE.Matrix4();
  private readonly tears: RailSite[] = [];
  private pieces: THREE.Mesh[] = [];

  /** Returns the loose piece of beam when the blow is `open`. */
  hit(root: THREE.Object3D, site: RailSite, depth: number, blow: RailBlow = 'dent'): THREE.Mesh | undefined {
    const tear = blow === 'tear' && !this.tears.some(({ x, z }) => Math.hypot(x - site.x, z - site.z) < TEAR_GAP);
    if (tear) this.tears.push(site);
    let piece: THREE.Mesh | undefined;
    root.traverse(part => {
      if (!(part instanceof THREE.Mesh) || (part.name !== 'W-beam' && part.name !== 'guard-post')) return;
      part.updateWorldMatrix(true, false);
      part.worldToLocal(root.localToWorld(this.at.set(site.x, site.y, site.z)));
      const bounds = part instanceof THREE.InstancedMesh ? part : part.geometry;
      if (!bounds.boundingSphere) bounds.computeBoundingSphere();
      if (bounds.boundingSphere!.distanceToPoint(this.at) > REACH[blow]) return;
      if (part instanceof THREE.InstancedMesh) this.leanPosts(part, site, depth, REACH[blow]);
      else {
        const position = part.geometry.getAttribute('position') as THREE.BufferAttribute;
        if (blow === 'open') piece = this.cut(part, position) ?? piece;
        this.bend(part, position, site, depth, REACH[blow]);
        if (tear) this.snap(part, position, site);
      }
    });
    // A crease is too shallow to redraw the cached shadow several times a second.
    if (blow !== 'crease') markStaticShadowDirty();
    if (!piece) return undefined;
    piece.position.set(site.x, site.y, site.z);
    root.parent?.add(piece);
    this.pieces.push(piece);
    return piece;
  }

  restore(): void {
    for (const [attribute, values] of this.saved) {
      attribute.array.set(values);
      attribute.needsUpdate = true;
    }
    this.saved.clear();
    this.tears.length = 0;
    for (const piece of this.pieces) {
      piece.removeFromParent();
      piece.geometry.dispose();
    }
    this.pieces = [];
    markStaticShadowDirty();
  }

  /** Marks the buffer for upload and returns its values from before any damage. */
  private write(attribute: THREE.BufferAttribute): ArrayLike<number> {
    attribute.needsUpdate = true;
    let values = this.saved.get(attribute);
    if (!values) this.saved.set(attribute, values = attribute.array.slice());
    return values;
  }

  private reach(x: number, y: number, z: number): number {
    return Math.abs(y - this.at.y) > LEVEL ? Infinity : Math.hypot(x - this.at.x, z - this.at.z);
  }

  /** Presses the beam out to `depth`, never back: dragging along one spot twice does not dig further. */
  private bend(beam: THREE.Mesh, position: THREE.BufferAttribute, { outX, outZ }: RailSite, depth: number, reach: number): void {
    const uv = beam.geometry.getAttribute('uv');
    let rest = this.saved.get(position) ?? position.array;
    for (let i = 0; i < position.count; i++) {
      const away = 1 - this.reach(rest[3 * i], rest[3 * i + 1], rest[3 * i + 2]) / reach;
      if (away <= 0) continue;
      rest = this.write(position);
      const metres = uv.getX(i) * 4;
      const buckle = 1 + .4 * Math.sin(metres * 2.3) * Math.sin(metres * .9);
      const x = position.getX(i), z = position.getZ(i);
      const push = depth * away * away * buckle * (.75 + .5 * uv.getY(i)) - (x - rest[3 * i]) * outX - (z - rest[3 * i + 2]) * outZ;
      if (push > 0) position.setXYZ(i, x + outX * push, position.getY(i) - .4 * push, z + outZ * push);
    }
  }

  /** Parts the beam at the joint nearest the hit: one end drops outward, the other curls up. */
  private snap(beam: THREE.Mesh, position: THREE.BufferAttribute, { outX, outZ }: RailSite): void {
    const { at } = this;
    const index = beam.geometry.getIndex()!;
    const rest = this.write(position);
    const reach = (i: number) => this.reach(rest[3 * i], rest[3 * i + 1], rest[3 * i + 2]);
    const along = (i: number) => (rest[3 * i] - at.x) * outZ - (rest[3 * i + 2] - at.z) * outX;
    let joint = 0, nearest = TEAR;
    for (let i = 0; i < position.count; i++) if (reach(i) < nearest) [joint, nearest] = [along(i), reach(i)];
    const ends = new Map<number, number>();
    for (let i = 0; i < index.count; i += 3) {
      const corners = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      if (corners.every(k => reach(k) >= TEAR)) continue;
      const side = Math.sign(along(corners[0]) + along(corners[1]) + along(corners[2]) - 3 * joint);
      for (const k of corners) ends.set(k, side);
    }
    for (const [i, side] of ends) {
      const curl = Math.max(0, 1 - reach(i) / TEAR) ** 2;
      const slide = side * .45 * curl, out = (side > 0 ? .75 : .1) * curl;
      position.setXYZ(i, position.getX(i) + outZ * slide + outX * out,
        position.getY(i) + (side > 0 ? -.45 : .3) * curl, position.getZ(i) - outX * slide + outZ * out);
    }
  }

  private cut(beam: THREE.Mesh, position: THREE.BufferAttribute): THREE.Mesh | undefined {
    const index = beam.geometry.getIndex()!, uv = beam.geometry.getAttribute('uv');
    const loose: number[] = [], coords: number[] = [];
    for (let i = 0; i < index.count; i += 3) {
      const corners = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      if (corners.some(k => this.reach(position.getX(k), position.getY(k), position.getZ(k)) > HOLE)) continue;
      for (const k of corners) {
        loose.push(position.getX(k) - this.at.x, position.getY(k) - this.at.y, position.getZ(k) - this.at.z);
        coords.push(uv.getX(k), uv.getY(k));
      }
      this.write(index);
      index.setX(i + 1, corners[0]);
      index.setX(i + 2, corners[0]);
    }
    if (!loose.length) return undefined;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(loose, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(coords, 2));
    geometry.computeVertexNormals();
    const piece = new THREE.Mesh(geometry, beam.material);
    piece.castShadow = piece.receiveShadow = true;
    return piece;
  }

  private leanPosts(posts: THREE.InstancedMesh, { outX, outZ }: RailSite, depth: number, reach: number): void {
    const { matrix, lean, axis } = this;
    for (let i = 0; i < posts.count; i++) {
      posts.getMatrixAt(i, matrix);
      const [x, y, z] = matrix.elements.slice(12);
      const near = this.reach(x, y, z);
      if (near > reach) continue;
      const rest = this.write(posts.instanceMatrix);
      const now = Math.acos(Math.min(1, matrix.elements[5] / rest[16 * i + 5]));
      const more = Math.min(1.35, depth * (1 - near / reach)) - now;
      if (more <= 0) continue;
      lean.makeRotationAxis(axis.set(outZ, 0, -outX), more);
      posts.setMatrixAt(i, matrix.setPosition(0, 0, 0).premultiply(lean).setPosition(x, y, z));
    }
  }
}
