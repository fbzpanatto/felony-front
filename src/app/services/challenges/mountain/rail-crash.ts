import type { Object3D } from 'three';
import type { Vehicle } from '../../../models/vehicle';
import type { AudioService } from '../../audio.service';
import type { GraphicsService } from '../../graphics.service';
import { renderOrigin } from '../../graphics/render-origin';
import { HoodCamera } from '../../graphics/hood-camera';
import { ThirdPersonCamera } from '../../graphics/third-person-camera';
import { scraping } from '../../game/player-wall-effects';
import { wallSite } from '../../game/wall-damage';
import { WALL_IMPACT_MIN } from '../../game/world-hit';
import type { DriftRun } from '../drift-run';
import type { MountainRoute } from './campos-route';
import { RailDamage, type RailBlow } from './rail-damage';
import { ValleyFall } from './valley-fall';

const DENT = .15;
const DENT_PER_SPEED = .085;
const DEEPEST = .95;
const TEAR_FROM = 6;
const HOLE_DEPTH = 1.5;
const CREASE = .1;
const CREASE_PER_SPEED = .006;
const CREASE_STEP = 1.5;
const THUD = 2.5;
const COAST = { throttle: 0, brake: 0, steer: 0, handbrake: false };

/** What the player sees when the rail loses: dents, the hole and the car going down the valley. */
export class RailCrash {
  private readonly damage = new RailDamage();
  private fall?: ValleyFall;
  private dust = 0;
  private creased = { x: Infinity, z: Infinity };

  /** Call once per tick. */
  hit(run: DriftRun, root: Object3D, route: MountainRoute, graphics: GraphicsService, audio: AudioService): void {
    const { car, impact } = run;
    if (this.fall) return;
    const blow: RailBlow | undefined = run.fall ? 'open' : impact >= TEAR_FROM ? 'tear' : impact > WALL_IMPACT_MIN ? 'dent'
      : scraping(car) && Math.hypot(car.pos.x - this.creased.x, car.pos.y - this.creased.z) > CREASE_STEP ? 'crease' : undefined;
    // Bridges and tunnels have walls, not a beam.
    if (!blow || route.sample(car.pos.x, car.pos.y).structure !== 'road') return;
    this.creased = { x: car.pos.x, z: car.pos.y };
    const { x, z, nx, nz, floor } = wallSite(car);
    const site = { x, y: car.roadY, z, outX: -nx, outZ: -nz };
    const depth = blow === 'open' ? HOLE_DEPTH : blow === 'crease' ? CREASE + CREASE_PER_SPEED * Math.min(30, car.groundSpeed())
      : Math.min(DEEPEST, DENT + impact * DENT_PER_SPEED);
    const piece = this.damage.hit(root, site, depth, blow);
    if (blow === 'open' || blow === 'tear') {
      // The posts come out of the ground.
      graphics.impact({ x, z, floor, nx, nz, speed: impact * 1.5, slide: 0, wall: true, soil: true });
      audio.scrape(1, false);
    }
    if (!run.fall) return;
    const ground = (px: number, pz: number) => {
      const road = route.surfaceSample(px, pz);
      return road.offset <= road.radius ? road.height : route.terrainHeight(px, pz);
    };
    this.fall = new ValleyFall(car, run.fall, site, ground, piece);
  }

  /** Advances the tumble; false once there is nothing left to show. */
  falling(run: DriftRun, dt: number, graphics: GraphicsService, audio: AudioService): boolean {
    const { fall } = this;
    if (!fall || fall.over) return false;
    const blow = fall.advance(dt);
    const { car, controls } = run;
    fall.drive(car);
    controls.powertrain.step(dt, car, COAST);
    this.dust -= dt;
    if (blow > THUD && this.dust <= 0) {
      this.dust = .12;
      graphics.impact({ x: fall.x, z: fall.z, floor: fall.y, nx: 0, nz: 0, speed: Math.min(26, blow * 2.4), slide: 0, wall: false, soil: true });
      graphics.addShake(Math.min(.5, blow * .04));
      audio.crash(Math.min(.8, blow / 16));
    }
    return true;
  }

  place(car: Vehicle): void {
    if (this.fall && car.mesh) this.fall.place(car.mesh);
  }

  /** Takes the camera during a fall. A chase or seat camera stays up at the rail; the high ones follow the car. */
  watch(graphics: GraphicsService, dt: number, car: Vehicle): boolean {
    const { fall } = this;
    if (!fall) return false;
    const chase = graphics.activeCamera instanceof ThirdPersonCamera || graphics.activeCamera instanceof HoodCamera;
    const x = chase ? car.pos.x : fall.x, z = chase ? car.pos.y : fall.z, y = chase ? car.roadY : fall.y;
    graphics.updateCamera(dt, x, z, 0, 0, false, car.angle, y, y);
    if (graphics.activeCamera instanceof ThirdPersonCamera) fall.watch(graphics.activeCamera, dt, renderOrigin);
    return true;
  }

  reset(): void {
    this.fall = undefined;
    this.dust = 0;
    this.creased = { x: Infinity, z: Infinity };
    this.damage.restore();
  }
}
