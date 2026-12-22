import * as T from 'three';
import { mountainOrigin } from './campos-data';
import type { MountainRoute } from './campos-route';
import { enamel, Structure } from '../circuit/circuit-structure';

let sites: number[][] = [];
let pending: Promise<void> | undefined;
export function loadWind(): Promise<void> {
  return pending ??= fetch('/assets/places/fafe/v1/wind.json').then(response => {
    if (!response.ok) throw new Error('Fafe wind HTTP ' + response.status);
    return response.json() as Promise<number[][]>;
  }).then(data => { sites = data; }).catch(() => { pending = undefined; });
}

function geometry() {
  const material = enamel();
  const tower = new Structure(), rotor = new Structure();
  const white = 0xf4f3ec, shade = 0xc6d4e2;
  for (let i = 0; i < 10; i++) {
    const a = i * Math.PI / 5, b = (i + 1) * Math.PI / 5;
    const x = Math.cos(a), z = Math.sin(a), u = Math.cos(b), v = Math.sin(b);
    tower.face([2*x,-9,2*z], [2*u,-9,2*v], [u,57,v], [x,57,z], i < 5 ? white : shade);
  }
  tower.box(0,58,-1,3,3.2,6,white);
  rotor.box(0,0,0,2.7,2.7,2.8,white);
  for (let i = 0; i < 3; i++) {
    const angle = i * Math.PI * 2 / 3, s = Math.sin(angle), c = Math.cos(angle);
    const blade = (along: number, across: number): [number, number, number] =>
      [along * s + across * c, along * c - across * s, 0];
    rotor.face(blade(0,-.65),blade(0,.65),blade(6,1.7),blade(6,-.88),shade);
    rotor.face(blade(6,-.88),blade(6,1.7),blade(27,.45),blade(27,-.48),white);
    rotor.face(blade(27,-.48),blade(27,.45),blade(30,.15),blade(30,-.38),0xef3c31);
  }
  return { tower: tower.mesh(material, 'tower').geometry, rotor: rotor.mesh(material, 'rotor').geometry, material };
}

let cached: ReturnType<typeof geometry> | undefined;

export function windFarm(route: MountainRoute) {
  const { tower, rotor, material } = cached ??= geometry();
  const towers = new T.InstancedMesh(tower, material, sites.length);
  const blades = new T.InstancedMesh(rotor, material, sites.length);
  blades.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const root = new T.Group();
  root.name = 'Fafe · Parque eólico';
  root.add(towers, blades);
  const transform = new T.Object3D();
  const hubs = sites.map(([east, north], i) => {
    const x = mountainOrigin.x + east, z = mountainOrigin.z - north;
    const y = route.terrainHeight(x, z);
    const yaw = -1.97 + (i % 5) * .08;
    transform.position.set(x,y,z);
    transform.rotation.set(0,yaw,0,'YXZ');
    transform.updateMatrix();
    towers.setMatrixAt(i, transform.matrix);
    return { x: x + 3.6 * Math.sin(yaw), y: y + 58, z: z + 3.6 * Math.cos(yaw), yaw, phase: i * 2.23 };
  });
  function advance(dt: number) {
    for (let i = 0; i < hubs.length; i++) {
      const hub = hubs[i];
      hub.phase += dt * (.93 + i % 7 * .033);
      transform.position.set(hub.x, hub.y, hub.z);
      transform.rotation.set(0,hub.yaw,hub.phase,'YXZ');
      transform.updateMatrix();
      blades.setMatrixAt(i, transform.matrix);
    }
    blades.instanceMatrix.needsUpdate = true;
  }
  advance(0);
  return { root, advance };
}
