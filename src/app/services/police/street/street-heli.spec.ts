import { lightSurfaceY } from '../../places/campos-town/town-light-surface';
import * as THREE from 'three';
import { CONFIG } from '../../../models/constants';
import { escalationFor } from '../../../models/escalation';
import { Vehicle } from '../../../models/vehicle';
import type { PoliceContext } from '../model';
import { CAMPOS_TOP } from '../../../models/world-descriptor';
import { loadTown } from '../../places/campos-town/town-loader';
import { StreetHeli } from './street-heli';
import { Searchlight } from '../../graphics/searchlight';
import { StreetSense, type SenseCity } from './street-sense';

const DT = 1 / 30;
const box = new THREE.BoxGeometry();
const material = new THREE.MeshBasicMaterial();
const graphics = {
  searchlight: new Searchlight(),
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
  it('tracks the moving lamp until the player takes cover or the helicopter leaves', () => {
    const s = setup();
    run(s, 6);
    const lamp = graphics.searchlight.searchLamp.value;
    const spot = s.scene.children.find(child => child instanceof THREE.Mesh) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
    expect(lamp.x).toBe(s.heli.pos!.x);
    expect(lamp.y).toBe(s.heli.altitude!);
    expect(lamp.z).toBe(s.heli.pos!.y);
    expect(lamp.w).toBe(spot.material.opacity);
    expect(graphics.searchlight.searchTint.value).toEqual(spot.material.color);
    s.ctx.hidden = true;
    run(s, DT);
    expect(lamp.w).toBe(0);
    s.ctx.hidden = false;
    run(s, DT);
    expect(lamp.w).toBeGreaterThan(0);
    s.heli.reset();
    expect(lamp.w).toBe(0);
  });

  it('projects the light across both slopes without changing the shared plane', () => {
    const s = setup();
    const level = (x: number, z: number) => 980 + x * .12 - z * .05;
    spyOn(openCity, 'wheelSurface').and.callFake((x,z) => ({ ...flat, absoluteY: true, y: level(x,z) }));
    run(s, 1);
    const spot = s.scene.children.find(child => child instanceof THREE.Mesh) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
    expect(spot.material.stencilWrite).toBeTrue();
    expect(spot.material.stencilFunc).toBe(THREE.EqualStencilFunc);
    expect(spot.material.stencilRef).toBe(0);
    const vertices = spot.geometry.getAttribute('position');
    const uv = spot.geometry.getAttribute('uv');
    expect(vertices.count).toBeGreaterThan(4);
    expect(spot.geometry).not.toBe(graphics.geo['plane']);
    for (let i = 0; i < vertices.count; i++) {
      const x = spot.position.x + vertices.getX(i), z = spot.position.z + vertices.getZ(i);
      expect(spot.position.y + vertices.getY(i)).toBeCloseTo(level(x,z) + .09, 4);
      expect(x - (uv.getX(i) - .5) * 26).toBeCloseTo(s.heli.pos!.x, 4);
      expect(z + (uv.getY(i) - .5) * 26).toBeCloseTo(s.heli.pos!.y, 4);
    }
  });

  it('keeps the projected grid above the uphill curb in Campos', async () => {
    const world = await loadTown();
    let curbs = 0;
    for (let x = 5966; x <= 6004; x += 2) {
      for (let z = -47686; z <= -47662; z += 2) {
        const u = x - CAMPOS_TOP.x, v = z - CAMPOS_TOP.z;
        const gap = world.pack.clearance(u,v);
        if (gap < .7 || gap > 2.1) continue;
        const level = CAMPOS_TOP.y + world.grade.at(u,v);
        expect(lightSurfaceY(world,x,z)!).toBeGreaterThanOrEqual(level + .16);
        curbs++;
      }
    }
    expect(curbs).toBeGreaterThan(0);
  });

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

  it('keeps ground motion, tracks an aerial-only pass and freezes the last sighting on loss', () => {
    const s = setup(), { sense, player, heli, ctx } = s;
    run(s, 6);
    expect(heli.hasLock()).toBeTrue();
    player.onPlaceRoad = true;
    player.roadY = 10;
    player.speed = 25;
    player.vel.set(0, 25);
    player.steer = 0.1;
    sense.observe(player, DT, false);
    const rate = sense.turnRate;
    heli.tick(DT, ctx, 5, sense, escalationFor(1), true);
    expect(sense.turnRate).toBe(rate);
    expect(rate).toBeGreaterThan(0);
    expect(sense.observedVelocity.y).toBe(25);
    player.vel.set(-21, 0);
    player.pos.x = -1;
    player.roadY = 11;
    sense.perceive(DT, [], player, 5, false, false);
    run(s, DT);
    expect(sense.observedVelocity.x).toBe(-21);
    expect(sense.observedY).toBe(11);
    ctx.hidden = true;
    player.pos.x = -2;
    sense.perceive(DT, [], player, 5, false, true);
    run(s, DT);
    expect(heli.hasLock()).toBeFalse();
    expect(sense.anchor.x).toBe(-1);
    expect(sense.anchorAge).toBeGreaterThan(0);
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
