import * as THREE from 'three';
import { CONFIG } from '../../../models/constants';
import { escalationFor } from '../../../models/escalation';
import { Vehicle } from '../../../models/vehicle';
import type { PoliceContext } from '../model';
import { StreetHeli } from './street-heli';
import { StreetSense, type SenseCity } from './street-sense';

const DT = 1 / 30;
const box = new THREE.BoxGeometry();
const material = new THREE.MeshBasicMaterial();
const graphics = {
  geo: { box, plane: new THREE.PlaneGeometry() },
  mat: { dark: material, metal: material, neonRed: material },
  tex: { glow: new THREE.Texture() },
} as unknown as ConstructorParameters<typeof StreetHeli>[0];
const flat = { y: 0, grass: false, finish: 'asphalt' } as ReturnType<SenseCity['wheelSurface']>;
const openCity: SenseCity = { isOnRoad: () => true, collideBuildings: () => null, wheelSurface: () => flat };

function setup(heat = 5, model?: Promise<THREE.Group | null>) {
  const scene = new THREE.Scene();
  const heli = new StreetHeli(graphics, openCity, scene, () => 0, model);
  const sense = new StreetSense(openCity);
  const player = new Vehicle('player', 'sedan', 0);
  const ctx: PoliceContext = { player, heat, time: 0, playerBaseTop: 40 };
  sense.report(0, 0);
  return { scene, heli, sense, player, ctx };
}

function run(s: ReturnType<typeof setup>, seconds: number, wave = 1): void {
  const esc = escalationFor(wave);
  for (let t = 0; t < seconds; t += DT) {
    s.ctx.time += DT;
    s.heli.tick(DT, s.ctx, s.ctx.heat, s.sense, esc);
  }
}

describe('street helicopter', () => {
  it('stays grounded below its heat', () => {
    const s = setup(escalationFor(1).heliHeat - 1);
    run(s, 5);
    expect(s.heli.pos).toBeNull();
  });

  it('flies in from a distance, locks on and keeps the trail warm', () => {
    const s = setup();
    run(s, DT);
    expect(s.heli.pos!.length()).toBeCloseTo(CONFIG.HELI_SPAWN_DIST, 0);
    run(s, 6);
    expect(s.heli.hasLock()).toBeTrue();
    expect(s.sense.anchorAge).toBe(0);
  });

  it('gives up after the player hides for the lose time, then waits out its cooldown', () => {
    const s = setup();
    run(s, 6);
    s.ctx.hidden = true;
    run(s, escalationFor(1).heliLose + 0.5);
    expect(s.heli.pos).toBeNull();
    expect(s.scene.children.length).toBe(0);
    s.ctx.hidden = false;
    s.sense.report(0, 0);
    run(s, CONFIG.HELI_RETURN_CD - 2);
    expect(s.heli.pos).toBeNull();
  });

  it('leaves when its air time runs out even with a lock', () => {
    const s = setup();
    run(s, CONFIG.HELI_AIR_TIME + 1);
    expect(s.heli.pos).toBeNull();
  });

  it('attaches the cached model only to the active helicopter and spins both rotors', async () => {
    const template = new THREE.Group();
    const mainRotor = new THREE.Object3D();
    const tailRotor = new THREE.Object3D();
    mainRotor.name = 'MainRotor';
    tailRotor.name = 'TailRotor';
    template.add(mainRotor, tailRotor);
    const model = Promise.resolve(template);
    const s = setup(5, model);
    run(s, DT);
    const original = s.scene.children.find(child => child instanceof THREE.Group)!;
    s.heli.reset();
    run(s, DT);
    await model;

    expect(original.getObjectByName('MainRotor')).toBeUndefined();
    const main = s.scene.getObjectByName('MainRotor')!;
    const tail = s.scene.getObjectByName('TailRotor')!;
    const mainAngle = main.rotation.y;
    const tailAngle = tail.rotation.x;
    run(s, DT);
    expect(main.rotation.y).toBeGreaterThan(mainAngle);
    expect(tail.rotation.x).toBeGreaterThan(tailAngle);
    expect(mainRotor.rotation.y).toBe(0);
    expect(tailRotor.rotation.x).toBe(0);
  });

  it('flies over high ground instead of inside it', () => {
    const high = { y: 1040, absoluteY: true, grass: false, finish: 'asphalt' } as ReturnType<SenseCity['wheelSurface']>;
    const serra: SenseCity = { ...openCity, wheelSurface: () => high };
    const scene = new THREE.Scene();
    const heli = new StreetHeli(graphics, serra, scene, () => 0);
    const sense = new StreetSense(serra);
    const player = new Vehicle('player', 'sedan', 0);
    sense.report(0, 0);
    heli.tick(DT, { player, heat: 5, time: 0, playerBaseTop: 40 }, 5, sense, escalationFor(1));
    const group = scene.children.find(child => child instanceof THREE.Group)!;

    expect(group.position.y).toBeCloseTo(high.y + CONFIG.HELI_HEIGHT, 3);
  });
});
