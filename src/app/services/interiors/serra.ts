import { CAMPOS_TOP } from '../../models/world-descriptor';
import type { FloorPlan } from './floor-plan';

const front = { x: -.850627, z: -.52577 };
export const doorX = CAMPOS_TOP.x + 2234.30 + front.x*3.77;
export const doorZ = CAMPOS_TOP.z - 2349.78 + front.z*3.77;

export function nearSerraDoor(x: number, y: number, z: number): boolean {
  const dx = x-doorX, dz = z-doorZ;
  const distance = dx*front.x + dz*front.z;
  return Math.abs(y-979.5) < 1.6 && distance >= -.5 && distance <= 2.2 && Math.abs(dx*front.z-dz*front.x) <= 1.25;
}

export const serra: FloorPlan = {
  kit: 'assets/interiors/serra.glb', width: 12, depth: 8, entryX: .86,
  walls: [
    { x:-3, z:-1.4, w:.15, d:5.2 }, { x:-3, z:3.3, w:.15, d:1.4 },
    { x:-2, z:-.55, w:2, d:.15 }, { x:.45, z:-.55, w:.5, d:.15 },
    { x:.55, z:-2.3, w:.15, d:3.4 }, { x:2.6, z:-2.3, w:.15, d:3.4 },
    { x:2.32, z:-.55, w:.7, d:.15 },
  ],
  floors: [
    { x:-4.5,z:0,w:3,d:8,finish:'stone',color:0x686773 },
    { x:1.57,z:-2.27,w:2.04,d:3.46,finish:'tile',color:0x82a4a0 },
    { x:4.3,z:-2.27,w:3.4,d:3.46,finish:'tile',color:0xd7c4a6 },
    { x:-1.53,z:1.9,w:2.64,d:2.8,finish:'rug',color:0xac4330 },
    { x:.86,z:3.64,w:1.45,d:.7,finish:'mat',color:0xcb9053 },
  ],
  furniture: [
    { model:'bench', x:-4.5,z:-3.55,w:2.25,d:.8 },
    { model:'tires', x:-5.43,z:-2.48,w:.85,d:.85 },
    { model:'tires', x:-3.64,z:-2.55,w:.85,d:.85 },
    { model:'bed', x:-1.91,z:-2.8,w:1.95,d:2.15 },
    { model:'nightstand', x:-.53,z:-3.58,w:.66,d:.55 },
    { model:'wardrobe', x:.15,z:-2.96,w:.65,d:1.58,turn:-1 },
    { model:'bath', x:1.12,z:-3.6,w:.92,d:.66 },
    { model:'wc', x:2.12,z:-3.52,w:.6,d:.76 },
    { model:'shower', x:1.94,z:-1.94,w:1.15,d:1.16 },
    { model:'kitchen', x:4.32,z:-3.54,w:3.33,d:.8 },
    { model:'fridge', x:5.53,z:-2.57,w:.9,d:.89,turn:-1 },
    { model:'table', x:4.16,z:-.91,w:1.55,d:.91 },
    { model:'chair', x:4.16,z:-1.68,w:.53,d:.54 },
    { model:'chair', x:4.16,z:-.14,w:.53,d:.54,turn:2 },
    { model:'desk', x:5.49,z:1.88,w:.88,d:2.16,turn:-1 },
    { model:'chair', x:4.59,z:1.9,w:.54,d:.53,turn:1 },
    { model:'fern', x:5.61,z:3.53,w:.52,d:.52 },
    { model:'couch', x:-1.46,z:3.29,w:2.46,d:.95,turn:2 },
    { model:'coffee', x:-1.36,z:1.65,w:1.41,d:.69 },
    { model:'tv', x:-1.92,z:-.16,w:2.06,d:.56 },
    { model:'fern', x:-2.6,z:.62,w:.5,d:.5 },
    { model:'window', x:-1.82,z:-3.98,w:0,d:0,lightBounds:[-3,-4,.55,-.55] },
    { model:'window', x:5.97,z:1.62,w:0,d:0,turn:-1,lightBounds:[0,-.55,6,4] },
  ],
};
