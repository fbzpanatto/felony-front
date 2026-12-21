import * as THREE from 'three';
import { TrafficDamageFrame } from '../../models/paint-scuffs';
import { updateTrafficLod } from '../vehicles/traffic-lod';
import { VehiclePool } from '../traffic/vehicle-pool';
import { TownBarriers } from '../places/campos-town/town-walls';
import { setPlaceRoad } from './place-support';
import { policeShove, StreetShove } from '../police/street/street-shove';
import { StreetWallSight } from '../police/street/street-wall-sight';
import { attachTrailer } from '../traffic/trailer';
import { CONFIG } from '../../models/constants';
import { Vehicle } from '../../models/vehicle';
import { buildCopClasses, type CopClass } from '../police/street/street-cop-class';
import { copDamageTaken, playerHitZoneMult, VehicleCollisions } from './vehicle-collisions';

describe('playerHitZoneMult', () => {
  it('weights frontal and T-bone hits fully, rear rams and scrapes less', () => {
    expect(playerHitZoneMult(0, 1, 0, 1, 0, -1)).toBe(1);
    expect(playerHitZoneMult(0, 1, 0, -1, 0, 1)).toBe(CONFIG.PLAYER_HIT_REAR_MULT);
    expect(playerHitZoneMult(0, 1, 1, 0, -1, 0)).toBe(1);
    expect(playerHitZoneMult(0, 1, 1, 0, 0, 1)).toBe(CONFIG.PLAYER_HIT_SCRAPE_MULT);
  });
});

describe('copDamageTaken', () => {
  it('keeps player hits costly while traffic and squad scrapes wear the interceptor less', () => {
    expect(copDamageTaken(new Vehicle('player', 'sedan', 0))).toBe(CONFIG.COP_DMG_VS_PLAYER);
    expect(copDamageTaken(new Vehicle('traffic', 'sedan', 0))).toBe(CONFIG.COP_DMG_VS_TRAFFIC);
    expect(copDamageTaken(new Vehicle('police', 'interceptor', 0))).toBe(CONFIG.COP_DMG_VS_POLICE);
    expect(CONFIG.COP_DMG_VS_POLICE).toBeLessThan(CONFIG.COP_DMG_VS_TRAFFIC);
    expect(CONFIG.COP_DMG_VS_TRAFFIC).toBeLessThan(CONFIG.COP_DMG_VS_PLAYER);
  });
});

