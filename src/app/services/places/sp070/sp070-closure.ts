import * as THREE from 'three';
import type { Chain, Line } from './sp070-lanes';

export const WORKS_Z = -1640;
export const WORKS_HALF_WIDTH = 19;
export const RETURN_Z = WORKS_Z - 40;

export function worksApproach(exitX: number) {
  return { x: exitX - 10, z: RETURN_Z - 12 };
}

export function roadworks(x: number): THREE.Group {
  const group = new THREE.Group();
  group.position.set(x, 0, WORKS_Z);
  const box = new THREE.BoxGeometry();
  const blocks = new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial(), 40);
  const transform = new THREE.Matrix4();
  const orange = new THREE.Color(0xff6416), white = new THREE.Color(0xfff5df), steel = new THREE.Color(0x434c58);
  for (let i = 0; i < 38; i++) {
    blocks.setMatrixAt(i, transform.makeScale(.99, 1.12, .8).setPosition(i - 18.5, .54, 0));
    blocks.setColorAt(i, i % 2 ? orange : white);
  }
  for (let i = 0; i < 2; i++) {
    blocks.setMatrixAt(38 + i, transform.makeScale(.14, 4, .14).setPosition(-10 + i * 5, 2, 0));
    blocks.setColorAt(38 + i, steel);
  }
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 256;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#ff861d';
  g.fillRect(0, 0, 768, 256);
  g.strokeStyle = g.fillStyle = '#1c2229';
  g.lineWidth = 10;
  g.strokeRect(10, 10, 748, 236);
  g.textAlign = 'center';
  g.font = '900 84px sans-serif';
  g.fillText('EM OBRAS', 384, 111);
  g.font = 'bold 58px sans-serif';
  g.fillText('ACESSO FECHADO', 384, 198);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(new THREE.BoxGeometry(8, 3, .25).translate(-7.5, 3.2, 0),
    new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide }));
  const crossing = new THREE.Mesh(new THREE.BoxGeometry(12, .08, 31).translate(-3.5, -.02, RETURN_Z - WORKS_Z),
    new THREE.MeshStandardMaterial({ color: 0x45494a }));
  const site = new THREE.Mesh(new THREE.BoxGeometry(520, .5, 170).translate(0, -.55, 96),
    new THREE.MeshStandardMaterial({ color: 0x936c46 }));
  group.add(blocks, sign, crossing, site);
  return group;
}

export function returnBeforeWorks(chains: Chain[], orient: (line: Line) => void): void {
  for (const from of chains.filter(c => c.c === 'w' && c.line.zs.at(-1)! > RETURN_Z && c.slot)) {
    const to = chains.find(c => c.c === 'e' && c.line.zs[0]! > RETURN_Z && c.slot?.fromLeft === from.slot!.fromLeft)!;
    const target = chains.indexOf(to);
    const cut = (row: Chain, incoming: boolean) => {
      const i = row.line.zs.findIndex(z => incoming ? z >= RETURN_Z : z <= RETURN_Z);
      const start = incoming ? i : 0, count = incoming ? row.line.xs.length - i : i;
      for (const a of [row.line.xs, row.line.ys, row.line.zs]) a.splice(start, count);
      orient(row.line);
      chains[chains.indexOf(row)] = { ...row, caps: incoming ? row.caps.slice(0, i) : row.caps.slice(i) };
    };
    cut(from, true);
    cut(to, false);
    const a = from.line.xs.at(-1)!, b = to.line.xs[0]!;
    const line: Line = { xs: [], ys: [], zs: [], tx: [], tz: [] };
    for (let k = 0; k <= 16; k++) {
      const t = k / 16;
      line.xs.push((a+b)/2 + (a-b)/2 * Math.cos(t*Math.PI));
      line.zs.push(THREE.MathUtils.lerp(from.line.zs.at(-1)!, to.line.zs[0]!, t) + (b-a)/2 * Math.sin(t*Math.PI));
      line.ys.push(0);
    }
    orient(line);
    from.next.push(chains.length);
    chains.push({ id: 'works.' + from.slot!.fromLeft, c: 'w', kind: 'connector', band: 1001, line,
      caps: line.xs.map(() => 5), next: [target], startKey: null, endKey: null, dead: false });
  }
}
