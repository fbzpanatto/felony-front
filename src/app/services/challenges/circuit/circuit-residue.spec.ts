import * as T from 'three';
import { CONFIG } from '../../../models/constants';
import { Vehicle } from '../../../models/vehicle';
import { TyreContact } from '../tyre-contact';
import { TyreResidue } from '../tyre-grip';
import { CircuitImprints } from './circuit-imprints';
import { Ground } from './circuit-pack';
import { CircuitTread } from './circuit-tread';

const dt = CONFIG.FIXED_DT;
const pavement = { height: (x: number, z: number) => 1200 + x * .08 - z * .12 };

function mount(type: 'bavarian' | 'superbike', material: (x: number, z: number) => Ground) {
  const car = new Vehicle('player', type, 0xffffff);
  car.angle = 0;
  car.pos.set(0, 0);
  const contact = new TyreContact(car, (x, z) => ({
    height: 0, rise: 0, stripe: -1, finish: material(x, z),
  }));
  function at(z: number) {
    car.pos.y = z;
    contact.step(dt);
  }
  return { car, contact, at };
}

describe('Interlagos tread contamination', () => {
  for (const [finish, metres, name] of [[Ground.Grass, 12, 'grass'], [Ground.Soil, 18, 'soil']] as const) {
    it(`cleans ${name} by distance at different speeds and in reverse`, () => {
      for (const step of [.1, .5, -1]) {
        let ground: Ground = finish;
        const { contact, at } = mount('bavarian', () => ground);
        const tread = contact.wheels[0].residue;
        for (let z = 0; z <= 3; z++) at(z);
        const dirty = tread.grip;
        expect(dirty).toBeLessThan(.8);
        ground = Ground.Asphalt;
        for (let i = 0; i < 180; i++) at(3);
        expect(tread.grip).toBe(dirty);
        const n = Math.round(metres / Math.abs(step));
        for (let i = 1; i <= n; i++) {
          at(3 + step * i);
          expect(tread.grip).toBeCloseTo(dirty + (1 - dirty) * i / n, 6);
        }
        expect(tread.grass + tread.soil).toBe(0);
      }
    });
  }

  it('keeps a brief mixed excursion lighter than full coverage and ignores teleports', () => {
    const tread = new TyreResidue();
    tread.roll(.6, Ground.Grass);
    tread.roll(.5, Ground.Soil);
    expect(tread.grass).toBeCloseTo(.2);
    expect(tread.soil).toBeCloseTo(.2);
    tread.roll(50, Ground.Asphalt);
    expect(tread.grass + tread.soil).toBeCloseTo(.4);
    for (let i = 0; i < 6; i++) tread.roll(1, Ground.Paved);
    expect(tread.grip).toBe(1);
  });

  it('reduces real braking with just two dirty tyres after the loose surface response settles', () => {
    function brake(dirty: boolean) {
      let loose = dirty;
      const { car, contact, at } = mount('bavarian', x => loose && x > 0 ? Ground.Soil : Ground.Asphalt);
      for (let i = 0; i <= 12; i++) at(i * .25);
      loose = false;
      for (let i = 0; i < 60; i++) at(4);
      expect(contact.wheels.filter(w => w.grip < .99).length).toBe(dirty ? 2 : 0);
      expect(contact.drag).toBeCloseTo(0, 6);
      car.speed = 24;
      car.vel.set(0, 24);
      const controls = { throttle: 0, brake: 1, handbrake: false, steer: 0 };
      for (let i = 0; i < 20; i++) {
        contact.step(dt);
        car.step(dt, controls, true, contact.grade, { road: contact });
      }
      return car.speed;
    }
    expect(brake(true)).toBeGreaterThan(brake(false));
  });

  it('prints only the affected side on banked asphalt and fades with remaining coverage', () => {
    let ground = Ground.Grass;
    const { contact, at } = mount('bavarian', x => x > 0 ? ground : Ground.Asphalt);
    const marks = new CircuitImprints();
    const geometry = marks.mesh.geometry;
    const draw = (z: number) => {
      at(z);
      marks.step(dt, contact.wheels, pavement);
    };
    for (let i = 0; i <= 6; i++) draw(i / 2);
    let z = 3;
    for (const surface of [Ground.Paint, Ground.Kerb, Ground.Runoff]) {
      ground = surface;
      z += .5;
      draw(z);
    }
    expect(marks.mesh.visible).toBeFalse();
    ground = Ground.Asphalt;
    for (let i = 0; i < 10; i++) draw(5 + i * .5);
    expect(geometry.drawRange.count).toBe(9 * 2 * 6);
    const position = geometry.getAttribute('position'), tread = geometry.getAttribute('tread');
    for (let i = 0; i < 9 * 2 * 4; i++) {
      const x = position.getX(i), z = position.getZ(i);
      expect(x).toBeGreaterThan(0);
      expect(position.getY(i)).toBeCloseTo(pavement.height(x, z) + .008, 3);
      expect(tread.getW(i)).toBe(0);
      if (i >= 8) expect(tread.getZ(i)).toBeLessThan(tread.getZ(i - 8));
    }
    for (let i = 10; i <= 24; i++) draw(5 + i * .5);
    const count = geometry.drawRange.count;
    draw(18);
    expect(geometry.drawRange.count).toBe(count);
    expect(contact.driveGrip).toBeCloseTo(1, 6);
    marks.step(20, contact.wheels, pavement);
    expect(marks.mesh.visible).toBeFalse();
    marks.reset();
    expect(geometry.drawRange.count).toBe(0);
  });

  it('attaches to the dirty bike wheel without modifying the shared tyre or leaking into a restart', () => {
    const { car, contact, at } = mount('superbike', (_, z) => z > 0 ? Ground.Soil : Ground.Asphalt);
    const tread = new CircuitTread();
    const geometry = new T.CylinderGeometry(1, 1, 1, 16).rotateZ(Math.PI / 2);
    const material = new T.MeshBasicMaterial();
    car.wheels = contact.wheels.map(() => new T.Mesh(geometry, material));
    at(0);
    at(.3);
    tread.draw(car, contact);
    const [front, rear] = car.wheels;
    const film = front.children[0] as T.Mesh;
    expect(film.parent).toBe(front);
    expect(rear.children.length).toBe(0);
    expect(front.material).toBe(rear.material);
    expect(front.geometry).toBe(rear.geometry);
    expect(film.castShadow).toBeFalse();
    tread.reset();
    expect(film.parent).toBeNull();
    tread.draw(car, contact);
    expect(front.children[0]).toBe(film);
    geometry.dispose();
    material.dispose();
  });
});
