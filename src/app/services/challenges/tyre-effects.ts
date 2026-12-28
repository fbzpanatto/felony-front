import { Group, type Scene } from 'three';
import { CONFIG } from '../../models/constants';
import type { Vehicle } from '../../models/vehicle';
import type { AudioService } from '../audio.service';
import { warmShaders } from '../graphics/tile-shaders';
import { CircuitImprints } from './circuit/circuit-imprints';
import { CircuitSpray } from './circuit/circuit-spray';
import { CircuitTrail } from './circuit/circuit-trail';
import { CircuitTread } from './circuit/circuit-tread';
import { FafeTrail } from './mountain/fafe-trail';
import type { TyreContact } from './tyre-contact';

type Pavement = { height(x: number, z: number): number };

export class TyreEffects {
  private readonly tread = new CircuitTread();
  private spray?: CircuitSpray;
  private rallySpray?: CircuitSpray;
  private imprints?: CircuitImprints;
  private active?: { car: Vehicle; road: TyreContact; pavement: Pavement; trail: CircuitTrail };

  get contact() { return this.active?.road; }
  get trail() { return this.active?.trail; }

  attach(scene: Scene, car: Vehicle, road: TyreContact, pavement: Pavement, mode: 'street' | 'rally' | 'circuit' = 'street'): void {
    if (road === this.contact) return;
    this.reset();
    const trail = mode === 'rally'
      ? new FafeTrail(road, this.rallySpray ??= new CircuitSpray('rally'))
      : new CircuitTrail(road, this.spray ??= new CircuitSpray(), mode === 'circuit' ? pavement : undefined);
    this.active = { car, road, pavement, trail };
    if (!this.imprints) {
      this.imprints = new CircuitImprints();
      void warmShaders(scene, new Group().add(trail.spray.group, this.imprints.mesh, this.tread.sample()));
    }
    scene.add(trail.spray.group, this.imprints.mesh);
  }

  step(dt: number, quality: string, airborne = false): void {
    if (!this.active) return;
    const { car, road, trail, pavement } = this.active;
    const density = (quality === 'LOW' ? CONFIG.QUALITY.low : quality === 'MEDIUM' ? CONFIG.QUALITY.medium : CONFIG.QUALITY.high).particles;
    trail.step(car, dt, density, airborne);
    this.imprints!.step(dt, road.wheels, pavement);
  }

  draw(dt: number, driving: boolean): void {
    if (!this.active) return;
    const { car, road, trail } = this.active;
    if (!driving) trail.spray.advance(dt);
    trail.spray.draw();
    this.tread.draw(car, road);
  }

  sound(audio: AudioService, driving: boolean): void {
    const trail = this.trail;
    if (!trail) return;
    if (driving) audio.tyreNoise(trail.tyres, trail.speed);
    else audio.tyreNoise([], 0);
  }

  reset(): void {
    if (!this.active) return;
    this.tread.reset();
    this.imprints!.reset();
    this.imprints!.mesh.removeFromParent();
    this.active.trail.spray.reset();
    this.active.trail.spray.group.removeFromParent();
    this.active = undefined;
  }
}
