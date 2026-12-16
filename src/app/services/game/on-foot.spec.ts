import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import { GraphicsService } from '../graphics.service';
import { OnFoot } from './on-foot';
import { makePlayerPerson } from './player-model';
import { setStreetDeck, type StreetDeck } from './vehicle-support';
import { Vehicle } from '../../models/vehicle';

describe('street garage interaction', () => {
  it('opens the garage while stopped on the streamed house marker', () => {
    const open = jasmine.createSpy('open garage');
    const x = 420;
    const z = -180;
    const foot = Object.create(OnFoot.prototype) as OnFoot;
    Object.assign(foot, {
      onFoot: false,
      host: { player: { pos: new THREE.Vector2(x, z), roadY: 0, speed: 0 } },
      city: { streetWorld: { services: [{ type: 'home', x, z }] } },
      gameState: { isShopOpen: () => false, nearestWorkshopDist: () => -1 },
      graphics: { setMouseLook: () => undefined },
      waves: { heat: 0 },
      garage: { isGarageManagerModalOpen: { set: open } },
    });

    foot.toggleFoot();

    expect(open).toHaveBeenCalledOnceWith(true);
  });
});

describe('vehicle impacts on foot', () => {
  it('blocks a pedestrian at a rotated car and allows sliding along the side', () => {
    const car = new Vehicle('traffic', 'sedan', 0);
    car.angle = Math.PI / 2;
    const foot = Object.create(OnFoot.prototype) as OnFoot;
    Object.assign(foot, {
      onFoot: true, person: makePlayerPerson(), footVel: new THREE.Vector2(), viaS: -1, streetY: 0,
      host: { state: 'PLAYING' }, impactProtection: 1,
      collisions: { grid: { query: (_x: number, _z: number, visit: (v: Vehicle) => void) => visit(car) } },
    });
    const edge = car.spec.wid / 2 + 0.45;
    foot.person.position.z = edge;
    for (let i = 0; i < 60; i++) {
      foot.footVel.set(1, -4);
      foot.person.position.x += CONFIG.FIXED_DT;
      foot.person.position.z -= 4 * CONFIG.FIXED_DT;
      foot['resolveVehicleContacts']();
    }
    expect(foot.person.position.z).toBeCloseTo(edge);
    expect(foot.person.position.x).toBeCloseTo(1);
    expect(foot.footVel.x).toBeCloseTo(1);
    expect(foot.footVel.y).toBeCloseTo(0);
    car.roadY = 8;
    foot.person.position.z = 0;
    foot['resolveVehicleContacts']();
    expect(foot.person.position.z).toBe(0);
    car.roadY = 0;
    car.isStored = true;
    foot['resolveVehicleContacts']();
    expect(foot.person.position.z).toBe(0);
  });

  it('ignores light contact and charges a moving impact once during the grace period', () => {
    const car = new Vehicle('traffic', 'sedan', 0);
    const foot = Object.create(OnFoot.prototype) as OnFoot;
    Object.assign(foot, {
      onFoot: true, person: makePlayerPerson(), viaS: -1, streetY: 0, footHp: 100, impactProtection: 0, footVel: new THREE.Vector2(),
      host: { state: 'PLAYING' },
      collisions: { grid: { query: (_x: number, _z: number, visit: (v: Vehicle) => void) => visit(car) } },
      graphics: { sparks: () => undefined, addShake: () => undefined },
      audio: { crash: () => undefined }, gameState: { hp: { set: () => undefined } },
    });
    foot.person.position.z = car.halfLen;
    car.vel.set(0, 3);
    foot['resolveVehicleContacts']();
    expect(foot.footHp).toBe(100);
    car.vel.set(0, 10);
    foot['resolveVehicleContacts']();
    const hp = foot.footHp;
    expect(hp).toBeGreaterThan(0);
    expect(hp).toBeLessThan(100);
    foot['resolveVehicleContacts']();
    expect(foot.footHp).toBe(hp);
  });
});

describe('isometric movement on foot', () => {
  for (const [key, x, z] of [
    ['KeyW', 0, 1], ['KeyA', -1, 0], ['KeyS', 0, -1], ['KeyD', 1, 0],
  ] as const) {
    it(`keeps ${key} screen-relative as the character turns`, () => {
      const camera = new THREE.OrthographicCamera();
      camera.position.set(CONFIG.CAM_ISO_OFFSET[0], CONFIG.CAM_ISO_OFFSET[1], CONFIG.CAM_ISO_OFFSET[2]);
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld();
      const graphics = Object.create(GraphicsService.prototype) as GraphicsService;
      Object.assign(graphics, { activeCamera: camera });
      const foot = Object.create(OnFoot.prototype) as OnFoot;
      Object.assign(foot, {
        onFoot: true, person: makePlayerPerson(), footVel: new THREE.Vector2(), graphics,
        host: { keys: { [key]: true }, state: 'PLAYING', distance: 0 },
        city: { collideBuildings: () => false, collideSignals: () => false, isOnRoad: () => true },
        collisions: { grid: { query: () => undefined } }, _camF: new THREE.Vector3(),
        _tmp: new THREE.Vector2(), _n: new THREE.Vector2(), walkPhase: 0, breathPhase: 0,
        groundY: 0, batonProtection: 0, jackingTimer: 0,
      });
      const person = foot.person;
      const dt = CONFIG.FIXED_DT;
      const forward = camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
      const expected = new THREE.Vector3(-forward.z, 0, forward.x).multiplyScalar(x).addScaledVector(forward, z);

      for (let i = 0; i < 90; i++) {
        foot.step(dt);
      }

      expect(person.position.clone().normalize().distanceTo(expected)).toBeLessThan(0.001);
      expect(camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize().distanceTo(forward)).toBeLessThan(0.001);
      expect(new THREE.Vector3(Math.sin(person.rotation.y), 0, Math.cos(person.rotation.y)).distanceTo(expected)).toBeLessThan(0.001);
    });
  }
});

