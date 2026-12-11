import { SEMI_BENCH_SHIFT, SEMI_FIFTH_Z, SEMI_KINGPIN_Z, SEMI_TRAIN_LEN, buildSemiRig, buildSemiTrailerRig } from '../../src/app/services/vehicles/stylized/semi/rig';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { CONFIG } from '../../src/app/models/constants';
import { PILOT_EXPOSURE, PILOT_SUN_DIR, makePilotDaylight, samplePilotDaylight } from '../../src/app/models/pilot-daylight';
import { VehicleType } from '../../src/app/models/types';
import { BUS_LIVERY_COLORS } from '../../src/app/models/vehicle-liveries';
import { createSceneLights } from '../../src/app/services/graphics/scene-rig';
import { wheelSlotsFor } from '../../src/app/services/vehicles/factory/wheels';
import { getStylizedRigModule } from '../../src/app/services/vehicles/stylized/registry';
import { passengerRigModule } from '../../src/app/services/vehicles/stylized/passenger/rig';
import { RONIN_A80_RIG } from '../../src/app/services/vehicles/stylized-ronin-a80-car';
import { busSignMaterial, updateBusSigns } from '../../src/app/services/vehicles/liveries/bus-sign';
import { busDestinationPanel, busFleetPanels } from '../../src/app/services/vehicles/stylized/bus/glb-decals';
import { busLiveryMaterial } from '../../src/app/services/vehicles/liveries/bus';
import { semiLiveryMaterial } from '../../src/app/services/vehicles/liveries/semi';
import { SEMI_LIVERY_COLORS } from '../../src/app/models/vehicle-liveries';
import { semiCabStripeGeometry, semiTrailerLiveryGeometry } from '../../src/app/services/vehicles/stylized/semi/rig';
import { cabStripeMaterial, truckBrandIndex, truckLiveryMaterial } from '../../src/app/services/vehicles/liveries/semi';
import { TRUCK_LIVERY_COLORS } from '../../src/app/models/vehicle-liveries';
import { buildTruckLiveryGeometry } from '../../src/app/services/vehicles/factory/decals';
import { cabStripeGeometry } from '../../src/app/services/vehicles/stylized/truck/cab-stripe';
import { addCityContext } from './city-context';

const query = new URLSearchParams(location.search);
const texturesReady = new Promise<void>(resolve => { THREE.DefaultLoadingManager.onLoad = resolve; });
THREE.DefaultLoadingManager.itemStart('preview');
THREE.DefaultLoadingManager.setURLModifier(url =>
  location.protocol === 'file:' && (url.startsWith('hud/truck-campaigns/') || url.startsWith('assets/'))
    ? `../../../public/${url}` : url);
const studio = query.get('studio') === 'on';
const WIDTH = studio ? 1000 : 1100;
const HEIGHT = studio ? 1000 : 600;

const a80 = query.get('type') === 'ronin-a80';
const semi = query.get('type') === 'semi';
const type = (a80 ? 'ronin' : semi ? 'semi' : query.get('type') ?? 'kaido') as VehicleType;
const view = query.get('view') ?? 'front34';
const lampsOn = query.get('lamps') === 'on';
const livery = query.get('livery');
const busLivery = type === 'bus' && livery ? Number(livery) : undefined;
const truckLivery = type === 'truck' && livery ? Number(livery) : undefined;
const color = truckLivery !== undefined ? TRUCK_LIVERY_COLORS[truckLivery % TRUCK_LIVERY_COLORS.length] : semi ? SEMI_LIVERY_COLORS[Number(livery || 0) % SEMI_LIVERY_COLORS.length] : busLivery === undefined ? Number(query.get('color') ?? 0xc4cbd6) : BUS_LIVERY_COLORS[busLivery];

