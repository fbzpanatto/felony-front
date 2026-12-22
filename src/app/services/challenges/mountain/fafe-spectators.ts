import { BufferGeometry, type Camera, Frustum, Matrix4, MathUtils, Sphere, Float32BufferAttribute, Mesh, MeshBasicMaterial, OrthographicCamera, type Scene } from 'three';
import { mulberry32 } from '../../../models/utils';
import type { CrowdSound } from '../../audio/rally-crowd';
import { civilians } from '../../game/anime-player/cast';
import { CheerBatches, type Fan, type Gesture, type loadCheers } from './fafe-cheers';
import { TERRAIN_STEP } from '../../places/real-road/road-mesh';
import type { MountainRoute } from './campos-route';
import { FAFE_VERGE } from './fafe-contact';

const range = 145;
const bankRows = [[7.05, 58, 63], [8.3, 49, 57], [9.56, 40, 52],
  [10.84, 30, 45], [12.12, 22, 33], [13.4, 12, 25]];
const roadRows = [[7.05, 39, 39], [8.3, 21, 24]];
const gestures: Gesture[] = ['pump', 'clap', 'left', 'alternate', 'right', 'pump', 'flag', 'clap', 'alternate', 'pump'];

export function spectatorZones(route: MountainRoute) {
  const stage = route.stage!;
  return [0, stage.vila[1], stage.pereira, ...stage.confurco, stage.jump, route.course.length];
}

type Floor = (x: number, z: number) => number;

function terrainFloor(route: MountainRoute): Floor {
  const step = TERRAIN_STEP, heights = new Map<number, number>();
  function height(x: number, z: number) {
    const key = x * 65536 + z;
    const cached = heights.get(key);
    if (cached !== undefined) return cached;
    const y = route.terrainHeight(x, z);
    heights.set(key, y);
    return y;
  }
  return (x, z) => {
    const x0 = Math.floor(x / step) * step, z0 = Math.floor(z / step) * step;
    const u = (x - x0) / step, v = (z - z0) / step;
    const b = height(x0 + step, z0), c = height(x0, z0 + step);
    if (u + v <= 1) return (1 - u - v) * height(x0, z0) + b * u + c * v;
    return (u + v - 1) * height(x0 + step, z0 + step) + b * (1 - v) + c * (1 - u);
  };
}

function placeFans(route: MountainRoute, ground: Floor) {
  const fans: Fan[] = [], cells = new Map<number, Fan[]>();
  const random = mulberry32(1251);
  const { sections, stage } = route, finish = sections.at(-1)!.meters;
  function occupied(x: number, z: number, key: number) {
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const others = cells.get(key + dx * 65536 + dz);
      if (others?.some(f => (f.x-x)**2 + (f.z-z)**2 < .84**2)) return true;
    }
    return false;
  }
  for (const center of spectatorZones(route)) {
    const bank = center === stage!.jump;
    for (const side of [-1,1]) for (const [depth, before, after] of bank ? bankRows : roadRows) {
      const end = Math.min(finish - 1, center + after - random()*4);
      let last = -1, i = 1;
      let m = Math.max(1, center - before) + random()*3;
      while (m < end) {
        while (sections[i+1].meters < m) i++;
        const a = sections[i], b = sections[i+1];
        const u = (m - a.meters) / (b.meters - a.meters);
        m += (bank ? .9 : 1.02) + random()*.28;
        if (random() < (bank ? .055 : .12)) m += 1.5*random() + .7;
        const drift = depth > 7 ? .28 * Math.sin(a.meters*.21 + depth + side) : 0;
        const d = side * (depth + drift + (random() - .5)*.52);
        const pole = Math.round(a.meters / 24)*24;
        if (Math.abs(a.meters - pole) < 2 && Math.abs(Math.abs(d) - 9.8) < .52) continue;
        const tx = MathUtils.lerp(a.tx, b.tx, u), tz = MathUtils.lerp(a.tz, b.tz, u);
        const x = MathUtils.lerp(a.p.x, b.p.x, u) + tz*d;
        const z = MathUtils.lerp(a.p.z, b.p.z, u) - tx*d;
        const key = Math.floor(x)*65536 + Math.floor(z);
        if (occupied(x, z, key) || route.sample(x,z).offset < a.radius + FAFE_VERGE + .84) continue;
        const y = ground(x,z);
        if (Math.abs(y - a.p.y) > (bank ? 4.8 : 2.3)) continue;
        let id = Math.floor(random() * civilians.length);
        if (id === last) id = (id + 5) % civilians.length;
        last = id;
        const gesture = gestures[Math.floor(random()*gestures.length)];
        const yaw = Math.atan2(tx,tz) - side*Math.PI/2 + (random() - .5)*.28;
        const cadence = (gesture === 'clap' ? 11 : 5) + random()*3.7;
        const leap = gesture !== 'clap' && random() < (bank ? .64 : .32) ? .1 + random()*.14 : 0;
        const fan = { id, x, y, z, yaw, bank, gesture, cadence, leap, phase: random()*Math.PI*2 };
        fans.push(fan);
        const cell = cells.get(key);
        if (cell) cell.push(fan);
        else cells.set(key, [fan]);
      }
    }
  }
  return fans;
}

