import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import { Vehicle } from '../../models/vehicle';
import { makePlayerPerson, PlayerPerson, posePlayerPerson } from '../game/player-model';
import { installPlayerGlb } from '../game/player-glb';
import { advancePersonPhase } from '../game/person-rig';
import { streetDeckY } from '../game/vehicle-support';
import { FootVault } from '../game/foot-vault';
import { footObstacle } from '../game/place-support';
import { FootRoute, FootWorld } from './foot-route';
import { PoliceContext } from './model';

interface Officer {
  car: Vehicle;
  ride?: Vehicle;
  dismounted?: boolean;
  scanIn: number;
  person: PlayerPerson;
  phase: number;
  cooldown: number;
  strikeRemaining: number;
  unseen: number;
  target: THREE.Vector2;
  path: THREE.Vector2[];
  repath: number;
  vault?: FootVault;
}

const strikeDuration = 0.68;
const strikeContact = 0.4;
const strikeReach = 1.1;
const pursuitSpeed = 17 / CONFIG.MS_TO_KMH;
const batonGeometry = new THREE.CylinderGeometry(0.035, 0.045, 0.55, 6);
const capGeometry = new THREE.BoxGeometry(0.29, 0.09, 0.32);
const badgeGeometry = new THREE.BoxGeometry(0.055, 0.075, 0.02);
const uniformMaterial = new THREE.MeshStandardMaterial({ color: 0x101d38, roughness: 0.85 });
const badgeMaterial = new THREE.MeshStandardMaterial({ color: 0xffcf55, roughness: 0.5 });

export function makePolicePerson(): PlayerPerson {
  const person = makePlayerPerson();
  person.traverse(object => { object.castShadow = false; });
  const cap = new THREE.Mesh(capGeometry, uniformMaterial);
  cap.position.set(0, 1.58, 0.035);
  person.userData.bodyMesh.add(cap);
  const badge = new THREE.Mesh(badgeGeometry, badgeMaterial);
  badge.position.set(-0.09, 1.12, 0.14);
  person.userData.bodyMesh.add(badge);
  return person;
}

export class FootPursuit {
  readonly parked = new Set<Vehicle>();
  private readonly officers: Officer[] = [];
  private readonly pool: PlayerPerson[] = [];
  private readonly route: FootRoute;
  private readonly normal = new THREE.Vector2();
  seesPlayer = false;

  constructor(private readonly city: FootWorld,
    private readonly board: (car: Vehicle, ride: Vehicle, ctx: PoliceContext) => void) {
    this.route = new FootRoute(city);
  }

  get active(): boolean { return this.officers.length > 0; }

  clear(scene: THREE.Scene): void {
    for (const officer of this.officers) {
      scene.remove(officer.person);
      this.pool.push(officer.person);
    }
    this.officers.length = 0;
    this.parked.clear();
    this.seesPlayer = false;
  }

  loseCar(car: Vehicle): void {
    const officer = this.officers.find(unit => unit.car === car);
    if (!officer) return;
    officer.dismounted = true;
    officer.ride = undefined;
    this.parked.delete(car);
  }

  private person(): PlayerPerson {
    const cached = this.pool.pop();
    if (cached) return cached;
    const person = makePolicePerson();
    const baton = new THREE.Mesh(batonGeometry, uniformMaterial);
    baton.position.set(0, -0.29, 0.2);
    baton.rotation.x = Math.PI / 2;
    person.userData.rightElbowGroup.add(baton);
    void installPlayerGlb(person, 'police-officer').catch(error => console.warn('Police GLB unavailable', error));
    return person;
  }

