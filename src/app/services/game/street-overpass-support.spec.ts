import * as THREE from 'three';
import { Vehicle } from '../../models/vehicle';
import {
  flyoverAt, flyoverProfile, flyoverReaches, flyoverToeM, FLYOVER_BODY_Y, FLYOVER_CREST_M, FLYOVER_CURVE_M, FLYOVER_GRADE, FLYOVER_WALL_M,
  type StreetFlyover,
} from '../../models/world-overpasses';
import { overpassTile, TOP_LIFT } from '../city/street-overpass';
import { flyoverLevelCut, setStreetOverpass, rideStreetOverpass, streetOverpassBlocks, streetOverpassCollide } from './street-overpass-support';
import { rideStreetDeck, setStreetDeck } from './vehicle-support';

const FLYOVER: StreetFlyover = { i: 0, j: 0, cx: 5000, cz: 5000, dx: 0, dz: 1, halfM: 18.5, curbM: 13.8 };

function placed(s: number, lateral: number, level: 0 | 1): Vehicle {
  const car = new Vehicle('player', 'sedan', 0);
  car.pos.set(FLYOVER.cx - FLYOVER.dz * lateral + FLYOVER.dx * s, FLYOVER.cz + FLYOVER.dz * s + FLYOVER.dx * lateral);
  car.angle = 0;
  car.deckLevel = level;
  return car;
}

const at = (s: number, lateral: number): readonly [number, number] => [FLYOVER.cx - FLYOVER.dz * lateral + FLYOVER.dx * s, FLYOVER.cz + FLYOVER.dz * s + FLYOVER.dx * lateral];

function lateralOf(car: Vehicle): number {
  const sample = { s: 0, lateral: 0, y: 0, dy: 0 };
  flyoverAt(FLYOVER, car.pos.x, car.pos.y, sample);
  return sample.lateral;
}