describe('vehicle contact response', () => {
  const coast = { throttle: 0, brake: 0, steer: 0, handbrake: false };

  function collisionsFor(player: Vehicle, other: Vehicle, input = coast): VehicleCollisions {
    const collisions = new VehicleCollisions({ player }, jasmine.createSpyObj('wallet', ['reset']),
      Object.assign(jasmine.createSpyObj('waves', ['patrolWitness']), { heat: 1 }),
      jasmine.createSpyObj('state', ['toast']), jasmine.createSpyObj('graphics', ['impact', 'addShake']),
      jasmine.createSpyObj('audio', ['crash']), jasmine.createSpyObj('police', { list: [], stun: undefined, witnessCrime: false }, { abandonedCars: [] }),
      jasmine.createSpyObj('traffic', { list: [other] }), jasmine.createSpyObj('runs', ['enfileirar']), () => input);
    return collisions;
  }

  function collide(player: Vehicle, other: Vehicle): VehicleCollisions {
    const collisions = collisionsFor(player, other);
    collisions.buildAllVehicles();
    collisions.rebuildGrid();
    collisions.collideVehicles(CONFIG.FIXED_DT);
    return collisions;
  }

  it('never credits a close pass in a temporary police car', () => {
    const player = new Vehicle('player', 'interceptor', 0);
    player.temporaryPolice = true;
    player.speed = 24;
    player.vel.set(0, 24);
    const other = new Vehicle('traffic', 'sedan', 0);
    other.pos.set(2.8, -2);
    const collisions = collide(player, other);
    expect(collisions['runs'].enfileirar).not.toHaveBeenCalled();
  });

  it('blocks drift when resting against a car or motorcycle without impact damage', () => {
    for (const type of ['sedan', 'moto'] as const) {
      const player = new Vehicle('player', 'bavarian', 0);
      const other = new Vehicle('traffic', type, 0);
      player.speed = 22;
      player.vel.set(0, 22);
      for (let i = 0; i < 12; i++) {
        player.step(CONFIG.FIXED_DT, { ...coast, handbrake: true }, true);
        other.pos.copy(player.pos);
        other.pos.y += player.halfLen + other.halfLen - 0.05;
        other.vel.copy(player.vel);
        collide(player, other);
      }
      expect(player.driftBlocked).withContext(type).toBeTrue();
      expect(player.drifting).toBeFalse();
      expect(player.hp).toBe(player.maxHp);
    }
  });

  it('keeps both contact correction passes inside the guardrail', () => {
    const rail = new TownBarriers();
    rail.add(0, -20, 0, 20);
    setPlaceRoad({
      covers: () => true, support: () => undefined, groundY: () => 0,
      collide: (p,r,n) => rail.collide(p,r,n),
    });
    try {
      const player = new Vehicle('player', 'sedan', 0);
      const other = new Vehicle('traffic', 'sedan', 0);
      other.pos.x = -other.spec.wid / 2;
      player.pos.x = other.pos.x - 1.4;
      const collisions = collide(player, other);
      expect(other.pos.x).toBeCloseTo(-other.spec.wid / 2, 5);
      expect(player.pos.x).toBeLessThan(-other.spec.wid / 2 - 1.4);
      collisions.separateVehicles();
      expect(other.pos.x).toBeCloseTo(-other.spec.wid / 2, 5);
    } finally {
      setPlaceRoad(null);
    }
  });

  for (const speed of [0, 8]) it(`transfers a controlled police shove at ${speed} m/s without damage`, () => {
    const player = new Vehicle('player', 'sedan', 0);
    player.pos.x = 60;
    const cop = new Vehicle('police', 'interceptor', 0);
    const other = new Vehicle('traffic', 'sedan', 0);
    const collisions = collisionsFor(player, other);
    collisions['police'].list = () => [cop];
    cop.pursuing = true;
    cop.speed = speed + 2;
    cop.vel.set(0, cop.speed);
    other.speed = speed;
    other.vel.set(0, speed);
    other.pos.y = cop.halfLen + other.halfLen - 0.05;
    const shove = new StreetShove();
    const walls = new StreetWallSight({ collideBuildings: () => null });
    expect(shove.tryPush(cop, other, [cop, other], walls, {
      isOnRoad: () => true, collideSignals: () => null,
    }, CONFIG.FIXED_DT)).toBeTrue();
    expect(policeShove(cop, other, 7)).toBeFalse();
    collisions.buildAllVehicles();
    collisions.rebuildGrid();
    collisions.collideVehicles(CONFIG.FIXED_DT);
    expect(other.receivingShove).toBeTrue();
    expect(other.vel.y).toBeGreaterThan(speed);
    expect(cop.vel.y).toBeLessThan(speed + 2);
    expect(cop.hp).toBe(cop.maxHp);
    expect(other.hp).toBe(other.maxHp);
  });

  it('lets a Fuoco push a stopped Tofu from rest without damaging either car', () => {
    const player = new Vehicle('player', 'fuoco', 0);
    const other = new Vehicle('traffic', 'tofu86', 0);
    const input = { ...coast, throttle: 1 };
    const collisions = collisionsFor(player, other, input);
    const start = player.halfLen + other.halfLen - 0.005;
    other.pos.y = start;

    for (let i = 0; i < 120; i++) {
      player.step(CONFIG.FIXED_DT, input, true);
      other.pos.y += other.vel.y * CONFIG.FIXED_DT;
      collisions.buildAllVehicles();
      collisions.rebuildGrid();
      collisions.collideVehicles(CONFIG.FIXED_DT);
    }

    expect(other.pos.y - start).toBeGreaterThan(1);
    expect(other.receivingShove).toBeTrue();
    expect(player.hp).toBe(player.maxHp);
    expect(other.hp).toBe(other.maxHp);
  });

  it('holds a stopped truck against the same Fuoco throttle', () => {
    const player = new Vehicle('player', 'fuoco', 0);
    const truck = new Vehicle('traffic', 'truck', 0);
    const input = { ...coast, throttle: 1 };
    const collisions = collisionsFor(player, truck, input);
    const start = player.halfLen + truck.halfLen - 0.005;
    truck.pos.y = start;

    for (let i = 0; i < 120; i++) {
      player.step(CONFIG.FIXED_DT, input, true);
      collisions.buildAllVehicles();
      collisions.rebuildGrid();
      collisions.collideVehicles(CONFIG.FIXED_DT);
    }

    expect(truck.pos.y).toBe(start);
    expect(truck.vel.length()).toBe(0);
    expect(player.vel.length()).toBeCloseTo(0);
  });

  it('resolves landing gear and raised roofs in both contact passes', () => {
    const player = new Vehicle('player', 'dmc', 0);
    const tractor = new Vehicle('traffic', 'semi', 0);
    tractor.angle = 0;
    const trailer = attachTrailer(tractor);
    const start = trailer.pos.clone();
    player.angle = Math.PI / 2;
    for (const [z, rise, blocked] of [[0, 0, false], [0, 0.2, true], [2.6, 0, true]] as const) {
      trailer.pos.copy(start);
      player.pos.set(start.x, start.y + z);
      const carStart = player.pos.clone();
      player.roadY = rise;
      const collisions = collide(player, trailer);
      expect(player.pos.distanceTo(carStart) > 0).toBe(blocked);
      trailer.pos.copy(start);
      player.pos.copy(carStart);
      collisions.rebuildGrid();
      collisions.separateVehicles();
      expect(player.pos.distanceTo(carStart) > 0).toBe(blocked);
    }
  });

  it('shows a civilian-police crash without the player, closest vehicle first', () => {
    const player = new Vehicle('player', 'sedan', 0);
    player.pos.set(0, -25);
    const civilian = new Vehicle('traffic', 'sedan', 0);
    const cop = new Vehicle('police', 'interceptor', 0);
    const paint = new THREE.MeshStandardMaterial();
    const panels = [civilian, cop].map(car => {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(car.spec.wid, 1.2, car.spec.len, 4, 4, 4), paint);
      panel.name = 'body';
      panel.position.y = .6;
      car.body = new THREE.Group().add(panel);
      return panel;
    });
    cop.pos.y = civilian.halfLen + cop.halfLen - .1;
    civilian.speed = 18;
    civilian.vel.set(0, 18);
    const collisions = collisionsFor(player, civilian);
    (collisions['police'].list as jasmine.Spy).and.returnValue([cop]);
    collisions.buildAllVehicles();
    collisions.rebuildGrid();
    collisions.collideVehicles(CONFIG.FIXED_DT);
    const frame = new TrafficDamageFrame();
    const draw = () => {
      updateTrafficLod(cop, 900, frame);
      updateTrafficLod(civilian, 625, frame);
      frame.flush();
    };
    draw();
    expect(panels[0].material).not.toBe(paint);
    expect(panels[1].material).toBe(paint);
    draw();
    expect(panels[1].material).not.toBe(paint);
    expect(player.hp).toBe(player.maxHp);
  });

  for (const role of ['traffic', 'police'] as const) {
    it(`deforms both sides of a ${role} collision and restores recycled geometry`, () => {
      const player = new Vehicle('player', 'sedan', 0);
      const other = new Vehicle(role, role === 'traffic' ? 'sedan' : 'interceptor', 0);
      const paint = new THREE.MeshStandardMaterial();
      const parts = [player, other].map(car => {
        const panel = new THREE.Mesh(new THREE.BoxGeometry(car.spec.wid, 1.2, car.spec.len, 4, 4, 4), paint);
        panel.name = 'body';
        panel.position.y = .6;
        car.body = new THREE.Group();
        car.body.add(panel);
        car.mesh = new THREE.Group();
        car.mesh.add(car.body);
        return panel;
      });
      const original = parts[1].geometry;
      other.pos.y = player.halfLen + other.halfLen - .1;
      player.speed = 18;
      player.vel.set(0, 18);
      collide(player, other);
      expect(parts[0].material).not.toBe(paint);
      other.angle = Math.PI;
      other.pos.set(120, 80);
      updateTrafficLod(other, 10000);
      expect(parts[1].geometry).toBe(original);
      updateTrafficLod(other, 0);
      const at = (i: number, z: number) => {
        const a = parts[i].geometry.getAttribute('restPoint');
        const b = parts[i].geometry.getAttribute('position');
        let movement = 0;
        for (let k = 0; k < a.count; k++) {
          if (a.getZ(k) * z > 0) movement = Math.max(movement, Math.abs(a.getZ(k) - b.getZ(k)));
        }
        return movement;
      };
      expect(at(0, 1)).toBeGreaterThan(0);
      expect(at(0, -1)).toBe(0);
      expect(at(1, -1)).toBeGreaterThan(0);
      expect(at(1, 1)).toBe(0);
      updateTrafficLod(other, 10000);
      expect(parts[1].material).toBe(paint);
      updateTrafficLod(other, 0);
      expect(at(1, -1)).toBeGreaterThan(0);
      new VehiclePool().push(other);
      updateTrafficLod(other, 0);
      expect(parts[1].geometry).toBe(original);
      expect(parts[1].material).toBe(paint);
    });
  }

  it('shares closing speed on impact and keeps the player moving forward', () => {
    const player = new Vehicle('player', 'sedan', 0);
    const other = new Vehicle('traffic', 'sedan', 0);
    other.pos.y = player.halfLen + other.halfLen - 0.1;
    player.speed = 12;
    player.vel.set(0, 12);
    collide(player, other);
    const bounce = (1 + CONFIG.VEHICLE_RESTITUTION) * 6;
    expect(player.vel.y).toBeCloseTo(12 - bounce);
    expect(other.vel.y).toBeCloseTo(bounce);
    player.step(CONFIG.FIXED_DT, coast, true);
    expect(player.vel.y).toBeCloseTo(12 - bounce, 1);
  });

  it('spins the player after off-centre hits against lighter and heavier vehicles', () => {
    const hit = (type: Vehicle['type']): number => {
      const player = new Vehicle('player', 'sedan', 0);
      const other = new Vehicle('traffic', type, 0);
      other.pos.set(0.8, player.halfLen + other.halfLen - 0.1);
      player.speed = 12;
      player.vel.set(0, 12);
      collide(player, other);
      return player.spinRate;
    };
    expect(Math.abs(hit('bus'))).toBeGreaterThan(0);
    expect(Math.abs(hit('tofu86'))).toBeGreaterThan(0);
  });

  it('knocks a cop around when the player hits it off-centre', () => {
    const player = new Vehicle('player', 'sedan', 0);
    const cop = new Vehicle('police', 'interceptor', 0);
    cop.pos.set(0.8, player.halfLen + cop.halfLen - 0.1);
    player.speed = 20;
    player.vel.set(0, 20);
    collide(player, cop);
    expect(Math.abs(cop.spinRate)).toBeGreaterThan(0);
  });

  it('spins and shoves a fast cop but barely moves a heavy one when the player rams it off-centre', () => {
    const classes = buildCopClasses();
    const ram = (cls: CopClass): { player: Vehicle; cop: Vehicle } => {
      const player = new Vehicle('player', 'sedan', 0);
      const cop = new Vehicle('police', cls.type, 0, { customSpec: cls.patrolSpec });
      cop.pos.set(0.8, player.halfLen + cop.halfLen - 0.1);
      player.speed = 20;
      player.vel.set(0, 20);
      collide(player, cop);
      return { player, cop };
    };
    const fast = ram(classes.fast), heavy = ram(classes.heavy);
    expect(Math.abs(fast.cop.spinRate)).toBeGreaterThan(Math.abs(heavy.cop.spinRate));
    expect(fast.cop.vel.y).toBeGreaterThan(heavy.cop.vel.y);
    expect(heavy.player.vel.y).toBeLessThan(fast.player.vel.y);
    expect(Math.abs(heavy.player.spinRate)).toBeGreaterThan(Math.abs(fast.player.spinRate));
  });

  it('absorbs lateral closing speed once and interrupts drift rotation', () => {
    const player = new Vehicle('player', 'sedan', 0);
    const other = new Vehicle('traffic', 'sedan', 0);
    other.pos.x = player.spec.wid - 0.1;
    player.speed = 20;
    player.vel.set(8, 18);
    player.drifting = true;
    player.driftKickT = player.driftSpinT = 0.2;
    collide(player, other);
    expect(player.vel.x).toBeCloseTo(8 - (1 + CONFIG.VEHICLE_RESTITUTION) * 4);
    expect(player.vel.y).toBeCloseTo(18);
    expect(player.drifting).toBeFalse();
    expect(player.driftSpinT).toBe(0);
    expect(player.driftKickT).toBe(0);
    let previous = player.vel.x;
    for (let i = 0; i < 8; i++) {
      player.step(CONFIG.FIXED_DT, { ...coast, handbrake: true }, true);
      expect(player.vel.x).toBeGreaterThanOrEqual(0);
      expect(player.vel.x).toBeLessThan(previous);
      expect(player.drifting).toBeFalse();
      previous = player.vel.x;
    }
  });
});
