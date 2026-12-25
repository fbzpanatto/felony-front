import { gutterHeight } from '../../graphics/gutter-height';
import { Group, Mesh, MeshStandardMaterial } from 'three';
import { GUTTER, GutterContact, type GutterHit } from '../../../models/gutter';
import { Vehicle } from '../../../models/vehicle';
import { realRoad, RAIL_OFFSET } from '../real-road/real-road';
import { defaultTerrain } from '../../terrain-physics';
import { pavement, pavementSteps, pavementTones } from '../real-road/road-mesh';
import { TownDeck } from './town-deck';

describe('Campos gutter contact', () => {
  const road = realRoad({
    gutters: true, points: [[0,0],[0,50],[0,100],[0,150]], heights: [0,0,0,0], stations: [0,50,100,150],
    sections: [{fromIndex: 0, lanes: 2, travelLanes: 1, structure: 'road'},
      {fromIndex: 2, lanes: 2, travelLanes: 1, structure: 'bridge'}],
    bendAxis: [[0,0],[0,150]], origin: {x:0,z:0}, heightAt: () => 0,
    kilometerMarks: [[0,0],[150,1]], altitude: y => y,
  });
  const edge = road.sections[1].radius;
  const dt = 1/60;
  const idle = { throttle: 0, brake: 0, steer: 0, handbrake: false };

  function player() {
    const car = new Vehicle('player','sedan',0xffffff,{});
    car.mesh = new Group();
    car.body = new Group();
    car.mesh.add(car.body);
    for (const x of [-.85,.85]) for (const z of [-1.4,1.4]) {
      const wheel = new Mesh();
      wheel.position.set(x,.34,z);
      car.body.add(wheel);
      car.wheels.push(wheel);
    }
    car.rigSuspension();
    car.pos.set(edge-.85+.35,25);
    road.support(car);
    car.groundAt = x => x > edge ? .16 : 0;
    return car;
  }

  it('separates the actual raised pedestrian strip from asphalt and adjoining grass', () => {
    const steps = pavementSteps(road, [1], undefined, { laneWidth: () => 3, walkWidth: () => 1.5 });
    let current = steps.next();
    while (!current.done) current = steps.next();
    const deck = new TownDeck();
    Array.from(deck.addSurface(current.value.geometry,pavementTones.asphalt));
    const z = (road.sections[1].p.z + road.sections[2].p.z)/2;
    for (const side of [-1,1]) {
      const x = side*(edge + RAIL_OFFSET + .6);
      expect(deck.pavementY(x,z)).toBe(-Infinity);
      expect(deck.pavementY(x,z,Infinity,true)).toBeGreaterThan(.1);
      expect(deck.pavementY(x + side*2,z,Infinity,true)).toBe(-Infinity);
    }
  });

  it('distinguishes asphalt, bare shoulders and grass on a road embankment', () => {
    const at = (x: number) => defaultTerrain.roadside(road,road.surfaceSample(x,25),x,25);
    expect(at(0)).toBe('asphalt');
    expect(at(edge+.35)).toBe('soil');
    expect(at(edge+15)).toBe('grass');
  });

  it('uses the rendered profile on both sides and leaves bridges flat', () => {
    expect(RAIL_OFFSET - 2*GUTTER.ramp).toBeGreaterThan(.2);
    const mesh = pavement(road,[1]);
    const pos = mesh.geometry.getAttribute('position');
    const deck = new TownDeck();
    const [a,b] = road.sections.slice(1,3);
    deck.add(a,b);
    for (const side of [-1,1]) {
      const hit: GutterHit = { offset: -Infinity, nx: 0, nz: 0 };
      const x = side*(edge+.35);
      deck.height(x,(a.p.z+b.p.z)/2,RAIL_OFFSET,hit);
      expect(hit.offset).toBeCloseTo(.35);
      expect(hit.nx).toBeCloseTo(side);
      const low = Array.from({length: pos.count}, (_,i) => i).some(i =>
        Math.abs(pos.getX(i)-side*(edge+GUTTER.ramp)) < .001 && Math.abs(pos.getY(i)+GUTTER.depth) < .001);
      expect(low).toBeTrue();
      hit.offset = -Infinity;
      road.gutterProbe(x,125,hit);
      expect(hit.offset).toBe(-Infinity);
    }
  });

  it('projects effects down both banks without changing chassis height or wheel travel', () => {
    const car = player();
    const before = [car.roadY, car.roadGrade, ...car.wheels.map(w => w.position.y)];
    for (const side of [-1, 1]) {
      for (const [offset, depth] of [[0,0],[GUTTER.ramp/2,.04],[.35,.08],[GUTTER.width-GUTTER.ramp/2,.04],[.75,0]]) {
        const x = side * (edge + offset);
        expect(gutterHeight(982, x, 25, car.gutterProbe)).toBeCloseTo(982 - depth, 6);
        expect(gutterHeight(982, x, 125, car.gutterProbe)).toBe(982);
      }
    }
    expect([car.roadY, car.roadGrade, ...car.wheels.map(w => w.position.y)]).toEqual(before);
  });

  it('lets one side fall under gravity, settle below the road and climb out', () => {
    const car = player();
    const mat = new MeshStandardMaterial();
    car.step(dt,idle,true);
    expect(car.gutter!.drops[2]).toBeCloseTo(.5*9.81*dt*dt,5);
    expect(car.gutter!.grip).toBeLessThan(1);
    let landed = false;
    for (let i = 0; i < 30; i++) {
      car.step(dt,idle,true);
      car.syncMesh(mat,mat,dt);
      landed ||= car.gutter!.impact > 0;
    }
    expect(landed).toBeTrue();
    expect(car.wheels[0].position.y).toBeCloseTo(.34);
    expect(car.wheels[2].position.y).toBeCloseTo(.26);
    expect(car.chassisPivot!.rotation.z).toBeLessThan(0);
    car.pos.x = 0;
    car.step(dt,idle,true);
    expect(car.gutter!.drops[2]).toBe(0);
    expect(car.gutter!.impact).toBeGreaterThan(0);
    expect(car.gutter!.grip).toBeLessThan(1);
    car.step(dt,idle,true);
    expect(car.gutter!.grip).toBe(1);
    car.clearSupport();
    expect(car.gutterProbe).toBeUndefined();
  });

  it('unloads a fast crossing and resists a slide on the outer bank', () => {
    const car = player();
    car.speed = 25;
    car.vel.set(1.5,25);
    car.step(dt,idle,true);
    expect(car.gutter!.grip).toBeCloseTo(.5);
    expect(car.gutter!.lateral).toBe(0);
    expect(car.gutter!.drops[2]).toBeLessThan(.01);
    car.pos.x = edge-.85+.47;
    car.vel.set(0,25);
    for (let i=0; i<12; i++) car.step(dt,idle,true);
    expect(car.gutter!.lateral).toBeLessThan(0);
    expect(car.vel.x).toBeLessThan(0);
  });

  it('pushes toward the channel from either bank without steering on the flat bottom', () => {
    const car = player();
    for (const offset of [.2,.35,.5]) {
      car.pos.x = edge-.85+offset;
      for (let i=0; i<20; i++) car.step(dt,idle,true);
      expect(Math.sign(car.gutter!.lateral)).toBe(Math.sign(.35-offset));
    }
  });

  it('holds a slide on the inside of the bend and lets the tail go on the outside', () => {
    const slide = (lateral: number) => {
      const car = player(), gutter = new GutterContact();
      car.step(dt,idle,true);
      const { corners, wheels } = car.suspension!;
      car.pos.x = edge-.85+.2;
      car.speed = 21;
      car.vel.set(lateral,20);
      car.lateral = lateral;
      let force = 0, grip = 1;
      for (let i=0; i<12; i++) {
        gutter.step(car,corners,road.gutterProbe,dt);
        force = Math.max(force,Math.abs(gutter.lateral));
        grip = Math.min(grip,gutter.grip);
      }
      return { force, grip, drop: gutter.drops[2], steady: wheels.some(wheel => wheel.steady) };
    };
    const outside = slide(6), inside = slide(-6);
    expect([outside.force,outside.grip,outside.steady]).toEqual([0,1,true]);
    expect(outside.drop).toBeGreaterThan(.01);
    expect(inside.force).toBeGreaterThan(0);
    expect(inside.grip).toBeLessThan(1);
    expect(inside.steady).toBeFalse();
  });
});
