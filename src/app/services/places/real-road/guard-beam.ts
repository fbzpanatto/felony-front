import * as T from 'three';
import { guardPatina } from './guard-patina';
import { RAIL_OFFSET, type RoadSection } from './real-road';

function galvanizedSteel() {
  const w = 256, h = 64;
  const height = new Float32Array(w*h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let relief = x < 4 ? .28 : 0;
    for (const row of [12, 30, 48]) {
      const r = Math.hypot(Math.min(Math.abs(x-5), Math.abs(x-251)), (y-row)*.52);
      relief += Math.max(0, 1 - r/1.65);
    }
    height[y*w+x] = relief;
  }
  const pixels = new Uint8Array(w*h*4);
  const normal = new T.Vector3();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = y*w+x;
    const dx = height[y*w+(x+w-1)%w] - height[y*w+(x+1)%w];
    const dy = height[Math.max(0,k-w)] - height[Math.min(w*h-1,k+w)];
    normal.set(dx,dy*2,1).normalize();
    pixels.set([128+127*normal.x,128+127*normal.y,128+127*normal.z,255],k*4);
  }
  const normalMap = new T.DataTexture(pixels,w,h);
  normalMap.wrapS = T.RepeatWrapping;
  normalMap.generateMipmaps = true;
  normalMap.minFilter = T.LinearMipmapLinearFilter;
  normalMap.magFilter = T.LinearFilter;
  normalMap.needsUpdate = true;
  return new T.MeshStandardMaterial({ color: 0xbac1c2, roughness: .61, metalness: .32, map: guardPatina(), normalMap, flatShading: true, side: T.DoubleSide });
}

let steel: T.MeshStandardMaterial | undefined;
const folds = [[.104,.533],[.078,.575],[0,.647],[.082,.748],[0,.849],[.078,.927],[.104,.954]] as const;

export class GuardBeam {
  private readonly positions: number[] = [];
  private readonly uv: number[] = [];
  private readonly indices: number[] = [];

  add(a: RoadSection, b: RoadSection, side: number) {
    const base = this.positions.length / 3;
    for (const section of [a,b]) {
      for (const [depth, height] of folds) {
        const offset = side * (section.radius + RAIL_OFFSET + depth);
        this.positions.push(section.p.x + section.tz*offset, section.p.y + height, section.p.z - section.tx*offset);
        this.uv.push(section.meters/4, (height-.533)/.421);
      }
    }
    for (let i = 0; i < folds.length-1; i++) {
      const k = base+i, j = k+folds.length;
      if (side > 0) this.indices.push(k,j,k+1,k+1,j,j+1);
      else this.indices.push(k,k+1,j,k+1,j+1,j);
    }
  }

  attach(deck: T.Mesh) {
    if (!this.indices.length) return;
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.positions,3));
    geometry.setAttribute('uv', new T.Float32BufferAttribute(this.uv,2));
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    const mesh = new T.Mesh(geometry, steel ??= galvanizedSteel());
    mesh.name = 'W-beam';
    mesh.castShadow = mesh.receiveShadow = true;
    deck.add(mesh);
  }
}
