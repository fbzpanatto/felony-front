import { camposStage } from '../../../src/app/services/challenges/mountain/campos-scene';
import { LANE_WIDTH } from '../../../src/app/services/places/real-road/real-road';
import * as THREE from 'three';
import { VEHICLE_SPECS } from '../../../src/app/models/constants';
import { PAINT } from '../../../src/app/models/vehicle-paints';
import { wheelSlotsFor } from '../../../src/app/services/vehicles/factory/wheels';
import { getStylizedRigModule } from '../../../src/app/services/vehicles/stylized/registry';
import type { TownPack, TownTile } from '../../../src/app/services/places/campos-town/town-pack';

declare const vehicleAssets: Record<string, string>;
type Model = 'sedan' | 'bus' | 'interceptor';
const paint = { sedan: PAINT.red, bus: PAINT.blue, interceptor: 0x161b2e };
const lamp = (color: number) => new THREE.MeshBasicMaterial({ color });

async function model(type: Model) {
  const rig = getStylizedRigModule(type)!;

  const spec = VEHICLE_SPECS[type];
  const { root, refs } = rig.build({
    spec, slots: wheelSlotsFor(type, spec), bodyColor: paint[type],
    lamps: { head: new THREE.MeshStandardMaterial({ color: 0xffffdd }), tail: lamp(0xff3030), blinker: lamp(0xffa000) },
    sirens: { sirenR: lamp(0xff2020), sirenB: lamp(0x2080ff) },
  });
  refs.headLamp.visible = refs.tailLamp.visible = refs.reverseLamp.visible = false;
  await rig.ready?.();
  root.traverse(part => { if (part instanceof THREE.Mesh) part.castShadow = true; });
  return root;
}

export async function loadFleet() {
  THREE.DefaultLoadingManager.setURLModifier(url => vehicleAssets[url] ?? url);
  const [sedan, bus, interceptor] = await Promise.all([model('sedan'), model('bus'), model('interceptor')]);
  const width = (root: THREE.Group) => {
    root.updateMatrixWorld(true);
    const bounds = new THREE.Box3();
    root.traverseVisible(part => {
      if (part instanceof THREE.Mesh) bounds.expandByObject(part, true);
    });
    return bounds.max.x - bounds.min.x;
  };
  const widths = { sedan: width(sedan), bus: width(bus), interceptor: width(interceptor) };
  const second = sedan.clone();
  const group = new THREE.Group();
  group.add(sedan, bus, interceptor, second);
  return { group, sedan, bus, interceptor, second, widths };
}

export const streets = [
  { way: 268120288, x: 738, z: -1082, label: 'Residencial' },
  { way: 229073113, x: -1314, z: -2167, label: 'Avenida' },
  { way: 519731145, x: 3834, z: -3268, label: 'Vitor Godinho · mão dupla' },
  { way: 229002381, x: 4061, z: -3624, label: '4 faixas · Damas' },
  { way: 266394049, x: 669, z: -1232, label: '4 faixas · Adhemar' },
];

export function streetSample(pack: TownPack, tiles: readonly TownTile[], index: number) {
  const { way, x, z } = streets[index];
  const rows = tiles.flatMap(tile => tile.roads).filter(row => row[0] === way);
  const distance = (r: typeof rows[number]) => Math.hypot(r[3] / 100 - x, r[5] / 100 - z);
  const row = rows.sort((a, b) => distance(a) - distance(b))[0];
  const tile = tiles.find(t => t.roads.includes(row))!;
  const span = [...pack.spans(tile)].find(s => s.a === row[1] && s.b === row[2])!;
  const yaw = Math.atan2(span.dx, span.dz);
  return { tile, yaw, four: span.road.lanes === 4, radius: span.radius, lane: span.laneWidth, single: span.road.oneWay, name: span.road.name, y: span.y, x: span.x + span.dx / 2, z: span.z + span.dz / 2 };
}

export function mountainSample() {
  const materials: Record<string, THREE.Material> = {};
  for (const name of ['pilotGrass', 'pilotBark', 'pilotLeaf0', 'pilotLeaf1', 'pilotLeaf2', 'pilotLeaf3']) {
    materials[name] = new THREE.MeshStandardMaterial({ vertexColors: true });
  }
  const stage = camposStage('down', false, materials);
  const section = stage.route.sections.find(s => s.meters >= 30)!;
  const { x, y, z } = section.p;
  stage.update(x, z);
  return { x, y, z, yaw: Math.atan2(section.tx, section.tz), name: 'Serra · SP-123', four: false, single: false,
    lane: LANE_WIDTH, radius: section.radius, stage };
}

export function arrange(fleet: Awaited<ReturnType<typeof loadFleet>>, sample: ReturnType<typeof streetSample | typeof mountainSample>,
  ground: THREE.Mesh[], other: 'bus' | 'interceptor') {
  const { yaw, x, z, single, lane } = sample;
  const offset = single ? 0 : lane / 2;
  const forward = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  const right = new THREE.Vector3(-forward.z, 0, forward.x);
  const ray = new THREE.Raycaster(undefined, new THREE.Vector3(0, -1, 0));
  function height(at: THREE.Vector3) {
    if ('stage' in sample) return sample.stage.route.sample(at.x, at.z).height;
    ray.ray.origin.set(at.x, sample.y + 50, at.z);
    return ray.intersectObjects(ground, false)[0].point.y;
  }
  function place(type: Model | 'second', along: number, across: number, reverse: boolean) {
    const vehicle = fleet[type], spec = VEHICLE_SPECS[type === 'second' ? 'sedan' : type];
    const p = vehicle.position.set(x, 0, z).addScaledVector(forward, along).addScaledVector(right, across);
    const axle = spec.len * .32;
    const front = height(p.clone().addScaledVector(forward, axle));
    const back = height(p.clone().addScaledVector(forward, -axle));
    const side = height(p.clone().addScaledVector(right, 1)) - height(p.clone().addScaledVector(right, -1));
    p.y = (front + back) / 2 + .01;
    vehicle.rotation.set(-Math.atan2(front - back, 2 * axle), yaw, -Math.atan2(side, 2), 'YXZ');
    if (reverse) vehicle.rotateY(Math.PI);
  }
  place('sedan', 0, offset, false);
  place(other, single ? 13 : 0, -offset, !single);
  fleet.second.visible = sample.four;
  const third = other === 'bus' ? 'interceptor' : 'bus';
  if (sample.four) {
    place(third, 4, 3 * offset, false);
    place('second', 2, -3 * offset, true);
  } else {
    place(third, single ? 29 : 19, -offset, !single);
  }
  const meters = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' m';
  if (sample.four) return [sample.name, meters(sample.radius * 2) + ' de asfalto',
    '2 faixas por sentido', meters(lane) + ' por faixa'].join('  ·  ');
  const gap = lane - (VEHICLE_SPECS.sedan.wid + VEHICLE_SPECS[other].wid) / 2;
  const visual = lane - (fleet.widths.sedan + fleet.widths[other]) / 2;
  return [sample.name, meters(sample.radius * 2) + ' de asfalto', single ? '1 faixa · em fila'
    : 'Folga lateral · ' + meters(gap) + ' nominal / ' + meters(visual) + ' pelos modelos'].join('  ·  ');
}
