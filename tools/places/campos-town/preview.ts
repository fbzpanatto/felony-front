import { ThirdPersonCamera } from '../../../src/app/services/graphics/third-person-camera';
import { arrange, loadFleet, mountainSample, streetSample, streets } from './vehicles';
import * as THREE from 'three';
import { TILE_WIDTH_M as W, TILE_DEPTH_M as D } from '../../../src/app/models/world-descriptor';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TOWN_WIDTHS, TownPack, type TownManifest, type TownTile } from '../../../src/app/services/places/campos-town/town-pack';
import { townSurface, townTexture } from '../../../src/app/services/places/campos-town/town-surface';

declare const survey: { manifest: TownManifest; tiles: TownTile[] };
const current = new TownPack(survey.manifest, survey.tiles);
let previous: TownPack | undefined;
let pack = current;
const sites: Record<string, readonly [number, number, number, number, number]> = {
  'SP-123': [0, -60, -55, 111, 175],
  'Abernéssia': [1218, -809, -125, 210, 295],
  'Jaguaribe': [2221, -2459, 210, 365, 330],
  'Capivari': [4164, -3363, 36, 195, 240],
  'Alto da Boa Vista': [-1350, -1391, -210, 208, 265],
  'Jardim Embaixador': [4619, -4462, -50, 195, 290],
};