describe('street overpass support', () => {
  beforeEach(() => {
    setStreetDeck(null);
    setStreetOverpass((x, z, out) => {
      if (!flyoverReaches(FLYOVER, x, z)) return false;
      flyoverAt(FLYOVER, x, z, out);
      out.flyover = FLYOVER;
      return true;
    });
  });
  afterEach(() => setStreetOverpass(null));

  it('climbs on at the toe and follows the profile on level 1', () => {
    const car = placed(flyoverToeM(FLYOVER) - 3, 0, 0);
    expect(rideStreetOverpass(car)).toBeTrue();
    expect(car.deckLevel).toBe(1);
    expect(car.onViaduct).toBeTrue();
    const mid = placed(FLYOVER.halfM + 40, 0, 1);
    rideStreetDeck(mid);
    expect(mid.roadY).toBeGreaterThan(1);
    expect(mid.roadY).toBeLessThan(FLYOVER_CREST_M);
    expect(Math.abs(mid.roadGrade)).toBeGreaterThan(0.05);
  });

  it('keeps a level 0 car under the deck on the ground', () => {
    const car = placed(5, 3, 0);
    rideStreetDeck(car);
    expect(car.deckLevel).toBe(0);
    expect(car.roadY).toBe(0);
  });

  it('drops to level 0 past a toe', () => {
    const car = placed(flyoverToeM(FLYOVER) + 0.5, 0, 1);
    rideStreetDeck(car);
    expect(car.deckLevel).toBe(0);
    expect(car.roadY).toBe(0);
  });

  it('will not climb mid-ramp from the side and pushes the car back out', () => {
    const car = placed(FLYOVER.halfM + 40, FLYOVER.curbM + FLYOVER_WALL_M + 0.2, 0);
    expect(rideStreetOverpass(car)).toBeFalse();
    const out = new THREE.Vector2();
    expect(streetOverpassCollide(car, out)).not.toBeNull();
    expect(Math.abs(lateralOf(car)) - car.spec.wid / 2).toBeGreaterThanOrEqual(FLYOVER.curbM + FLYOVER_WALL_M - 0.01);
    expect(streetOverpassCollide(car, out)).toBeNull();
  });

  it('holds a level 1 car inside the parapets', () => {
    const car = placed(0, FLYOVER.curbM - 0.1, 1);
    const out = new THREE.Vector2();
    const contact = { structural: false };
    expect(streetOverpassCollide(car, out, contact)).not.toBeNull();
    expect(contact.structural).toBeTrue();
    expect(Math.abs(lateralOf(car)) + car.spec.wid / 2).toBeLessThanOrEqual(FLYOVER.curbM);
  });

  it('stops a level 0 car at the abutment face', () => {
    const car = placed(FLYOVER.halfM + 0.3, 0, 0);
    const out = new THREE.Vector2();
    expect(streetOverpassCollide(car, out)).not.toBeNull();
    const sample = { s: 0, lateral: 0, y: 0, dy: 0 };
    flyoverAt(FLYOVER, car.pos.x, car.pos.y, sample);
    expect(sample.s).toBeLessThan(FLYOVER.halfM);
  });

  it('never pushes a level 0 car crossing the deck along the spine', () => {
    const out = new THREE.Vector2();
    for (let lateral = -FLYOVER.curbM - 8; lateral <= FLYOVER.curbM + 8; lateral += 0.5) {
      const car = placed(0, lateral, 0);
      car.angle = Math.PI / 2;
      expect(streetOverpassCollide(car, out)).withContext(`${lateral}`).toBeNull();
    }
  });

  it('cuts sight between a level 0 car beside the ramp body and a level 1 car', () => {
    const ground = placed(5, 3, 0), deck = placed(10, 0, 1);
    expect(flyoverLevelCut(ground, deck)).toBeTrue();
    expect(flyoverLevelCut(deck, ground)).toBeTrue();
    expect(flyoverLevelCut(ground, placed(10, 0, 0))).toBeFalse();
    expect(flyoverLevelCut(placed(5, FLYOVER.curbM + FLYOVER_WALL_M + 1, 0), deck)).toBeFalse();
  });

  it('blocks walkers on the ramp body and abutment face but not under the deck or on the spine', () => {
    const r = 0.6;
    expect(streetOverpassBlocks(...at(FLYOVER.halfM + 40, 0), r)).toBeTrue();
    expect(streetOverpassBlocks(...at(0, 0), r)).toBeFalse();
    expect(streetOverpassBlocks(...at(FLYOVER.halfM - 0.3, 0), r)).toBeTrue();
    expect(streetOverpassBlocks(...at(5, 6), r)).toBeFalse();
    expect(streetOverpassBlocks(...at(flyoverToeM(FLYOVER) - 3, 0), r)).toBeFalse();
    expect(streetOverpassBlocks(...at(FLYOVER.halfM + 40, FLYOVER.curbM + FLYOVER_WALL_M + r + 0.2), r)).toBeFalse();
  });

  it('eases the ramp parapet up from the coping top to its full height over six metres', () => {
    const rails: { d: number; lift: number; outer: number }[] = [];
    for (const piece of overpassTile(FLYOVER)) for (const box of piece.boxes) {
      const s = (box.x - FLYOVER.cx) * FLYOVER.dx + (box.z - FLYOVER.cz) * FLYOVER.dz;
      if (box.width !== 0.3 || s <= FLYOVER.halfM || (box.x - FLYOVER.cx) * -FLYOVER.dz + (box.z - FLYOVER.cz) * FLYOVER.dx < 0) continue;
      const top = box.y + box.height * Math.cos(box.pitch) / 2, reach = box.length * Math.cos(box.pitch) / 2;
      const lift = (at: number, y: number): number => y - (flyoverProfile(FLYOVER.halfM, at).y + TOP_LIFT + 0.08);
      rails.push({ d: s, lift: lift(s, top), outer: lift(s + reach, top + Math.sin(box.pitch) * box.length / 2) });
    }
    rails.sort((a, b) => b.d - a.d);
    expect(rails.length).toBeGreaterThan(4);
    expect(Math.abs(rails[0]!.outer)).toBeLessThan(0.05);
    rails.slice(1).forEach((rail, k) => expect(rail.lift).toBeGreaterThanOrEqual(rails[k]!.lift - 0.02));
    expect(rails[rails.length - 1]!.lift).toBeCloseTo(0.95, 1);
  });

  it('starts the drawn ramp parapet where the collider starts', () => {
    const station = flyoverToeM(FLYOVER) - Math.sqrt(2 * FLYOVER_CURVE_M * FLYOVER_BODY_Y / FLYOVER_GRADE);
    expect(flyoverProfile(FLYOVER.halfM, station).y).toBeCloseTo(FLYOVER_BODY_Y, 6);
    let outermost = 0;
    for (const piece of overpassTile(FLYOVER)) for (const box of piece.boxes) {
      if (box.width !== 0.3) continue;
      const s = Math.abs((box.x - FLYOVER.cx) * FLYOVER.dx + (box.z - FLYOVER.cz) * FLYOVER.dz);
      if (s <= FLYOVER.halfM) continue;
      outermost = Math.max(outermost, s + box.length * Math.cos(box.pitch) / 2);
    }
    expect(Math.abs(outermost - station)).toBeLessThan(0.1);
  });
});
