import * as THREE from 'three';
import { CONFIG } from '../../src/app/models/constants';
import { PILOT_EXPOSURE, PILOT_SUN_DIR, makePilotDaylight, samplePilotDaylight } from '../../src/app/models/pilot-daylight';
import type { VehicleType } from '../../src/app/models/types';
import { SPECIAL_PAINTS } from '../../src/app/models/vehicle-paints';
import { animeCoat } from '../../src/app/services/graphics/anime-coat';
import { sceneInk } from '../../src/app/services/graphics/anime-light';
import { AnimeOutput } from '../../src/app/services/graphics/anime-output';
import { buildSky } from '../../src/app/services/graphics/base-resources';
import { DriveSky, rimLight } from '../../src/app/services/graphics/drive-sky';
import { sceneDepth } from '../../src/app/services/graphics/ground-light';
import { RearView } from '../../src/app/services/graphics/rear-view';
import { createSceneLights } from '../../src/app/services/graphics/scene-rig';
import { cabinLamps, cabinView, drawAroundCabin } from '../../src/app/services/vehicles/cockpit/cabin-kit';
import { cabinOf } from '../../src/app/services/vehicles/cockpit/cabins';
import { wheelSlotsFor } from '../../src/app/services/vehicles/factory/wheels';
import { getStylizedRigModule } from '../../src/app/services/vehicles/stylized/registry';

type Triple = [number, number, number];

interface Shot {
  yaw?: number; pitch?: number; fov?: number; eye?: Triple;
  time?: number; night?: number; low?: number; sun?: Triple; power?: number;
  color?: number | string; bare?: boolean; glass?: boolean;
  steer?: number; kmh?: number; rpm?: number; gear?: number; side?: number; push?: number;
  health?: number; nitro?: number; spent?: boolean; over?: boolean; mph?: boolean;
  /** Turns the whole street under the car, so the sun comes from another side (rad). */
  heading?: number;
  behind?: { at: Triple; paint?: string }[];
  lamps?: { at: Triple; reach: number; color: string; power?: number }[];
}

const W = 1280, H = 720;
const type = new URLSearchParams(location.search).get('type') as VehicleType;
const spec = CONFIG.VEHICLES[type], paint = (SPECIAL_PAINTS as Partial<Record<VehicleType, number>>)[type] ?? 0xb8bcc4;

const renderer = new THREE.WebGLRenderer({ preserveDrawingBuffer: true });
renderer.setSize(W, H);
renderer.shadowMap.enabled = true;
renderer.toneMappingExposure = PILOT_EXPOSURE;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const { hemi, sun } = createSceneLights(scene);
animeCoat.value = true;
Object.assign(sun.shadow.camera, { left: -8, bottom: -8, right: 8, top: 8, near: 1, far: 200 }).updateProjectionMatrix();
sun.shadow.mapSize.set(2048, 2048);

const sky = buildSky(), driveSky = new DriveSky(), rear = new RearView();
sky.skyDome.frustumCulled = false;
scene.add(sky.skyDome);

const block = (geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation, x: number, y: number, z: number): THREE.Mesh => {
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.95 }));
  mesh.position.set(x, y, z);
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
};
block(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), 0x4a5566, 0, 0, 0);
for (let i = -30; i < 40; i++) {
  block(new THREE.BoxGeometry(6, 8 + i % 5 * 2, 6), [0x4f8a4a, 0xc8b08a, 0x8a97ac][(i + 30) % 3], (i % 2 ? 1 : -1) * (14 + (i + 30) % 3 * 4), 4, i * 6 - 6);
  block(new THREE.PlaneGeometry(0.2, 3).rotateX(-Math.PI / 2), 0xffffff, 3, 0.02, i * 7 - 6);
}

const lamp = (color: number): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ color });
const rig = getStylizedRigModule(type)!.build({
  spec: { len: spec.len, wid: spec.wid, hgt: spec.hgt }, slots: wheelSlotsFor(type, spec),
  lamps: { head: lamp(0xffffff), tail: lamp(0xff0000), blinker: lamp(0xffa000) }, bodyColor: paint,
});
const car = new THREE.Group();
car.add(rig.root);
scene.add(car);
const cabin = cabinOf(type);
if (cabin) car.add(cabin.root);

const target = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4, stencilBuffer: true, depthTexture: sceneDepth(W, H) });
const anime = new AnimeOutput();
anime.renderToScreen = true;
const camera = new THREE.PerspectiveCamera(66, W / H, 0.15, 400);
camera.rotation.order = 'YXZ';