const renderer = new THREE.WebGLRenderer({ antialias: true });
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xdbe4dc);
scene.fog = new THREE.FogExp2(0xdbe4dc, .00138);
const sun = new THREE.DirectionalLight(0xffecd0, 3.4);
sun.position.set(-.85, .47, .24);
scene.add(sun, new THREE.HemisphereLight(0xe4f2ff, 0x9a835a, 1.5));
const camera = new THREE.PerspectiveCamera(47, 1, .5, 3800);
const controls = new OrbitControls(camera, renderer.domElement);
controls.maxPolarAngle = Math.PI * .47;
controls.minDistance = 6;
controls.maxDistance = 950;
controls.screenSpacePanning = false;
const chase = new ThirdPersonCamera(1);
let street = -1;
let driving = false;
const render = () => renderer.render(scene, driving ? chase : camera);
controls.addEventListener('change', render);
function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  chase.aspect = camera.aspect;
  chase.updateProjectionMatrix();
  render();
}
window.addEventListener('resize', resize);
const detail = { value: null as THREE.Texture | null };
const center = { value: new THREE.Vector2() };
const contours = { value: true };
const toggle = document.querySelector<HTMLButtonElement>('#contours')!;
toggle.onclick = () => {
  contours.value = !contours.value;
  toggle.classList.toggle('active', contours.value);
  render();
};
function addContours(material: THREE.MeshStandardMaterial): void {
  material.onBeforeCompile = shader => {
    shader.uniforms['detailMap'] = detail;
    shader.uniforms['detailCenter'] = center;
    shader.uniforms['showContours'] = contours;
    shader.vertexShader = 'varying vec3 townPoint;\n' + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n townPoint = position;');
    shader.fragmentShader = 'uniform sampler2D detailMap; uniform vec2 detailCenter; uniform bool showContours; varying vec3 townPoint;\n' + shader.fragmentShader.replace('#include <map_fragment>', `
      #include <map_fragment>
      vec2 offset = (townPoint.xz - detailCenter) / 96.0;
      float detailMix = 1.0 - smoothstep(0.41, 0.49, max(abs(offset.x), abs(offset.y)));
      if (detailMix > 0.0) {
        vec3 paint = texture2D(detailMap, 0.5 + vec2(offset.x, -offset.y)).rgb;
        diffuseColor.rgb = mix(diffuseColor.rgb, paint * vColor.rgb, detailMix);
      }
      float altitude = townPoint.y + ${survey.manifest.transform.altitudeOffsetM.toFixed(1)};
      float bands = altitude * 0.1;
      float edge = max(fwidth(bands), 0.0001);
      float contour = 1.0 - smoothstep(0.0, edge, abs(fract(bands+0.5)-0.5));
      if (diffuseColor.g > diffuseColor.r * 1.04 && diffuseColor.g > diffuseColor.b) {
        float grass = sin(townPoint.x * 0.32 + sin(townPoint.z * 0.83)) * cos(townPoint.z * 0.33);
        diffuseColor.rgb *= 1.0 + grass * 0.055;
        if (showContours) {
          diffuseColor.rgb *= mix(vec3(0.43,0.81,0.96),vec3(1.42,1.07,0.82),smoothstep(1560.0,1790.0,altitude));
          diffuseColor.rgb *= 1.0 - 0.36 * contour * (1.0 - smoothstep(0.2,0.55,edge));
        }
      }`);
  };
}
const marker = new THREE.Mesh(new THREE.RingGeometry(5, 6, 48), new THREE.MeshBasicMaterial({
  color: 0xffbe4d, depthTest: false, fog: false, transparent: true,
}));
marker.rotation.x = -Math.PI / 2;
marker.renderOrder = 1;
scene.add(marker);
let mountain: ReturnType<typeof mountainSample> | undefined;
const town = new THREE.Group();
scene.add(town);
function setMountain(enabled: boolean) {
  town.visible = !enabled;
  toggle.disabled = compare.disabled = enabled;
  if (mountain) mountain.stage.mesh.visible = enabled;
  if (enabled) marker.visible = false;
}
const active = new Map<TownTile, ReturnType<typeof townSurface>>();
function refresh() {
  if (!town.visible) return;
  const { x, z } = controls.target;
  const focus = pack.tile(Math.round(x / W), Math.round(z / D));
  const ground = focus ? pack.height(focus, x, z) : 0;
  camera.position.y += ground - controls.target.y;
  controls.target.y = ground;
  document.querySelector('output')!.textContent = focus
    ? 'Centro da vista · ' + Math.round(ground + pack.manifest.transform.altitudeOffsetM) + ' m' : 'Fora do recorte';
  marker.visible = street < 0 && Math.hypot(x, z) < 500;
  for (const tile of survey.tiles) {
    const dist = Math.hypot(tile.minX + W / 2 - x, tile.minZ + D / 2 - z);
    const mesh = active.get(tile);
    const scale = dist < 310 ? 4 : dist < 620 ? 2 : 1;
    const range = street < 0 ? 1280 : 630;
    if (mesh && dist < range && mesh.userData['scale'] === scale && mesh.userData['current'] === (pack === current)) continue;
    if (mesh) {
      town.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.map?.dispose();
      mesh.material.dispose();
      active.delete(tile);
    }
    if (dist >= range) continue;
    const next = townSurface(pack, tile, scale);
    addContours(next.material);
    next.userData['scale'] = scale;
    next.userData['current'] = pack === current;
    active.set(tile, next);
    town.add(next);
  }
  render();
}
controls.addEventListener('end', refresh);
const nav = document.querySelector('nav')!;
const info = document.querySelector<HTMLElement>('#info')!;
const panel = document.querySelector<HTMLElement>('#streets')!;
let fleet: Awaited<ReturnType<typeof loadFleet>>;
function focusSite(name: string) {
  setMountain(false);
  street = -1;
  center.value.set(1e5, 1e5);
  detail.value?.dispose();
  detail.value = null;
  driving = false;
  controls.enabled = true;
  fleet.group.visible = false;
  sun.target.position.set(0, 0, 0);
  sun.position.set(-.85, .47, .24);
  sun.castShadow = false;
  renderer.shadowMap.enabled = false;
  scene.fog = new THREE.FogExp2(0xdbe4dc, .00138);
  info.hidden = true;
  for (const b of Array.from(panel.children)) b.classList.remove('active');
  view.hidden = swap.hidden = true;
  const [x, z, dx, dy, dz] = sites[name];
  const tile = pack.tile(Math.round(x / W), Math.round(z / D))!;
  const ground = pack.height(tile, x, z);
  controls.target.set(x, ground, z);
  camera.position.set(x + dx, ground + dy, z + dz);
  controls.update();
  refresh();
  for (const b of Array.from(nav.children)) b.classList.toggle('active', b.textContent === name);
}
for (const name of Object.keys(sites)) {
  const button = document.createElement('button');
  button.textContent = name;
  button.onclick = () => focusSite(name);
  nav.appendChild(button);
}
let other: 'bus' | 'interceptor' = 'bus';
function button(text: string, action: () => void) {
  const b = document.createElement('button');
  b.textContent = text;
  b.onclick = action;
  panel.appendChild(b);
  return b;
}
const choices = streets.map((s, i) => button(s.label, () => showStreet(i)));
choices.push(button('Serra SP-123', () => showStreet(streets.length)));
const compare = button('Ver larguras anteriores', () => {
  previous ??= new TownPack(survey.manifest, survey.tiles, {
    ...TOWN_WIDTHS, boulevardLane: 0, residentialLane: 3.8, avenueLane: 4.5, avenueEdge: 0,
  });
  pack = pack === current ? previous : current;
  compare.textContent = pack === current ? 'Ver larguras anteriores' : 'Voltar às novas larguras';
  compare.classList.toggle('active', pack !== current);
  detail.value?.dispose();
  detail.value = null;
  if (street < 0) refresh();
  else showStreet(street);
});
const swap = button('', () => {
  other = other === 'bus' ? 'interceptor' : 'bus';
  showStreet(street);
});
const view = button('', () => {
  driving = !driving;
  controls.enabled = !driving;
  view.textContent = driving ? 'Vista superior' : 'Câmera do jogo';
  render();
});
function showStreet(index: number) {
  if (street < 0) driving = index < 3 || index === streets.length;
  street = index;
  if (index === streets.length && !mountain) {
    mountain = mountainSample();
    scene.add(mountain.stage.mesh);
  }
  const sample = index === streets.length ? mountain! : streetSample(pack, survey.tiles, index);
  const { x, z, yaw } = sample;
  setMountain('stage' in sample);
  if ('stage' in sample) document.querySelector('output')!.textContent = 'Referência · ' + sample.lane.toLocaleString('pt-BR') + ' m por faixa';
  if ('tile' in sample && (!detail.value || center.value.x !== x || center.value.y !== z)) {
    detail.value?.dispose();
    detail.value = townTexture(pack, sample.tile, 24, { x, z, size: 96 });
    center.value.set(x, z);
  }
  const ground = 'tile' in sample ? pack.height(sample.tile, x, z) : sample.y;
  controls.enabled = !driving;
  controls.target.set(x, ground, z);
  camera.position.set(x - Math.sin(yaw) * 5, ground + 29, z - Math.cos(yaw) * 5);
  camera.up.set(0, 1, 0);
  controls.update();
  fleet.group.visible = true;
  sun.target.position.set(x, ground, z);
  sun.position.set(x - 25, ground + 31, z + 15);
  sun.castShadow = renderer.shadowMap.enabled = true;
  scene.fog = new THREE.FogExp2(0xdbe4dc, .008);
  refresh();
  info.hidden = view.hidden = swap.hidden = false;
  info.textContent = arrange(fleet, sample, Array.from(active.values()), other);
  const p = fleet.sedan.position;
  chase.follow(p.x, p.y, p.z, yaw, false, new THREE.Vector3());
  for (const b of Array.from(nav.children)) b.classList.remove('active');
  choices.forEach((b, i) => b.classList.toggle('active', i === index));
  swap.textContent = other === 'bus' ? 'Comparar com viatura' : 'Comparar com ônibus';
  view.textContent = driving ? 'Vista superior' : 'Câmera do jogo';
  render();
}
scene.add(sun.target);
Object.assign(sun.shadow.camera, { left: -36, right: 36, top: 36, bottom: -36, near: .5, far: 95 });
sun.shadow.camera.updateProjectionMatrix();
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.normalBias = .03;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
resize();
nav.inert = panel.inert = true;
void loadFleet().then(loaded => {
  fleet = loaded;
  scene.add(fleet.group);
  nav.inert = panel.inert = false;
  const hash = location.hash.slice(1);
  const site = hash ? Object.keys(sites)[Number(hash)] : undefined;
  if (site) return focusSite(site);
  if (hash.includes('police')) other = 'interceptor';
  showStreet(hash.startsWith('serra') ? streets.length : hash.startsWith('avenue') ? 1 : hash.startsWith('oneway') ? 2 : hash.startsWith('adhemar') ? 4 : hash.startsWith('residential') ? 0 : 3);
  if ((hash.includes('top') && driving) || (hash.includes('drive') && !driving)) view.click();
}).catch(error => {
  info.textContent = 'Erro ao carregar a prévia: ' + String(error).slice(0, 150);
  console.error(error);
});
