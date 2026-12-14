import * as THREE from 'three';
import { CONFIG } from '../../src/app/models/constants';
import { wheelSlotsFor } from '../../src/app/services/vehicles/factory/wheels';
import { buildStylizedRoninRig } from '../../src/app/services/vehicles/stylized-ronin-mk4-car';
import { getStylizedRigModule } from '../../src/app/services/vehicles/stylized/registry';
import { VEHICLE_PAINTS } from '../../src/app/models/vehicle-paints';
import { buildStylizedVanRig } from '../../src/app/services/vehicles/stylized-van-car';
import { buildStylizedTruckRig } from '../../src/app/services/vehicles/stylized-truck-car';

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0c11);

const params = new URLSearchParams(location.search);
const ortho = params.has('ortho');
const ORTHO_HALF_W = 3.2;
const camera = ortho
  ? new THREE.OrthographicCamera(-ORTHO_HALF_W, ORTHO_HALF_W, (ORTHO_HALF_W * innerHeight) / innerWidth, (-ORTHO_HALF_W * innerHeight) / innerWidth, 0.1, 100)
  : new THREE.PerspectiveCamera(34, innerWidth / innerHeight, 0.1, 160);
const target = new THREE.Vector3(0, 0.8, 0);

const floor = new THREE.Mesh(
  new THREE.CircleGeometry(40, 64),
  new THREE.MeshStandardMaterial({ color: 0x0d0f14, roughness: 0.55, metalness: 0.1 })
);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

scene.add(new THREE.HemisphereLight(0x9fc4ff, 0x1a1410, 1.1));
const key = new THREE.DirectionalLight(0xfff0dd, 3.2);
key.position.set(5.5, 8.5, 6.5);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.camera.left = -9;
key.shadow.camera.right = 9;
key.shadow.camera.top = 9;
key.shadow.camera.bottom = -9;
scene.add(key);
const rim = new THREE.DirectionalLight(0x6f9dff, 2.4);
rim.position.set(-6, 4.5, -7);
scene.add(rim);

const lampMats = {
  head: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xdfeaff, emissiveIntensity: 1.2 }),
  tail: new THREE.MeshStandardMaterial({ color: 0x2a0503, emissive: 0xff2414, emissiveIntensity: 1.1 }),
  blinker: new THREE.MeshStandardMaterial({ color: 0x201000, emissive: 0xff9a18, emissiveIntensity: 1.2 }),
};

function addVehicle(type: 'ronin' | 'bus' | 'van' | 'truck', x: number, color: number): void {
  const spec = CONFIG.VEHICLES[type];
  const slots = wheelSlotsFor(type, spec);
  const rigSpec = { len: spec.len, wid: spec.wid, hgt: spec.hgt };
  let rig: { root: THREE.Group };
  if (type === 'ronin') rig = buildStylizedRoninRig(rigSpec, slots, lampMats, color);
  else if (type === 'bus') rig = getStylizedRigModule('bus')!.build({ spec: rigSpec, slots, lamps: lampMats, bodyColor: color });
  else if (type === 'van') rig = buildStylizedVanRig(rigSpec, slots, lampMats, 'van', 'van', color);
  else rig = buildStylizedTruckRig(rigSpec, slots, lampMats, color);
  rig.root.position.x = x;
  scene.add(rig.root);
}

const mode = new URLSearchParams(location.search).get('mode') || 'ronin';
if (mode === 'fleet') {
  addVehicle('ronin', -4.2, 0xf07a10);
  addVehicle('bus', 2.6, VEHICLE_PAINTS.bus[0]);
  addVehicle('van', 8.6, 0xe8e8ea);
  addVehicle('truck', 15.0, 0xc8302a);
} else {
  addVehicle('ronin', 0, 0xf07a10);
}

const VIEWS: Record<string, [number, number, number]> = {
  hero: [4.6, 1.75, 5.4],
  side: [7.6, 1.2, 0.1],
  front: [0.5, 1.35, 7.2],
  rear: [-3.6, 1.9, -5.6],
  top: [0.6, 8.2, 0.8],
  wheel: [2.6, 0.75, 2.4],
  fleet: [4.5, 4.2, 16.5],
};
let current = mode === 'fleet' ? 'fleet' : 'hero';

function apply(name: string): void {
  current = name;
  const [x, y, z] = VIEWS[name] ?? VIEWS.hero;
  camera.position.set(x, y, z);
  camera.lookAt(name === 'wheel' ? new THREE.Vector3(0.85, 0.38, 1.35) : target);
  camera.updateProjectionMatrix();
}

/** Vista ortográfica exata de lado (para sobrepor blueprint): z→x da tela, y→y. */
function orthoSide(): void {
  current = 'ortho';
  camera.position.set(12, 0.7, 0);
  camera.up.set(0, 1, 0);
  camera.lookAt(0, 0.7, 0);
  camera.updateProjectionMatrix();
}
apply(current);
if (ortho) orthoSide();

addEventListener('resize', () => {
  if (camera instanceof THREE.PerspectiveCamera) camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

function loop(): void {
  requestAnimationFrame(loop);
  renderer.render(scene, camera);
}
loop();

(window as unknown as { __preview: unknown }).__preview = { scene, camera, apply, VIEWS };
