import { BoxGeometry, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial } from 'three';

const box = new BoxGeometry(1, 1, 1);
const graphite = new MeshLambertMaterial({ color: 0x212633 });
const stripe = new MeshBasicMaterial({ color: 0xf4f4de });
const orange = new MeshBasicMaterial({ color: 0xff6724 });
const blue = new MeshBasicMaterial({ color: 0x398dff });
const red = new MeshBasicMaterial({ color: 0xff233e });

function part(parent: Group, mat: MeshLambertMaterial | MeshBasicMaterial, x: number, y: number, z: number,
  width: number, height: number, depth: number): Mesh {
  const mesh = new Mesh(box, mat);
  mesh.position.set(x, y, z);
  mesh.scale.set(width, height, depth);
  parent.add(mesh);
  return mesh;
}

export const PANEL = 1.75;

export class RoadblockView {
  readonly root = new Group();
  readonly panels: Group[] = [];
  readonly strip = new Group();
  private readonly lights: Mesh[] = [];

  constructor() {
    this.root.name = 'police-roadblock';
    for (const side of [-1, 1]) {
      const panel = new Group();
      panel.position.x = side * PANEL / 2;
      this.root.add(panel);
      this.panels.push(panel);
      for (const x of [-0.6, 0.6]) {
        part(panel, graphite, x, 0.09, 0, 0.24, 0.18, 0.77);
        part(panel, graphite, x, 0.55, 0, 0.1, 1, 0.1);
      }
      part(panel, orange, 0, 0.72, 0, PANEL - 0.04, 0.46, 0.18);
      for (let i = -1; i <= 1; i++) part(panel, stripe, i * 0.51, 0.72, 0, 0.22, 0.43, 0.2).rotation.z = side * 0.48;
      this.lights.push(part(panel, red, side * 0.6, 1.12, 0, 0.24, 0.18, 0.18));
    }
    this.root.add(this.strip);
    for (const side of [-1, 1]) {
      this.lights.push(part(this.strip, red, side * (PANEL - 0.16), 0.23, 0, 0.32, 0.18, 0.6));
    }
    part(this.strip, graphite, 0, 0.045, 0, PANEL * 2, 0.09, 0.65);
    for (let i = -6; i <= 6; i++) part(this.strip, i % 2 ? orange : stripe, i * 0.26, 0.14, 0, 0.12, 0.16, 0.48);
  }

  flash(time: number): void {
    const phase = Math.floor(time * 6) % 2;
    for (let i = 0; i < this.lights.length; i++) this.lights[i]!.material = i % 2 === phase ? blue : red;
  }
}
