import * as THREE from 'three';
import type { RoadSection } from './real-road';

const plate = new THREE.PlaneGeometry(1.05, 1.34);
const pole = new THREE.BoxGeometry(0.1, 3.65, 0.1);
const metal = new THREE.MeshStandardMaterial({ color: 0x93989a, roughness: 0.75 });
const faces = new Map<string, THREE.MeshBasicMaterial>();

function kilometerBoard(ctx: CanvasRenderingContext2D, km: number, label: string) {
  ctx.fillStyle = '#184561';
  ctx.fillRect(0, 0, 128, 160);
  ctx.strokeStyle = ctx.fillStyle = '#f2f2e6';
  ctx.lineWidth = 4;
  ctx.strokeRect(5, 5, 118, 150);
  ctx.font = 'bold 25px sans-serif';
  ctx.fillText(label, 64, 40);
  ctx.fillRect(12, 51, 104, 2);
  ctx.font = '26px sans-serif';
  ctx.fillText('km', 64, 85);
  ctx.font = 'bold 56px sans-serif';
  ctx.fillText(String(km), 64, 139);
}

/** Gunma prefectural route: a blue hexagon, as on the real road. */
function prefecturalHexagon(ctx: CanvasRenderingContext2D) {
  const hexagon = (r: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) ctx.lineTo(64 + r * Math.cos(i * Math.PI / 3), 80 + r * 1.12 * Math.sin(i * Math.PI / 3));
    ctx.fill();
  };
  hexagon(64, '#f4f4ee');
  hexagon(58, '#14499c');
  ctx.fillStyle = '#f4f4ee';
  ctx.font = 'bold 21px sans-serif';
  ctx.fillText('県道', 64, 52);
  ctx.fillText('群馬', 64, 125);
  ctx.font = 'bold 50px sans-serif';
  ctx.fillText('33', 64, 100);
}

export function roadSign(section: RoadSection, km: number, label: string) {
  const japan = label === 'Rota 33', id = japan ? label : label + '|' + km;
  let face = faces.get(id);
  if (!face) {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 160;
    const ctx = canvas.getContext('2d')!;
    ctx.textAlign = 'center';
    if (japan) prefecturalHexagon(ctx);
    else kilometerBoard(ctx, km, label);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    face = new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide, alphaTest: japan ? .5 : 0 });
    faces.set(id, face);
  }
  const group = new THREE.Group(), board = new THREE.Mesh(plate, face), post = new THREE.Mesh(pole, metal);
  board.position.set(0, 1.75, 0.07);
  post.position.y = 0.32;
  group.add(post, board);
  const side = section.radius + 2;
  group.position.set(section.p.x - section.tz * side, section.p.y, section.p.z + section.tx * side);
  group.rotation.y = Math.atan2(section.tx, section.tz) + Math.PI;
  return group;
}
