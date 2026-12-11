import * as THREE from 'three';
import { SIDEWALK_H } from '../../models/city-levels';
import { CONFIG } from '../../models/constants';
import { DRIVE_SIDE } from '../../models/road-profile';
import { generateStreetNetwork } from '../../models/organic-street-network';
import type { GraphicsService } from '../graphics.service';
import { POLE_BASE, SIGNAL, SIGNAL_ARM } from '../graphics/signal-lamp-geometry';
import { advanceSignal, makeSignal, SIGNAL_PHASES } from './signal-controller';
import { Signals } from './signals';
import { streetSignalPole, StreetSignals, type StreetSignalsApi } from './street-signals';
import { buildStreetWorld, DEFAULT_STREET_SEED, type StreetWorld } from './street-world';

const SEEDS = ['00000000000000000000000000000000', '12345678901234567890123456789012', DEFAULT_STREET_SEED];
const graphics = { geo: {}, mat: {}, matSprite: { glow: new THREE.SpriteMaterial() } } as unknown as GraphicsService;
const worlds = new Map<string, StreetWorld>();
function worldOf(seed: string): StreetWorld {
  const current = worlds.get(seed);
  if (current) return current;
  const world = buildStreetWorld({} as GraphicsService, seed);
  worlds.set(seed, world);
  return world;
}

function reachColor(signals: StreetSignalsApi, lane: number, color: 'red' | 'yellow' | 'green'): void {
  signals.reset();
  for (let t = 0; t < 30 && signals.color(lane) !== color; t += 0.1) {
    for (const approach of signals.approaches) signals.demand(approach.lanes[0]!, 5);
    signals.advance(t);
  }
  expect(signals.color(lane)).toBe(color);
}

