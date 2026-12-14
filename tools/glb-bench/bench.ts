import { previewApexTails } from './apex-tails';
import * as THREE from 'three';
import { CONFIG } from '../../src/app/models/constants';
import { VehicleType } from '../../src/app/models/types';
import { PILOT_SUN_DIR, PILOT_EXPOSURE, makePilotDaylight, samplePilotDaylight } from '../../src/app/models/pilot-daylight';
import { createSceneLights } from '../../src/app/services/graphics/scene-rig';
import { buildSky } from '../../src/app/services/graphics/base-resources';
import { wheelSlotsFor } from '../../src/app/services/vehicles/factory/wheels';
import { getStylizedRigModule } from '../../src/app/services/vehicles/stylized/registry';
import { StylizedRig } from '../../src/app/services/vehicles/stylized/types';

const q = new URLSearchParams(location.search);
const W = Number(q.get('w') ?? 1800);
const H = Number(q.get('h') ?? 1200);
const gameTime = Number(q.get('time') ?? 11);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(W, H);
renderer.setScissorTest(true);
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = PILOT_EXPOSURE;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const { hemi, sun } = createSceneLights(scene);
const d = samplePilotDaylight(gameTime, makePilotDaylight());
scene.background = new THREE.Color(q.has('bg') ? Number(q.get('bg')) : d.background);
hemi.color.setHex(d.sky);
hemi.groundColor.setHex(d.ground);
hemi.intensity = d.ambient;
sun.color.setHex(d.sun);
sun.intensity = d.sunPower;
sun.position.set(PILOT_SUN_DIR.x, PILOT_SUN_DIR.y, PILOT_SUN_DIR.z).multiplyScalar(60);
sun.shadow.camera.left = sun.shadow.camera.bottom = -6;
sun.shadow.camera.right = sun.shadow.camera.top = 6;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 200;
sun.shadow.camera.updateProjectionMatrix();
sun.shadow.mapSize.set(2048, 2048);
if (q.get('env') !== '0') {
  const envScene = new THREE.Scene();
  envScene.add(buildSky().skyDome.clone());
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(envScene, 0.04).texture;
  scene.environmentIntensity = 0.8;
}
const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: q.has('bg') ? Number(q.get('bg')) : 0x4a4f55, roughness: 0.95 }));
ground.receiveShadow = true;
scene.add(ground);

const type = (q.get('type') ?? 'esprit') as VehicleType;
const lamp = (hex: number): THREE.Material => new THREE.MeshBasicMaterial({ color: hex });
const lampState = q.get('lamps') ?? '';
const night = lampState.includes('night');
const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: night ? 2.5 : 0 });
const tailMat = new THREE.MeshStandardMaterial({ color: 0xff0000, emissive: 0xff2b2b, emissiveIntensity: night ? 2 : 0 });
const brakeMat = new THREE.MeshBasicMaterial({ color: 0xff2b2b });
function buildRig(t: VehicleType, color: number): StylizedRig {
  const spec = CONFIG.VEHICLES[t];
  const module = getStylizedRigModule(t);
  if (!module) throw new Error(`${t} rig not registered`);
  return module.build({
    spec: { len: spec.len, wid: spec.wid, hgt: spec.hgt },
    slots: wheelSlotsFor(t, spec),
    lamps: { head: headMat, tail: tailMat, blinker: lamp(0xffa000) },
    sirens: { sirenR: lamp(0xff0000), sirenB: lamp(0x0000ff) },
    bodyColor: color,
  });
}
const rig = buildRig(type, Number(q.get('color') ?? 0x1f5c34));
const bareChildren = rig.root.children.length;
const car = new THREE.Group();
car.add(rig.root);
scene.add(car);
const beside = (q.get('with') ?? '').split(',').filter(Boolean) as VehicleType[];
const besideRigs = beside.map((t, i) => {
  const r = buildRig(t, 0x1f5fbf);
  r.root.position.x = (i + 1) * Number(q.get('gap') ?? 2.6);
  car.add(r.root);
  return { t, r, n: r.root.children.length };
});
let measured = false;
function measure(): void {
  if (measured || rig.root.children.length === bareChildren || besideRigs.some(b => b.r.root.children.length === b.n)) return;
  measured = true;
  const tails = q.get('tails');
  if (type === 'apex' && (tails === 'rings' || tails === 'fd')) previewApexTails(rig.root, lampState, tails);
  for (const [t, r] of [[type, rig] as const, ...besideRigs.map(b => [b.t, b.r] as const)]) {
    const box = new THREE.Box3();
    r.root.updateMatrixWorld(true);
    r.root.traverseVisible(o => {
      if (o instanceof THREE.Mesh && o.geometry.getAttribute('position')) box.expandByObject(o, true);
    });
    const s = box.getSize(new THREE.Vector3());
    document.body.dataset['sizes'] = `${document.body.dataset['sizes'] ?? ''}${t} len ${s.z.toFixed(3)} wid ${s.x.toFixed(3)} hgt ${s.y.toFixed(3)}; `;
  }
}
const iso = new THREE.Vector3(...CONFIG.CAM_ISO_OFFSET).normalize();
const isoEl = Math.asin(iso.y);

