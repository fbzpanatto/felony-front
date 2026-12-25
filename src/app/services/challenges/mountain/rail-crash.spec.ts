import * as THREE from 'three';
import fafe from '../../../../../public/assets/places/fafe/v1/survey.json';
import pack from '../../../../../public/assets/places/haruna/v1/survey.json';
import { CONFIG } from '../../../models/constants';
import { Vehicle } from '../../../models/vehicle';
import { DriftRun, encodeKeys } from '../drift-run';
import { mountainRoute } from './campos-route';
import { installTrack } from './mountain-tracks';
import { RailDamage } from './rail-damage';
import { ValleyFall } from './valley-fall';

installTrack('haruna', pack);
installTrack('fafe', fafe);

describe('Serra rail', () => {
  const route = mountainRoute('haruna', 'down');

  function edges() {
    const found: { valley: Edge[]; bank: Edge[] } = { valley: [], bank: [] };
    for (let i = 40; i < route.sections.length - 40; i += 10) for (const side of [-1, 1]) {
      const { p, tx, tz, radius } = route.sections[i];
      const out = { x: tz * side, z: -tx * side }, edge = radius + route.vergeWidth;
      const height = (d: number) => route.terrainHeight(p.x + out.x * (edge + d), p.z + out.z * (edge + d)) - p.y;
      const heights = [2, 5, 8, 12, 16].map(height);
      const entry = { p, out, radius };
      if (heights[0] < .3 && Math.min(...heights) < -7) found.valley.push(entry);
      else if (heights[2] > 1.5 && Math.min(...heights) > -1) found.bank.push(entry);
    }
    return found;
  }
  type Edge = { p: { x: number; z: number; y: number }; out: { x: number; z: number }; radius: number };

  function hit({ p, out, radius }: Edge, speed: number, tail = false): boolean {
    const car = new Vehicle('player', 'bavarian', 0);
    car.angle = Math.atan2(out.x, out.z) + (tail ? Math.PI : 0);
    car.roadY = p.y;
    car.pos.set(p.x + out.x * (radius + 2), p.z + out.z * (radius + 2));
    car.vel.set(out.x * speed, out.z * speed);
    const impact = route.collide(car, p.x, p.z, car.angle);
    expect(impact).toBeGreaterThan(speed * .8);
    return route.breaksRail!(car, impact);
  }

  const { valley, bank } = edges();

  it('breaks on a hard hit over the valley and holds against a bank or a soft touch', () => {
    expect(valley.length).toBeGreaterThan(20);
    expect(bank.length).toBeGreaterThan(20);
    const broken = valley.filter(edge => hit(edge, 17)).length;
    expect(broken / valley.length).toBeGreaterThan(.8);
    expect(valley.some(edge => hit(edge, 9))).toBeFalse();
    expect(bank.some(edge => hit(edge, 25))).toBeFalse();
  });

  it('only dents under a tail slap that would break it nose first', () => {
    const edge = valley.find(e => hit(e, 13))!;
    expect(hit(edge, 13, true)).toBeFalse();
  });

  it('ends the run through the rail without a rank, the same way on every replay', () => {
    const spec = CONFIG.VEHICLES['bavarian'];
    const drive = () => {
      const run = new DriftRun(route, 'bavarian', spec, { linearity: 0, saturation: 100 });
      const gas = encodeKeys({ KeyW: true });
      while (!run.attempt.result && run.ticks < 12_000) run.tick(gas);
      return run;
    };
    const run = drive();
    expect(run.attempt.result?.reason).toBeTruthy();
    expect(run.ticks).toBe(drive().ticks);
  });

  it('never opens on the rally stage', () => {
    expect(mountainRoute('fafe', 'down').breaksRail).toBeUndefined();
  });

  it('rolls the car down the valley and lets it settle on the ground', () => {
    const { p, out, radius } = valley.find(e => hit(e, 17))!;
    const car = new Vehicle('player', 'bavarian', 0);
    car.angle = Math.atan2(out.x, out.z);
    car.roadY = p.y;
    car.pos.set(p.x + out.x * radius, p.z + out.z * radius);
    const site = { x: car.pos.x, y: p.y, z: car.pos.y, outX: out.x, outZ: out.z };
    const fall = new ValleyFall(car, { x: out.x * 20, z: out.z * 20 }, site, (x, z) => route.terrainHeight(x, z));
    const mesh = new THREE.Object3D();
    let frames = 0;
    while (!fall.over && frames++ < 600) {
      fall.advance(1 / 60);
      fall.place(mesh);
      expect(Number.isFinite(mesh.position.y + mesh.quaternion.w)).toBeTrue();
      expect(fall.y).toBeGreaterThan(route.terrainHeight(fall.x, fall.z) - car.spec.hgt);
    }
    expect(fall.over).toBeTrue();
    expect(fall.y).toBeLessThan(p.y - 4);
    expect(Math.hypot(fall.x - site.x, fall.z - site.z)).toBeGreaterThan(8);
  });

  /** Forty metres of straight beam along z, one metre per span; spans share no vertices, as in the game. */
  function rail() {
    const positions: number[] = [], uv: number[] = [], index: number[] = [];
    for (let i = 0; i < 40; i++) {
      for (const z of [i, i + 1]) {
        positions.push(5, .55, z, 5, .95, z);
        uv.push(z / 4, 0, z / 4, 1);
      }
      const k = 4 * i;
      index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
    const geometry = new THREE.BufferGeometry().setIndex(index);
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const beam = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial()), root = new THREE.Group(), scene = new THREE.Scene();
    beam.name = 'W-beam';
    const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 1);
    posts.name = 'guard-post';
    posts.setMatrixAt(0, new THREE.Matrix4().makeTranslation(5, 0, 20));
    scene.add(root.add(beam, posts));
    const position = geometry.getAttribute('position') as THREE.BufferAttribute, triangles = geometry.getIndex()!;
    return { root, scene, position, triangles, posts, damage: new RailDamage(), site: { x: 5, y: 0, z: 20, outX: 1, outZ: 0 } };
  }
  /** Last vertex of the span before the hit and first of the span after it: the same point until the beam parts. */
  const JOINT = [78, 80];

  it('opens the beam at the hit and puts the cached tile back as it was', () => {
    const { root, scene, position, triangles, posts, damage, site } = rail();
    const before = [position, triangles, posts.instanceMatrix].map(({ array }) => array.slice());
    expect(damage.hit(root, site, .5)).toBeUndefined();
    expect(position.getX(JOINT[0])).toBeGreaterThan(5.25);
    expect(position.getX(0)).toBe(5);
    const piece = damage.hit(root, site, 1.5, 'open')!;
    expect(piece.geometry.getAttribute('position').count).toBeGreaterThan(12);
    expect(piece.parent).toBe(scene);
    damage.restore();
    expect([position, triangles, posts.instanceMatrix].map(({ array }) => array.slice())).toEqual(before);
    expect(piece.parent).toBeNull();
  });

  it('creases the beam under a dragging body without digging deeper on the same spot', () => {
    const { root, position, posts, damage, site } = rail();
    damage.hit(root, site, .2, 'crease');
    const bent = position.array.slice(), leaning = posts.instanceMatrix.array.slice();
    expect(position.getX(JOINT[0])).toBeGreaterThan(5.1);
    expect(leaning[5]).toBeLessThan(.999);
    for (let i = 0; i < 20; i++) damage.hit(root, site, .2, 'crease');
    bent.forEach((value, i) => expect(position.array[i]).toBeCloseTo(value, 5));
    leaning.forEach((value, i) => expect(posts.instanceMatrix.array[i]).toBeCloseTo(value, 5));
  });

  it('parts the beam on a hard hit that still holds the car', () => {
    const { root, position, damage, site } = rail();
    const gap = () => Math.hypot(...[0, 1, 2].map(k => position.getComponent(JOINT[0], k) - position.getComponent(JOINT[1], k)));
    damage.hit(root, site, .6, 'dent');
    expect(gap()).toBeLessThan(1e-5);
    damage.hit(root, site, .6, 'tear');
    const open = gap();
    expect(open).toBeGreaterThan(.8);
    damage.hit(root, { ...site, z: 21 }, .6, 'tear');
    expect(gap()).toBeCloseTo(open, 1);
  });
});