  update(dt: number, ctx: PoliceContext, cars: readonly Vehicle[], scene: THREE.Scene): void {
    this.seesPlayer = false;
    if (ctx.heat <= 0) { this.clear(scene); return; }
    const player = ctx.player.pos;
    if (ctx.onFoot && !ctx.hidden) {
      for (const car of cars) {
        if (this.officers.length >= 4) break;
        if (Math.abs(car.roadY - ctx.player.roadY) > 1.5 || !car.alive || car.isBlock || this.parked.has(car) || car.pos.distanceTo(player) > 32) continue;
        const visible = this.route.clear(car.pos.x, car.pos.y, player.x, player.y)
          || this.route.visiblePastPole(car.pos.x, car.pos.y, player.x, player.y);
        if (!visible) continue;
        const x = car.pos.x + Math.cos(car.angle) * (car.spec.wid / 2 + 0.9);
        const z = car.pos.y - Math.sin(car.angle) * (car.spec.wid / 2 + 0.9);
        if (!this.route.clear(x, z, x, z)) continue;
        car.speed = 0;
        car.vel.set(0, 0);
        const person = this.person();
        person.userData.contact.visible = true;
        person.position.set(x, 0, z);
        scene.add(person);
        this.parked.add(car);
        this.officers.push({ car, person, scanIn: 0, phase: 0, cooldown: 0.8, strikeRemaining: 0, unseen: 0,
          target: player.clone(), path: [], repath: 0 });
      }
    }
    let planned = false;
    for (let i = this.officers.length - 1; i >= 0; i--) {
      const officer = this.officers[i];
      const pos = officer.person.position;
      if ((!officer.dismounted && (!officer.car.alive || !cars.includes(officer.car))) || Math.hypot(pos.x - player.x, pos.z - player.y) > CONFIG.DESPAWN) {
        this.remove(i, scene);
        continue;
      }
      if (officer.vault) {
        officer.vault.step(officer.person,dt);
        if (officer.vault.done) officer.vault = undefined;
        this.seesPlayer ||= officer.unseen === 0 && !ctx.hidden;
        continue;
      }
      this.route.resolve(pos);
      const distance = Math.hypot(pos.x - player.x, pos.z - player.y);
      const inView = distance < 38 && !ctx.hidden && Math.abs(ctx.player.roadY - streetDeckY(pos.x, pos.z)) < 1.5;
      const direct = inView && this.route.clear(pos.x, pos.z, player.x, player.y);
      const sees = direct || (inView && this.route.visiblePastPole(pos.x, pos.z, player.x, player.y));
      if (sees) { officer.unseen = 0; officer.target.copy(player); this.seesPlayer = true; }
      else officer.unseen += dt;
      const returning = !officer.dismounted && officer.car !== ctx.entryTarget && (!ctx.onFoot || officer.unseen > 7);
      if (returning) {
        officer.strikeRemaining = 0;
        const ride = this.returnVehicle(officer, ctx, dt);
        officer.target.copy(ride.pos);
        if (Math.hypot(pos.x - ride.pos.x, pos.z - ride.pos.y) < 2.5
          && this.route.clear(pos.x, pos.z, ride.pos.x, ride.pos.y)
          && !footObstacle((pos.x+ride.pos.x)/2,(pos.z+ride.pos.y)/2,.6,this.normal)) {
          if (ride !== officer.car) this.board(officer.car, ride, ctx);
          this.remove(i, scene);
          continue;
        }
      } else {
        officer.ride = undefined;
        officer.scanIn = 0;
      }
      officer.cooldown = Math.max(0, officer.cooldown - dt);
      const separated = distance < 1.6 && !!footObstacle((pos.x+player.x)/2,(pos.z+player.y)/2,.4,this.normal);
      let attacking = officer.strikeRemaining > 0;
      if (ctx.onFoot && !returning && direct && !separated && distance <= strikeReach && officer.cooldown === 0 && !attacking) {
        officer.strikeRemaining = strikeDuration;
        officer.cooldown = 1.5;
        attacking = true;
      }
      let strikeTime: number | undefined;
      if (attacking) {
        const previous = strikeDuration - officer.strikeRemaining;
        officer.strikeRemaining = Math.max(0, officer.strikeRemaining - dt);
        strikeTime = strikeDuration - officer.strikeRemaining;
        if (previous < strikeContact && strikeTime >= strikeContact && ctx.onFoot && !returning && direct && !separated && distance < 1.25) ctx.onFootHit?.();
      }
      const oldX = pos.x, oldZ = pos.z;
      officer.repath -= dt;
      if (!attacking) {
        const goal = officer.path[officer.path.length - 1];
        if (goal && goal.distanceToSquared(officer.target) > 2.25) {
          officer.path.length = 0;
          officer.repath = 0;
        }
        if (officer.ride || (sees && !returning ? direct : this.route.clear(pos.x, pos.z, officer.target.x, officer.target.y))) {
          officer.path.length = 1;
          officer.path[0] = officer.target;
        } else if (officer.repath <= 0 && !planned && (!officer.path.length
          || !this.route.clear(pos.x, pos.z, officer.path[0].x, officer.path[0].y))) {
          officer.path = this.route.find(pos.x, pos.z, officer.target.x, officer.target.y);
          officer.repath = 1;
          planned = true;
        }
        const next = officer.path[0];
        if (next) {
          const dx = next.x - pos.x, dz = next.y - pos.z;
          const length = Math.hypot(dx, dz);
          if (length > .95) {
            officer.vault = FootVault.plan(this.city,pos,dx/length,dz/length,pursuitSpeed,length);
            if (officer.vault) {
              officer.path.length = 0;
              officer.repath = 0;
              officer.vault.step(officer.person,dt);
              continue;
            }
          }
          const clearance = direct && !returning && !separated ? Math.max(0, distance - (strikeReach - 0.1)) : length;
          const step = Math.min(pursuitSpeed * dt, length, clearance);
          if (length > 0 && this.route.clear(pos.x, pos.z, pos.x + dx / length * step, pos.z + dz / length * step)) {
            pos.x += dx / length * step;
            pos.z += dz / length * step;
            officer.person.rotation.y = Math.atan2(dx, dz);
            this.route.resolve(pos);
            if (length <= step) officer.path.shift();
          }
        }
      }
      const travel = Math.hypot(pos.x - oldX, pos.z - oldZ);
      const speed = dt > 0 ? travel / dt : 0;
      officer.phase = advancePersonPhase(officer.phase, travel, speed);
      if (attacking) officer.person.rotation.y = Math.atan2(player.x - pos.x, player.y - pos.z);
      posePlayerPerson(officer.person, officer.phase, speed, this.city);
      officer.person.userData.updateModel?.(dt, speed, 0, strikeTime);
      pos.y += streetDeckY(pos.x, pos.z);
    }
  }