const renderer = new THREE.WebGLRenderer({ antialias: true });
const context = query.get('context') === 'on';
const game = query.get('game') === 'on' || context;
renderer.shadowMap.enabled = context;
if (game) {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = PILOT_EXPOSURE;
}
renderer.setSize(WIDTH, HEIGHT);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(studio ? 0xffffff : 0x8aa0b8);
const pmrem = new THREE.PMREMGenerator(renderer);
if (game) {
  const daylight = samplePilotDaylight(11, makePilotDaylight());
  const { hemi, sun, moonFill } = createSceneLights(scene);
  scene.background = new THREE.Color(daylight.background);
  scene.fog = context ? new THREE.Fog(daylight.background, CONFIG.FOG_NEAR, CONFIG.FOG_FAR) : new THREE.Fog(daylight.background, 40, 100);
  sun.position.set(PILOT_SUN_DIR.x * 100, PILOT_SUN_DIR.y * 100, PILOT_SUN_DIR.z * 100);
  sun.color.setHex(daylight.sun);
  sun.intensity = daylight.sunPower;
  hemi.color.setHex(daylight.sky);
  hemi.groundColor.setHex(daylight.ground);
  hemi.intensity = daylight.ambient;
  moonFill.intensity = 0;
} else {
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.6;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x556070, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(-6, 10, 8);
  scene.add(sun);
}
if (!studio) scene.add(new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x555a60 })));

const spec = semi ? { ...CONFIG.VEHICLES.semi, len: SEMI_TRAIN_LEN } : CONFIG.VEHICLES[type];
const module = a80 ? passengerRigModule(['ronin'], RONIN_A80_RIG) : getStylizedRigModule(type);
if (!module) throw new Error(`no stylized rig registered for ${type}`);
const lamp = (hex: number): THREE.Material => new THREE.MeshBasicMaterial({ color: hex });
const semiRig = semi ? buildSemiRig({ head: new THREE.MeshStandardMaterial({ emissive: 0xffffff, emissiveIntensity: lampsOn ? 2.5 : 0 }), tail: lamp(0xff3030), blinker: lamp(0xffa000) }, color) : null;
if (semiRig) {
  const benchLamps = { head: lamp(0xffffdd), tail: lamp(0xff3030), blinker: lamp(0xffa000) };
  const trailerRig = buildSemiTrailerRig(benchLamps);
  trailerRig.tailLamp.visible = lampsOn;
  const decal = new THREE.Mesh(semiTrailerLiveryGeometry(), semiLiveryMaterial(Number(livery || 0)));
  decal.renderOrder = 2;
  trailerRig.root.add(decal);
  trailerRig.root.position.z = -SEMI_KINGPIN_Z;
  const hitch = new THREE.Group();
  hitch.position.z = SEMI_FIFTH_Z;
  hitch.rotation.y = Number(query.get('hitch') ?? 0);
  hitch.add(trailerRig.root);
  semiRig.root.add(hitch);
  const cab = new THREE.Mesh(semiCabStripeGeometry(), cabStripeMaterial(Number(livery || 0)));
  cab.renderOrder = 2;
  semiRig.root.add(cab);
  semiRig.root.position.z = SEMI_BENCH_SHIFT;
}
const rig = semiRig ? semiRig : module.build({
  spec: { len: spec.len, wid: spec.wid, hgt: spec.hgt },
  slots: wheelSlotsFor(type, spec),
  lamps: {
    head: module.ready
      ? new THREE.MeshStandardMaterial({ color: 0xffffdd, emissive: 0xffffff, emissiveIntensity: lampsOn ? 2.5 : 0 })
      : lamp(0xffffdd),
    tail: lamp(0xff3030), blinker: lamp(0xffa000),
  },
  sirens: { sirenR: lamp(0xff0000), sirenB: lamp(0x0000ff) },
  bodyColor: color,
});
const steer = Number(query.get('steer') ?? 0);
if (steer) for (const pivot of rig.refs.frontWheelPivots) pivot.rotation.y = steer;
if (module.ready || type === 'bus' || semi) {
  rig.refs.headLamp.visible = lampsOn;
  rig.refs.tailLamp.visible = lampsOn;
}
if (module.ready) rig.refs.reverseLamp.visible = false;
scene.add(rig.root);
const cityReady = context ? addCityContext(scene, query.get('style') ?? 'latin', renderer.capabilities.getMaxAnisotropy()) : null;
if (context) rig.root.traverse((object) => { object.castShadow = object.receiveShadow = object instanceof THREE.Mesh; });
if (busLivery !== undefined) {
  const decal = new THREE.Mesh(busFleetPanels(spec), busLiveryMaterial(busLivery, []));
  decal.renderOrder = 2;
  rig.root.add(decal);
  const sign = new THREE.Mesh(busDestinationPanel(spec), busSignMaterial(busLivery));
  rig.root.add(sign);
  updateBusSigns(Number(query.get('hour') ?? 9), Number(query.get('greet') ?? 0) ? 0 : 3000);
}
if (truckLivery !== undefined) {
  const rigSpec = { len: spec.len, wid: spec.wid, hgt: spec.hgt };
  const slots = wheelSlotsFor(type, spec);
  for (const [geo, mat] of [[buildTruckLiveryGeometry(rigSpec, slots), truckLiveryMaterial(truckLivery)], [cabStripeGeometry(slots), cabStripeMaterial(truckBrandIndex(truckLivery))]] as const) {
    const m = new THREE.Mesh(geo, mat);
    m.renderOrder = 2;
    rig.root.add(m);
  }
}