describe('walking on a street bridge deck', () => {
  const DECK_SLOPE = 0.05;
  const DECK_END_X = 12;

  const onDeck: StreetDeck = (x, _z, out) => {
    if (x <= 0 || x > DECK_END_X) return false;
    out.y = DECK_SLOPE * x;
    out.dy = DECK_SLOPE;
    out.tx = 1;
    out.tz = 0;
    return true;
  };

  beforeEach(() => setStreetDeck(onDeck));
  afterEach(() => setStreetDeck(null));

  function walker(onRoad: boolean, player?: Vehicle): OnFoot {
    const graphics = Object.create(GraphicsService.prototype) as GraphicsService;
    Object.assign(graphics, { activeCamera: new THREE.OrthographicCamera() });
    const foot = Object.create(OnFoot.prototype) as OnFoot;
    Object.assign(foot, {
      onFoot: !player, person: makePlayerPerson(), footVel: new THREE.Vector2(), graphics,
      host: { keys: {}, state: 'PLAYING', distance: 0, player },
      city: { collideBuildings: () => false, collideSignals: () => false, isOnRoad: () => onRoad },
      gameState: { toast: () => undefined },
      collisions: { grid: { query: () => undefined } }, _camF: new THREE.Vector3(),
      _tmp: new THREE.Vector2(), _n: new THREE.Vector2(), walkPhase: 0, breathPhase: 0,
      groundY: 0, viaS: -1, batonProtection: 0, jackingTimer: 0,
    });
    return foot;
  }

  function flatStandY(onRoad: boolean): number {
    setStreetDeck(null);
    const foot = walker(onRoad);
    foot.person.position.set(10, 0, 0);
    foot.step(CONFIG.FIXED_DT);
    setStreetDeck(onDeck);
    return foot.person.position.y;
  }

  it('starts observation immediately but waits for the animation and server before entry', () => {
    const old = new Vehicle('player', 'sedan', 0);
    old.pos.set(50, 0);
    const car = new Vehicle('traffic', 'sedan', 0);
    car.pos.set(10, 3);
    car.roadY = DECK_SLOPE * 10;
    const foot = walker(true, old);
    const observeEntry = jasmine.createSpy('observe');
    const confirmEntry = jasmine.createSpy('enter').and.returnValue(false);
    Object.assign(foot, {
      onFoot: true, observeEntry, confirmEntry, gameState: { isShopOpen: () => false },
      traffic: { list: () => [car], isStealable: () => true },
    });
    foot.person.position.set(10, 0, 0);
    foot.step(CONFIG.FIXED_DT);
    foot.toggleFoot();
    expect(observeEntry).toHaveBeenCalledOnceWith(car);
    expect(confirmEntry).not.toHaveBeenCalled();
    for (let i = 0; i < 1.25 / CONFIG.FIXED_DT; i++) foot.step(CONFIG.FIXED_DT);
    expect(confirmEntry).toHaveBeenCalledOnceWith(car);
    expect(foot.onFoot).toBeTrue();
  });

  it('keeps the walker on the street deck', () => {
    for (const onRoad of [true, false]) {
      const flat = flatStandY(onRoad);
      expect(flat).toBeCloseTo(onRoad ? 0 : CONFIG.SIDEWALK_H, 1);
      const foot = walker(onRoad);
      foot.person.position.set(10, 0, 0);
      foot.step(CONFIG.FIXED_DT);
      expect(foot.person.position.y).toBeCloseTo(DECK_SLOPE * 10 + flat, 6);
      expect(foot.footY).toBeCloseTo(DECK_SLOPE * 10, 6);
      foot.person.position.set(-5, 0, 0);
      foot.step(CONFIG.FIXED_DT);
      expect(foot.person.position.y).toBeCloseTo(flat, 6);
      expect(foot.footY).toBe(0);
    }
  });

  it('starts a pedestrian at the map spawn before the first server observation', () => {
    const car = new Vehicle('player', 'sedan', 0);
    car.pos.set(10, 0);
    const foot = walker(true, car);
    foot.forceExitCar(true);
    expect(foot.person.position.x).toBe(car.pos.x);
    expect(foot.person.position.z).toBe(car.pos.y);
    expect(foot.footY).toBeCloseTo(DECK_SLOPE * 10);
  });

  it('lands a walker leaving the car on the deck, on the side that is still bridge', () => {
    for (const [carX, angle, landX] of [[10, 0, 7], [5, Math.PI, 2]] as const) {
      const car = new Vehicle('player', 'sedan', 0);
      car.pos.set(carX, 0);
      car.angle = angle;
      car.roadY = DECK_SLOPE * carX;
      const foot = walker(true, car);
      foot.forceExitCar();
      expect(foot.person.position.x).toBeCloseTo(landX, 6);
      expect(foot.person.position.y).toBeCloseTo(DECK_SLOPE * foot.person.position.x + flatStandY(true), 6);
      expect(foot.footY).toBeCloseTo(DECK_SLOPE * foot.person.position.x, 6);
    }
  });
});