  private returnVehicle(officer: Officer, ctx: PoliceContext, dt: number): Vehicle {
    const { car, person } = officer;
    if (ctx.onFoot || !ctx.traffic) {
      officer.ride = undefined;
      officer.scanIn = 0;
      return car;
    }
    const { x, z } = person.position;
    const traffic = ctx.traffic.list();
    if (officer.ride && officer.ride !== ctx.entryTarget && traffic.includes(officer.ride) && this.available(officer.ride, ctx.player)
      && this.route.clear(x, z, officer.ride.pos.x, officer.ride.pos.y)) return officer.ride;

    officer.scanIn -= dt;
    if (!officer.ride && officer.scanIn > 0) return car;
    officer.ride = undefined;
    officer.scanIn = 0.4;
    const saving = Math.hypot(x - car.pos.x, z - car.pos.y) - pursuitSpeed;
    if (saving <= 0) return car;
    let best = Math.min(38, saving) ** 2;
    const deck = streetDeckY(x, z);
    for (const ride of traffic) {
      const d2 = (x - ride.pos.x) ** 2 + (z - ride.pos.y) ** 2;
      if (ride === ctx.entryTarget || d2 >= best || !this.available(ride, ctx.player) || Math.abs(ride.roadY - deck) > 1.5
        || this.officers.some(other => other.ride === ride) || !this.route.clear(x, z, ride.pos.x, ride.pos.y)) continue;
      officer.ride = ride;
      best = d2;
    }
    return officer.ride ?? car;
  }

  private available(ride: Vehicle, player: Vehicle): boolean {
    return ride !== player && ride.role === 'traffic' && ride.alive && ride.hp > 0 && ride.fireTimer < 0
      && !ride.isStored && !ride.instanceId && !ride.isTrailer && !ride.trailer && !ride.isBlock
      && Math.abs(ride.speed) < 1 && ride.vel.lengthSq() < 1;
  }

  private remove(index: number, scene: THREE.Scene): void {
    const officer = this.officers[index];
    scene.remove(officer.person);
    this.pool.push(officer.person);
    this.parked.delete(officer.car);
    this.officers.splice(index, 1);
  }
}