const L = spec.len;
const H = spec.hgt;
const axle = L * CONFIG.WHEELBASE_RATIO / 2;
const GAME_FOV = 60;
type View = readonly [number, number, number, number, number, number, number?];
const VIEWS: Record<string, View> = {
  side: [L * 2.2, H * 0.7, 0.001, 0, H * 0.55, 0],
  flat: [L * 2.6, H * 0.55, 0.001, 0, H * 0.5, 0],
  front: [0.01, H * 0.7, L * 1.45, 0, H * 0.5, 0],
  rear: [0.01, H * 0.75, -L * 1.45, 0, H * 0.55, 0],
  doc: [0.01, H * 0.62, L * 2.0, 0, H * 0.5, 0],
  front34: [L * 0.74, H * 1.05, L * 1.15, 0, H * 0.48, L * 0.04],
  rear34: [-L * 0.78, H * 1.2, -L * 1.15, 0, H * 0.52, -L * 0.04],
  top: [0.001, L * 2.05, 0.002, 0, 0, 0],
  iso: [L * 1.45, L * 1.65, L * 1.45, 0, H * 0.35, 0],
  cabin: [L * 0.53, H * 1.2, L * 0.61, L * 0.12, H * 0.76, L * 0.02],
  flank: [L * 0.86, H * 0.94, -L * 0.25, L * 0.1, H * 0.76, -L * 0.12],
  wheel: [L * 0.61, H * 0.45, axle + L * 0.23, L * 0.2, H * 0.3, axle],
  photo: [0.05, H * 1.5, L * 1.05, 0, H * 0.46, L * 0.28],
  photo34: [L * 0.42, H * 0.82, L * 0.98, 0, H * 0.5, L * 0.08],
  tail: [L * 0.05, H * 1.15, -L * 0.82, 0, H * 0.55, -L * 0.5],
  chase: [0.01, H * 3.2, -L * 1.5, 0, H * 0.45, -L * 0.1],
  glassFront: [L * 0.62, H * 1.7, L * 0.42, L * 0.2, H * 0.72, L * 0.1, 16],
  glassRear: [L * 0.62, H * 1.5, -L * 0.42, L * 0.2, H * 0.74, -L * 0.3, 16],
  doorClose: [L * 1.6, H * 0.62, -L * 0.1, 0, H * 0.55, -L * 0.1, 9],
  lensSide: [L * 7, H * 0.5, 0.001, 0, H * 0.5, 0, 8],
  lensTop: [0.001, L * 7, 0.002, 0, 0, 0, 8],
  lensFront: [0.01, H * 1.1, L * 7, 0, H * 0.5, 0, 8],
  lensRear: [0.01, H * 1.1, -L * 7, 0, H * 0.5, 0, 8],
  lens34: [L * 3.3, H * 1.6, L * 6, 0, H * 0.48, 0, 8],
  lensRear34: [L * 3.3, H * 1.9, -L * 6, 0, H * 0.48, 0, 8],
  third: [0.01, 3.8, -9.5, 0, 1.5, 0, GAME_FOV],
  city: [CONFIG.CAM_ISO_OFFSET[0], CONFIG.CAM_ISO_OFFSET[1], CONFIG.CAM_ISO_OFFSET[2], 0, 0, 0, GAME_FOV],
  street: [L * 0.55 + 3, 1.7, L * 0.5 + 7, 0, 2.6, -6, GAME_FOV],
  thirdNear: [0.01, 1.9, -Math.max(4.75, L * 0.72), 0, 1.5, 0, GAME_FOV],
  nose: [L * 0.22, H * 0.42, L * 0.84, 0, H * 0.32, L * 0.44, 40],
  nose34: [L * 0.30, H * 0.5, L * 0.74, 0, H * 0.34, L * 0.40, 45],
  cabSide: [L * 0.42, H * 0.45, L * 0.42, L * 0.12, H * 0.42, L * 0.24, 45],
};
const orbit = Math.max(4.5, L * 0.65 + 1.2);
for (let i = 0; i < 8; i++) {
  const angle = i * Math.PI / 4;
  VIEWS[`around${i}`] = [Math.sin(angle) * orbit, 1.6, Math.cos(angle) * orbit, 0, 0.7, 0, GAME_FOV];
}
const BLUEPRINT_DIST = L * 5.1;
const BLUEPRINT_FOV = 14;
const BLUEPRINT_VIEWS: Record<string, readonly [number, number, number?]> = {
  front34: [45, 12],
  front: [0, 3, 0.62],
  side34: [68, 8],
  side: [90, 1],
  rear34: [135, 12],
  rear: [180, 3, 0.62],
  top34: [45, 52],
  top: [90, 89.9],
};
for (const [name, [az, el, near = 1]] of Object.entries(BLUEPRINT_VIEWS)) {
  const a = (az * Math.PI) / 180;
  const e = (el * Math.PI) / 180;
  const y = H * 0.5;
  const dist = BLUEPRINT_DIST * near;
  VIEWS[`bp-${name}`] = [Math.sin(a) * Math.cos(e) * dist, y + Math.sin(e) * dist, Math.cos(a) * Math.cos(e) * dist, 0, y, 0, BLUEPRINT_FOV];
}
const cam = query.get('cam');
if (cam) {
  const [az, el, dist, fov, ty, tx = 0, tz = 0] = cam.split('_').map(Number);
  const a = (az * Math.PI) / 180;
  const e = (el * Math.PI) / 180;
  VIEWS['cam'] = [tx + Math.sin(a) * Math.cos(e) * dist, ty + Math.sin(e) * dist, tz + Math.cos(a) * Math.cos(e) * dist, tx, ty, tz, fov];
}
const at = cam ? VIEWS['cam'] : VIEWS[view];
if (!at) throw new Error(`unknown view ${view}`);
const camera = new THREE.PerspectiveCamera(at[6] ?? 35, WIDTH / HEIGHT, 0.1, 200);
camera.position.set(at[0], at[1], at[2]);
camera.lookAt(at[3], at[4], at[5]);
renderer.render(scene, camera);
THREE.DefaultLoadingManager.itemEnd('preview');
const rigReady = module.ready?.();
void Promise.all([rigReady, cityReady, texturesReady]).then(async () => {
  renderer.render(scene, camera);
  const capture = query.get('capture');
  if (!capture) return;
  const png = await new Promise<Blob>((resolve, reject) =>
    renderer.domElement.toBlob(blob => blob ? resolve(blob) : reject(new Error('Empty canvas capture'))));
  await fetch(`/capture/${capture}`, { method: 'POST', body: png });
});

if (semi) {
  let triangles = 0;
  let meshes = 0;
  rig.root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const count = object.geometry.index?.count ?? object.geometry.getAttribute('position')?.count ?? 0;
    triangles += count / 3;
    if (object.visible && count) meshes++;
  });
  const metrics = { triangles, meshes, sceneDrawCalls: renderer.info.render.calls, sceneTriangles: renderer.info.render.triangles, slots: [] };
  document.body.dataset['metrics'] = JSON.stringify(metrics);
  console.log(JSON.stringify(metrics));
}