const shade = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false });

function contact(ground: Floor, fans: Fan[]) {
  const vertices: number[] = [], colors: number[] = [], indices: number[] = [];
  for (const fan of fans) {
    const start = vertices.length / 3;
    vertices.push(fan.x,fan.y+.044,fan.z);
    colors.push(.012,.016,.025,.65);
    for (let i=0; i<8; i++) {
      const x = fan.x + .56 * Math.cos(i*Math.PI/4), z = fan.z + .46 * Math.sin(i*Math.PI/4);
      vertices.push(x,ground(x,z)+.044,z);
      colors.push(.012,.016,.025,0);
      indices.push(start,start+1+(i+1)%8,start+1+i);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices,3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors,4));
  geometry.setIndex(indices);
  return new Mesh(geometry,shade);
}

export class RallySpectators {
  private readonly batches: CheerBatches;
  private readonly view = new Frustum();
  private readonly clip = new Matrix4();
  private readonly bounds = new Sphere(undefined, 2.4);
  private route?: MountainRoute;
  private fans: Fan[] = [];
  private shadows?: Mesh;
  private interval = 0;
  readonly sound: CrowdSound = { level: 0, pan: 0, reaction: 0 };

  constructor(asset: Awaited<ReturnType<typeof loadCheers>>) {
    this.batches = new CheerBatches(asset);
  }

  attach(scene: Scene, route: MountainRoute) {
    if (this.route !== route) {
      const ground = terrainFloor(route);
      this.fans = placeFans(route, ground);
      this.shadows?.removeFromParent();
      this.shadows?.geometry.dispose();
      this.shadows = contact(ground, this.fans);
      this.route = route;
    }
    scene.add(...this.batches.meshes, this.shadows!);
    this.interval = this.sound.reaction = 0;
    this.update(0, ...route.course.start);
  }

  detach() {
    for (const mesh of this.batches.meshes) mesh.removeFromParent();
    this.shadows?.removeFromParent();
    this.sound.level = this.sound.pan = this.sound.reaction = 0;
  }

  update(dt: number, x: number, z: number, camera?: Camera, airborne = false, heading = 0) {
    const scene = this.batches.near.parent;
    if (!scene) return;
    this.interval += dt;
    if (dt && this.interval < 1 / 30) return;
    if (camera) {
      camera.updateMatrixWorld();
      this.clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      this.view.setFromProjectionMatrix(this.clip);
      for (const plane of this.view.planes) plane.constant += plane.normal.dot(scene.position);
    }
    const road = this.route!.sample(x,z);
    const jump = Math.abs(road.along - this.route!.stage!.jump);
    const launch = jump < 65 && airborne;
    const { sound } = this;
    const sin = Math.sin(heading), cos = Math.cos(heading);
    let pressure = 0, balance = 0;
    sound.reaction = MathUtils.damp(sound.reaction, launch ? 1 : 0, launch ? 13 : 3, this.interval);
    this.batches.begin(x, road.height, z, camera instanceof OrthographicCamera);
    for (const fan of this.fans) {
      const dx = fan.x - x, dz = fan.z - z;
      const distanceSq = dx*dx + dz*dz;
      if (distanceSq > range**2) continue;
      if (distanceSq < 95**2) {
        const weight = (1 - distanceSq / 95**2)**2 / (1 + distanceSq / 480);
        pressure += weight;
        balance += weight * (sin*dz - cos*dx) / Math.sqrt(distanceSq + 1);
      }
      this.bounds.center.set(fan.x, fan.y + 1.2, fan.z);
      if (camera && !this.view.intersectsSphere(this.bounds)) continue;
      const energy = 1 - MathUtils.smoothstep(distanceSq, 14**2, 68**2);
      this.batches.add(fan, distanceSq, energy, fan.bank ? sound.reaction : 0, this.interval);
    }
    sound.level = 1 - Math.exp(-pressure / 128);
    sound.pan = pressure ? .72 * balance / pressure : 0;
    this.batches.finish();
    this.shadows!.visible = this.batches.near.visible || this.batches.far.visible;
    this.interval = 0;
  }
}