const followers: THREE.Object3D[] = [];

/** Boxes in the size of a car, with lit lamps at night. */
function follow(cars: NonNullable<Shot['behind']>, night: number): void {
  for (const old of followers.splice(0)) old.removeFromParent();
  for (const { at: [x, y, z], paint: tint } of cars) {
    const body = block(new THREE.BoxGeometry(1.8, 0.75, 4.3), tint ?? '#c84030', x, y + 0.7, z), cab = block(new THREE.BoxGeometry(1.5, 0.55, 2), '#1a2233', x, y + 1.3, z - 0.3);
    const lamps = [-0.62, 0.62].map(side => new THREE.Mesh(new THREE.SphereGeometry(0.13), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.95, 0.8).multiplyScalar(night ? 6 : 1) })));
    lamps.forEach((lamp, i) => { lamp.position.set(x + (i ? 0.62 : -0.62), y + 0.75, z + 2.15); scene.add(lamp); });
    followers.push(body, cab, ...lamps);
  }
}

/** `time` alone sets the sky, the sun and the ink as in the game; the other fields bend the result. */
function pose(o: Shot): void {
  const hour = o.time ?? 11, day = samplePilotDaylight(hour, makePilotDaylight()), horizon = new THREE.Color(day.background);
  car.rotation.y = o.heading ?? 0;
  driveSky.update(hour, sky.skyMat, horizon, day);
  const night = sceneInk.inkNight.value = o.night ?? sceneInk.inkNight.value;
  sceneInk.inkLowSun.value = o.low ?? sceneInk.inkLowSun.value;
  scene.background = horizon;
  hemi.color.setHex(day.sky);
  hemi.groundColor.setHex(day.ground);
  hemi.intensity = day.ambient;
  sun.color.setHex(day.sun);
  sun.intensity = o.power ?? day.sunPower;
  sun.position.set(...o.sun ?? [rimLight.x, rimLight.y, rimLight.z] as Triple).normalize().multiplyScalar(60);
  if (o.sun) sceneInk.inkSource.value.set(...o.sun, 1);
  follow(o.behind ?? [], night);

  const glass = rig.root.getObjectByName('glb_glass');
  if (glass) glass.visible = !!o.glass || !cabin;
  // The imported body arrives later than the cabin.
  if (cabin) rig.root.traverse(part => { if (part instanceof THREE.Mesh && part.renderOrder === 0) drawAroundCabin(part); });
  camera.fov = o.fov ?? 66;
  car.updateMatrixWorld(true);
  camera.position.set(...o.eye ?? cabin?.eye.toArray() ?? [0.37, 1.17, -0.27]).applyMatrix4(car.matrixWorld);
  camera.rotation.set(o.pitch ?? -0.08, Math.PI + car.rotation.y + (o.yaw ?? 0), 0);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  driveSky.prepare(camera, sky.skyDome, sky.skyMat, 40, 0, false, horizon, sun);
  if (!cabin) return;

  cabin.root.visible = !o.bare;
  cabinView.value.copy(cabin.root.matrixWorld).invert().multiply(camera.matrixWorld);
  cabin.dress(o.color === undefined ? paint : new THREE.Color(o.color).getHex());
  const lamps = o.lamps ?? [];
  cabinLamps.count.value = lamps.length;
  for (const [i, { at, reach, color, power }] of lamps.entries()) {
    cabinLamps.at.value[i].set(...at, reach);
    cabinLamps.tint.value[i].set(color).multiplyScalar(power ?? 1);
  }
  // Enough frames for the wheel and the loose parts to settle.
  for (let i = 0; i < 90; i++) cabin.update({
    dt: 0.02, steer: o.steer ?? 0, kmh: o.kmh ?? 120, rpm: o.rpm ?? 5500, redline: 7500, gear: o.gear ?? 2,
    side: o.side ?? 0, push: o.push ?? 0, night,
    health: o.health ?? 1, nitro: o.nitro ?? 0.7, spent: !!o.spent, over: !!o.over, mph: !!o.mph,
  });
  car.updateMatrixWorld(true);
  if (o.bare) return rear.clear();
  rear.aim(cabin, camera);
  for (const _ of cabin.mirrors) draw();
}

function draw(): void {
  renderer.setRenderTarget(target);
  renderer.render(scene, camera);
  rear.job(renderer, scene)?.();
  renderer.setRenderTarget(null);
  anime.prepare(camera, target, sceneInk.inkNight.value, PILOT_EXPOSURE);
  (anime as unknown as { render(r: THREE.WebGLRenderer, to: null, from: THREE.WebGLRenderTarget): void }).render(renderer, null, target);
}

