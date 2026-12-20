import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TILE_DEPTH_M as D, TILE_WIDTH_M as W } from '../../../src/app/models/world-descriptor';
import { TownPack, type TownManifest, type TownTile } from '../../../src/app/services/places/campos-town/town-pack';
import { townSurface } from '../../../src/app/services/places/campos-town/town-surface';

type Poi = { name: string; x: number; z: number };
declare const survey: { manifest: TownManifest & { pois: Poi[] }; tiles: TownTile[] };
const pack = new TownPack(survey.manifest, survey.tiles);

const renderer = new THREE.WebGLRenderer({ antialias: true });
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xd9e2e6);
const sun = new THREE.DirectionalLight(0xffecd0, 3.2);
sun.position.set(-.85, .5, .24);
scene.add(sun, new THREE.HemisphereLight(0xe4f2ff, 0x8a7a62, 1.5));
const camera = new THREE.PerspectiveCamera(47, 1, 1, 9000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.maxPolarAngle = Math.PI * .47;
controls.minDistance = 20;
controls.maxDistance = 4000;
controls.screenSpacePanning = false;
const render = () => renderer.render(scene, camera);
controls.addEventListener('change', render);
function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  render();
}
addEventListener('resize', resize);

const city = new THREE.Group();
scene.add(city);
scene.add(decks());

function decks() {
  const spans = new Set(survey.tiles.flatMap(tile => [...pack.spans(tile)]).filter(s => (s.road.level ?? 0) > 0));
  const position: number[] = [];
  for (const s of spans) {
    const length = Math.hypot(s.dx, s.dz), nx = -s.dz / length, nz = s.dx / length;
    const corners = [[0, s.radius], [1, s.endRadius]].flatMap(([t, r]) => [-1, 1].map(side =>
      [s.x + t * s.dx + side * nx * r, s.y + t * s.dy, s.z + t * s.dz + side * nz * r]));
    const [a, b, c, d] = corners;
    for (const drop of [0, 1.4]) {
      const [p, q, u, v] = [a, b, c, d].map(([x, y, z]) => [x, y - drop, z]);
      position.push(...p, ...u, ...q, ...q, ...u, ...v);
    }
    for (const [p, q] of [[a, c], [d, b]]) {
      position.push(...p, ...q, p[0], p[1] - 1.4, p[2], p[0], p[1] - 1.4, p[2], ...q, q[0], q[1] - 1.4, q[2]);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0x55585a, side: THREE.DoubleSide, roughness: .9 }));
}
const active = new Map<TownTile, ReturnType<typeof townSurface>>();
function refresh() {
  const { x, z } = controls.target;
  const focus = pack.tile(Math.round(x / W), Math.round(z / D));
  const ground = focus ? pack.height(focus, x, z) : 0;
  camera.position.y += ground - controls.target.y;
  controls.target.y = ground;
  document.querySelector('output')!.textContent = focus
    ? 'Altitude no centro · ' + Math.round(ground + pack.manifest.transform.altitudeOffsetM) + ' m' : 'Fora do recorte';
  const range = Math.max(1300, camera.position.distanceTo(controls.target) * 1.6);
  for (const tile of survey.tiles) {
    const dist = Math.hypot(tile.minX + W / 2 - x, tile.minZ + D / 2 - z);
    const scale = dist < 400 ? 4 : dist < 900 ? 2 : 1;
    const mesh = active.get(tile);
    if (mesh && dist < range && mesh.userData['scale'] === scale) continue;
    if (mesh) {
      city.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.map?.dispose();
      mesh.material.dispose();
      active.delete(tile);
    }
    if (dist >= range) continue;
    const next = townSurface(pack, tile, scale);
    next.userData['scale'] = scale;
    active.set(tile, next);
    city.add(next);
  }
  render();
}
controls.addEventListener('end', refresh);

const nav = document.querySelector('nav')!;
function focus(poi: Poi) {
  const tile = pack.tile(Math.round(poi.x / W), Math.round(poi.z / D));
  const ground = tile ? pack.height(tile, poi.x, poi.z) : 0;
  controls.target.set(poi.x, ground, poi.z);
  const far = poi.name ? 1 : .35;
  camera.position.set(poi.x - 260 * far, ground + 380 * far, poi.z + 420 * far);
  controls.update();
  refresh();
  for (const b of Array.from(nav.children)) b.classList.toggle('active', b.textContent === poi.name);
}
for (const poi of survey.manifest.pois) {
  const button = document.createElement('button');
  button.textContent = poi.name;
  button.onclick = () => focus(poi);
  nav.append(button);
}
resize();
const [hx, hz] = location.hash.slice(1).split(',').map(Number);
focus(Number.isFinite(hz) ? { name: '', x: hx, z: hz } : survey.manifest.pois.find(p => p.name === 'MASP')!);