interface Tile { yaw: number; cam: THREE.Camera; label: string }

function ortho(half: number, aspect: number, az: number, el: number, ty = 0.6): THREE.OrthographicCamera {
  const c = new THREE.OrthographicCamera(-half * aspect, half * aspect, half, -half, -100, 200);
  c.position.set(Math.sin(az) * Math.cos(el) * 30, ty + Math.sin(el) * 30, Math.cos(az) * Math.cos(el) * 30);
  c.lookAt(0, ty, 0);
  return c;
}

function persp(aspect: number, az: number, el: number, d: number, ty: number, fov = 35, tz = 0): THREE.PerspectiveCamera {
  const c = new THREE.PerspectiveCamera(fov, aspect, 0.05, 200);
  c.position.set(Math.sin(az) * Math.cos(el) * d, ty + Math.sin(el) * d, tz + Math.cos(az) * Math.cos(el) * d);
  c.lookAt(0, ty, tz);
  return c;
}

const isoAz = Math.atan2(iso.x, iso.z);
const view = q.get('view') ?? 'sheet';
const tiles: { x: number; y: number; w: number; h: number; t: Tile }[] = [];
const deg = Math.PI / 180;
if (view === 'sheet') {
  const cols = 4;
  const rows = 3;
  const tw = W / cols;
  const th = H / rows;
  const a = tw / th;
  const list: Tile[] = [
    { yaw: 0.6, cam: ortho(CONFIG.CAM_ISO_D * th / 1080, a, isoAz, isoEl), label: 'game ortho scale' },
    ...[0, 45, 90, 135, 180, 225, 270, 315].map(y => ({ yaw: y * deg, cam: ortho(2.4, a, isoAz, isoEl), label: `ortho yaw ${y}` })),
    { yaw: 0, cam: persp(a, 35 * deg, 8 * deg, 3.6, 0.55, 35, 1.6), label: 'close front' },
    { yaw: 0, cam: persp(a, 145 * deg, 14 * deg, 3.4, 1.0, 35, -1.7), label: 'close wing' },
    { yaw: 0, cam: persp(a, 90 * deg, 4 * deg, 3.2, 0.45, 35, -1.2), label: 'close rear arch' },
  ];
  list.forEach((t, i) => tiles.push({ x: (i % cols) * tw, y: H - (Math.floor(i / cols) + 1) * th, w: tw, h: th, t }));
} else {
  const az = Number(q.get('az') ?? 45) * deg;
  const el = Number(q.get('el') ?? 20) * deg;
  const fov = Number(q.get('fov') ?? 0);
  const cam = fov ? persp(W / H, az, el, Number(q.get('d') ?? 6), Number(q.get('ty') ?? 0.6), fov, Number(q.get('tz') ?? 0))
    : ortho(Number(q.get('half') ?? 2.4), W / H, az, el, Number(q.get('ty') ?? 0.6));
  tiles.push({ x: 0, y: 0, w: W, h: H, t: { yaw: Number(q.get('yaw') ?? 0) * deg, cam, label: view } });
}

rig.root.traverse(o => {
  o.castShadow = o.receiveShadow = o instanceof THREE.Mesh;
});

function frame(): void {
  if (rig.root.children.length === bareChildren && !q.get('bare')) {
    requestAnimationFrame(frame);
    return;
  }
  car.traverse(o => {
    if (o instanceof THREE.Mesh) o.castShadow = true;
  });
  measure();
  const brake = lampState.includes('brake');
  rig.refs.tailLamp.visible = night || brake;
  rig.refs.tailLamp.material = brake ? brakeMat : tailMat;
  if (rig.refs.blinkerL) rig.refs.blinkerL.visible = lampState.includes('blink') || lampState.includes('left');
  if (rig.refs.blinkerR) rig.refs.blinkerR.visible = lampState.includes('blink') || lampState.includes('right');
  if (rig.refs.reverseLamp) rig.refs.reverseLamp.visible = lampState.includes('reverse');
  for (const { x, y, w, h, t } of tiles) {
    car.rotation.y = t.yaw;
    car.updateMatrixWorld(true);
    renderer.setViewport(x, y, w, h);
    renderer.setScissor(x, y, w, h);
    renderer.render(scene, t.cam);
  }
  requestAnimationFrame(frame);
}
frame();
setInterval(measure, 250);