describe('street signals', () => {
  for (const seed of SEEDS) {
    it(`keeps signals away from roundabouts and mounted pole bases clear of the road on ${seed}`, () => {
      const { signals, lanes, ground } = worldOf(seed);
      const result = generateStreetNetwork(seed);
      if (result.status !== 'ok') throw new Error(result.status);
      const rings = result.network.features.roundabouts ?? [result.network.features.roundabout];
      const ringNodes = new Set(rings.flatMap(ring => ring.nodeIds));
      const ringEdges = new Set(result.network.edges.filter(e => ringNodes.has(e.from) || ringNodes.has(e.to)).map(e => e.id));
      const scene = new THREE.Scene();
      const renderer = new Signals(graphics);
      renderer.initStreet(scene, signals, ground);
      expect(signals.junctionCount).toBeLessThan(lanes.junctions.filter(j => j.kind === 'junction').length / 2);
      for (const a of signals.approaches) {
        const junction = lanes.junctions[a.junction]!;
        const incoming = lanes.paths.filter(p => p.kind === 'lane' && p.succ.some(id => lanes.paths[id]!.junction === a.junction));
        const outgoing = Array.from(junction.paths).flatMap(id => Array.from(lanes.paths[id]!.succ));
        expect(junction.kind).toBe('junction');
        expect(incoming.some(p => ringEdges.has(p.edgeId))).toBeFalse();
        expect(outgoing.some(id => ringEdges.has(lanes.paths[id]!.edgeId))).toBeFalse();
        for (const ring of rings) {
          const distance = (x: number, z: number) => Math.hypot(x - ring.center.x / 100, z - ring.center.z / 100) - ring.radiusCm / 100;
          expect(distance(a.x, a.z)).toBeGreaterThanOrEqual(40);
          for (const id of junction.paths) {
            const path = lanes.paths[id]!;
            expect(path.xs.every((x, i) => distance(x, path.zs[i]!) >= 40)).toBeTrue();
          }
        }
        renderer.updateStreetLights(a.x, a.z, signals);
        const visible = scene.children.filter(head => head instanceof THREE.Group && head.visible);
        const candidates = signals.approaches.filter(other => Math.hypot(a.x - other.x, a.z - other.z) <= CONFIG.CHUNK * 2
          && streetSignalPole(ground, other) !== null);
        expect(visible.length).toBe(candidates.length);
        for (const head of visible) {
          const pole = head.localToWorld(new THREE.Vector3(-DRIVE_SIDE * SIGNAL_ARM, -SIGNAL.headY, 0));
          const reach = POLE_BASE.rBot + 0.3;
          for (const dx of [-reach, -reach / 2, 0, reach / 2, reach]) {
            for (const dz of [-reach, -reach / 2, 0, reach / 2, reach]) {
              expect(ground.sample(pole.x + dx, pole.z + dz)).toBeTrue();
              expect(ground.isRoad).toBeFalse();
              expect(ground.y).toBeCloseTo(SIDEWALK_H, 3);
            }
          }
        }
      }
    });
  }

  it('rejects a junction that enters only the geometric roundabout buffer', () => {
    const { signals, lanes } = worldOf(DEFAULT_STREET_SEED);
    const approach = signals.approaches[0]!;
    const result = generateStreetNetwork(DEFAULT_STREET_SEED);
    if (result.status !== 'ok') throw new Error(result.status);
    const roundabout = { center: { x: Math.round(approach.x * 100), z: Math.round((approach.z + 35) * 100) }, radiusCm: 400, nodeIds: [] };
    const network = { ...result.network, features: { ...result.network.features, roundabouts: [roundabout] } };
    expect(new StreetSignals(lanes, network).approaches.some(a => a.junction === approach.junction)).toBeFalse();
  });

  it('omits the pole when every available placement is on the road', () => {
    const { signals, ground } = worldOf(DEFAULT_STREET_SEED);
    const approach = signals.approaches[0]!;
    spyOn(ground, 'sample').and.callFake(() => { ground.isRoad = true; ground.y = 0; return true; });
    expect(streetSignalPole(ground, approach)).toBeNull();
  });

  it('keeps both one-way pair approaches in phase at otherwise eligible junctions', () => {
    const { lanes } = worldOf(DEFAULT_STREET_SEED);
    const result = generateStreetNetwork(DEFAULT_STREET_SEED);
    if (result.status !== 'ok') throw new Error(result.status);
    const edges = new Map(result.network.edges.map(e => [e.id, e]));
    const network = { ...result.network, nodes: result.network.nodes.filter(n => n.kind !== 'ring'),
      features: { ...result.network.features, roundabouts: [] } };
    const signals = new StreetSignals(lanes, network);
    const paired = signals.approaches.filter(a => edges.get(lanes.paths[a.lanes[0]!]!.edgeId)?.role === 'one-way-pair');
    expect(new Set(paired.map(a => edges.get(lanes.paths[a.lanes[0]!]!.edgeId)?.strokeId)).size).toBe(2);
    expect(paired.every(a => a.axis === 1)).toBeTrue();
    signals.reset();
    for (let t = 0; t <= 24; t += 0.1) {
      signals.demand(paired[0]!.lanes[0]!, 5);
      signals.advance(t);
      expect(signals.color(paired[0]!.lanes[0]!)).toBe(signals.color(paired[1]!.lanes[0]!));
    }
  });

  it('detects a single forward bumper crossing in red, with yellow and the reverse direction excluded', () => {
    const { signals, lanes } = worldOf(DEFAULT_STREET_SEED);
    const a = signals.approaches[0]!, p = lanes.paths[a.lanes[0]!]!;
    const yaw = Math.atan2(a.fx, a.fz), x = p.xs.at(-1)!, z = p.zs.at(-1)!;
    reachColor(signals, p.id, 'red');
    signals.captureFront(x - 3 * a.fx, z - 3 * a.fz, yaw, 1);
    expect(signals.crossedRed(x - a.fx, z - a.fz, yaw, 1)).toBeTrue();
    signals.captureFront(x - a.fx, z - a.fz, yaw, 1);
    expect(signals.crossedRed(x, z, yaw, 1)).toBeFalse();
    signals.captureFront(x, z, yaw, 1);
    expect(signals.crossedRed(x - 4 * a.fx, z - 4 * a.fz, yaw, 1)).toBeFalse();
    reachColor(signals, p.id, 'yellow');
    signals.captureFront(x - 3 * a.fx, z - 3 * a.fz, yaw, 1);
    expect(signals.crossedRed(x - a.fx, z - a.fz, yaw, 1)).toBeFalse();
  });

  it('reuses the actuated demand, green bounds and all-red clearance', () => {
    expect(CONFIG.LIGHT_MAX_GREEN).toBeLessThan(CONFIG.TRAFFIC_LEGIT_MAX);
    const ctl = makeSignal(0, 0);
    ctl.ewAcc++;
    advanceSignal(ctl, CONFIG.LIGHT_MIN_GREEN - 0.1);
    expect(SIGNAL_PHASES[ctl.phase]!.ns).toBe('green');
    ctl.ewAcc++;
    advanceSignal(ctl, CONFIG.LIGHT_MIN_GREEN);
    expect(SIGNAL_PHASES[ctl.phase]!.ns).toBe('yellow');
    advanceSignal(ctl, CONFIG.LIGHT_MIN_GREEN + 1.3);
    expect(SIGNAL_PHASES[ctl.phase]).toEqual(jasmine.objectContaining({ ns: 'red', ew: 'red' }));
    const busy = makeSignal(0, 0);
    for (let t = 1; t < CONFIG.LIGHT_MAX_GREEN; t++) {
      busy.nsAcc++;
      busy.ewAcc++;
      advanceSignal(busy, t);
      expect(SIGNAL_PHASES[busy.phase]!.ns).toBe('green');
    }
    advanceSignal(busy, CONFIG.LIGHT_MAX_GREEN);
    expect(SIGNAL_PHASES[busy.phase]!.ns).toBe('yellow');
  });

  it('rests on arterial green and returns to it when the cross street clears', () => {
    const ctl = makeSignal(0, 0);
    advanceSignal(ctl, 12, true);
    expect(SIGNAL_PHASES[ctl.phase]!.ns).toBe('green');
    ctl.ewAcc++;
    advanceSignal(ctl, 12.1, true);
    expect(SIGNAL_PHASES[ctl.phase]!.ns).toBe('yellow');
    advanceSignal(ctl, 15, true);
    expect(SIGNAL_PHASES[ctl.phase]!.ew).toBe('green');
    advanceSignal(ctl, 19, true);
    expect(SIGNAL_PHASES[ctl.phase]!.ew).toBe('yellow');
    advanceSignal(ctl, 22, true);
    expect(SIGNAL_PHASES[ctl.phase]!.ns).toBe('green');
  });
});
