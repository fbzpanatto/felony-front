import * as THREE from 'three';
import { seaWater } from '../graphics/land-cover';
import { TILE_DEPTH_M, TILE_WIDTH_M, tileKind } from '../../models/world-descriptor';

const REACH = 2;
const GROUND_Y = -0.02;

let quad: THREE.PlaneGeometry | null = null;
let grass: THREE.MeshStandardMaterial | null = null;
let water: THREE.MeshStandardMaterial | null = null;

const materials = (): { grass: THREE.MeshStandardMaterial; water: THREE.MeshStandardMaterial } => {
  grass ??= new THREE.MeshStandardMaterial({ color: 0x6f9a52, roughness: 1, metalness: 0 });
  water ??= seaWater();
  return { grass, water };
};

const geometry = (): THREE.PlaneGeometry => {
  if (!quad) {
    quad = new THREE.PlaneGeometry(TILE_WIDTH_M, TILE_DEPTH_M);
    quad.rotateX(-Math.PI / 2);
  }
  return quad;
};

/** A pool of tile quads around the player: grass on land, water on sea tiles, nothing over a mapped place. */
export class OpenGround {
  private readonly quads: THREE.Mesh[] = [];
  private tile = { i: NaN, j: NaN };

  constructor(scene: THREE.Scene, private readonly covered: (i: number, j: number) => boolean = () => false) {
    const side = REACH * 2 + 1;
    for (let k = 0; k < side * side; k++) {
      const mesh = new THREE.Mesh(geometry(), materials().grass);
      mesh.receiveShadow = true;
      mesh.visible = false;
      // Drawn before the towns that cover it, it would shade the whole screen for nothing.
      mesh.renderOrder = 9000;
      scene.add(mesh);
      this.quads.push(mesh);
    }
  }

  refresh(): void {
    this.tile = { i: NaN, j: NaN };
  }

  update(x: number, z: number): void {
    const i = Math.round(x / TILE_WIDTH_M), j = Math.round(z / TILE_DEPTH_M);
    if (i === this.tile.i && j === this.tile.j) return;
    this.tile = { i, j };
    const side = REACH * 2 + 1;
    this.quads.forEach((mesh, k) => {
      const ti = i + (k % side) - REACH, tj = j + Math.floor(k / side) - REACH;
      mesh.visible = !this.covered(ti, tj);
      if (!mesh.visible) return;
      mesh.material = tileKind(ti, tj) === 'sea' ? materials().water : materials().grass;
      mesh.position.set(ti * TILE_WIDTH_M, GROUND_Y, tj * TILE_DEPTH_M);
    });
  }
}