/** Median time of a finished frame (ms). readPixels waits for the GPU, which the frame rate would hide. */
function frameCost(frames: number): number {
  const gl = renderer.getContext(), pixel = new Uint8Array(4);
  const times = Array.from({ length: frames }, () => {
    const start = performance.now();
    draw();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    return performance.now() - start;
  });
  return +times.sort((a, b) => a - b)[frames >> 1].toFixed(2);
}

/** Alternates the two cases, so a machine that slows down halfway spoils both alike. */
function cost(): Record<'bare' | 'cabin', number[]> {
  const out: Record<'bare' | 'cabin', number[]> = { bare: [], cabin: [] };
  for (let round = 0; round < 6; round++) for (const name of ['bare', 'cabin'] as const) {
    pose({ bare: name === 'bare' });
    frameCost(3);
    out[name].push(frameCost(14));
  }
  return out;
}

/** Sections of the loaded body in the car's own space. g marks glass, b any other part. */
function probe(): Record<string, string[]> {
  car.updateMatrixWorld(true);
  if (cabin) cabin.root.removeFromParent();
  const ray = new THREE.Raycaster();
  const hit = (from: Triple, to: Triple, axis: 'x' | 'y' | 'z'): string => {
    ray.set(new THREE.Vector3(...from), new THREE.Vector3(...to));
    const first = ray.intersectObject(rig.root, true)[0];
    return first ? (first.object.name === 'glb_glass' ? 'g' : 'b') + first.point[axis].toFixed(2) : '--';
  };
  const steps = (from: number, to: number, by: number): number[] => Array.from({ length: Math.round((to - from) / by) + 1 }, (_, i) => from + i * by);
  const table = (rows: number[], columns: number[], at: (row: number, column: number) => string): string[] =>
    [['', ...columns.map(c => c.toFixed(2))], ...rows.map(r => [r.toFixed(2), ...columns.map(c => at(r, c))])].map(line => line.map(cell => cell.padStart(6)).join(' '));
  const along = steps(1.2, -2, -0.2), half = spec.wid / 2;
  const result = {
    'height seen from above: rows x, columns z': table([0, 0.35, 0.55, 0.7], along, (x, z) => hit([x, 3, z], [0, -1, 0], 'y')),
    'half width seen from the side: rows y, columns z': table(steps(spec.hgt - 0.1, spec.hgt - 0.6, -0.1), along, (y, z) => hit([3, y, z], [-1, 0, 0], 'x')),
    'first floor below the belt, from inside: rows x, columns z': table([0, 0.37, 0.6], along, (x, z) => hit([x, spec.hgt * 0.68, z], [0, -1, 0], 'y')),
    'back face of the door mirror: rows y, columns x': table(steps(spec.hgt * 0.78, spec.hgt * 0.6, -0.04), steps(half * 0.72, half * 1.15, 0.04), (y, x) => hit([x, y, -0.5], [0, 0, 1], 'z')),
  };
  if (cabin) car.add(cabin.root);
  return result;
}

/** What stands under a pixel of the last picture, nearest first: part, place in the car and vertex colour. */
function pick(x: number, y: number): string[] {
  const ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2(x / W * 2 - 1, 1 - y / H * 2), camera);
  return ray.intersectObjects([rig.root, ...cabin ? [cabin.root] : []], true).filter(hit => hit.object.visible).slice(0, 5).map(({ object, point, face }) => {
    const mesh = object as THREE.Mesh, color = mesh.geometry.getAttribute('color'), { x: at, y: up, z } = car.worldToLocal(point.clone());
    const tint = color && face ? '#' + new THREE.Color().fromBufferAttribute(color, face.a).getHexString() : '';
    return [mesh.name || (mesh.material as THREE.Material).name || mesh.type, [at, up, z].map(n => n.toFixed(3)).join(' '), tint].join(' | ');
  });
}

const triangles = (): number => {
  let count = 0;
  cabin?.root.traverse(part => {
    if (part instanceof THREE.Mesh) count += (part.geometry.index?.count ?? part.geometry.getAttribute('position').count) / 3;
  });
  return count;
};

function gpu(): string {
  const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
  return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
}

let lettered = false;
void document.fonts.load("20px 'Russo One'").then(() => { lettered = true; });
Object.assign(window, {
  bench: { ready: () => lettered && !!rig.root.getObjectByName('glb_glass'), shoot: (o: Shot) => { pose(o); draw(); }, probe, cost, pick, triangles, gpu },
});
