import { forestAssets } from '../../places/campos-town/forest-assets';
import { loadPassengers } from '../../places/campos-town/passenger-batch';
import { RallySpectators } from './fafe-spectators';
import { loadCheers } from './fafe-cheers';
import { buildJumpBanks } from './fafe-event';
import { InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, OrthographicCamera, PerspectiveCamera, Scene, Vector3 } from 'three';
import { mountainStage } from './campos-scene';
import { loadFafeLand, woodland } from '../../places/real-road/fafe-land';
import { loadWind } from './fafe-wind';
import { FAFE_VERGE } from './fafe-contact';
import pack from '../../../../../public/assets/places/fafe/v1/survey.json';
import { CONFIG, VEHICLE_SPECS } from '../../../models/constants';
import { DriftRun } from '../drift-run';
import { JumpFlight } from '../jump-flight';
import { mountainRoute } from './campos-route';
import { loadTrack, runSurface } from './mountain-tracks';

describe('Fafe rally stage', () => {
  beforeAll(async () => { await Promise.all([loadTrack('fafe'), loadWind(), loadFafeLand()]); });

  function launch(speed: number, type: 'delta' | 'escort') {
    const route = mountainRoute('fafe', 'down');
    const run = new DriftRun(route, type, VEHICLE_SPECS[type], { linearity: 0, saturation: 100 }, 0xeeeeee, runSurface('fafe'));
    const at = Math.round((pack.stage.jump - 60) / 5), [ax, az] = route.course.gates[at - 1], [bx, bz] = route.course.gates[at];
    const { car } = run;
    car.pos.set(ax, az);
    car.angle = Math.atan2(bx - ax, bz - az);
    car.speed = speed;
    car.vel.set(Math.sin(car.angle) * speed, Math.cos(car.angle) * speed);
    route.support(car);
    let air = 0, landing = 0, apex = 0, before = 0, supportedInAir = 0;
    const { forces } = run.rally!;
    for (let tick = 0; tick < 240; tick++) {
      run.tick('B');
      const ground = route.surfaceSample(car.pos.x, car.pos.y).height;
      if (run.flight!.airborne) {
        air++;
        if (forces.driveGrip || forces.brakeGrip || forces.wheels.some(w => w.grip || w.wheel.normalForce)) supportedInAir++;
      } else if (!landing && air) before = tick;
      apex = Math.max(apex, car.roadY - ground);
      landing = Math.max(landing, run.flight!.landing);
    }
    return { flight: air * CONFIG.FIXED_DT, apex, landing, supportedInAir, landed: before > 0 && !run.flight!.airborne };
  }

  it('connects the surveyed approaches to both tarmac crossings and finishes after Pedra Sentada', () => {
    const route = mountainRoute('fafe', 'down');
    expect(route.course.length / 1000).toBeCloseTo(11.18, 2);
    const { vila, pereira, confurco, jump } = pack.stage;
    expect(vila[1]).toBeLessThan(pereira);
    expect(pereira).toBeLessThan(confurco[0]);
    expect(confurco[1]).toBeLessThan(jump);
    expect(jump).toBeCloseTo(10733, 0);
    expect(route.course.length-jump).toBeGreaterThan(400);
    for (const [a,b] of [vila, confurco]) {
      const at = (m: number) => route.sections.find(s => s.meters >= m)!.p;
      for (const m of [a-3,a+3,(a+b)/2,b-3,b+3]) {
        const p = at(m);
        expect(route.pavedAt!(p.x,p.z)).toBe(m>a && m<b);
      }
    }
  });

  it('keeps the full width around every bend without reversed shoulders', () => {
    const { sections, rails } = mountainRoute('fafe', 'down');
    let width = Infinity, folds = 0, angle = 0;
    for (let i = 1; i < rails.length-1; i++) {
      const a = sections[i], b = sections[i+1], x = (a.p.x+b.p.x)/2, z = (a.p.z+b.p.z)/2;
      angle = Math.max(angle, Math.acos(Math.min(1, a.tx*b.tx + a.tz*b.tz)));
      for (const edge of rails[i]) {
        if (edge.dx*(b.p.x-a.p.x) + edge.dz*(b.p.z-a.p.z) <= 0) folds++;
        width = Math.min(width, Math.abs((x-edge.x)*edge.dz - (z-edge.z)*edge.dx) / Math.sqrt(edge.lengthSq));
      }
    }
    expect(folds).toBe(0);
    expect(width).toBeGreaterThan(3.3 + FAFE_VERGE - .01);
    expect(angle * 180 / Math.PI).toBeLessThan(7);
  });

  it('uses the local wooded approach and open crest from WorldCover', () => {
    const route = mountainRoute('fafe', 'down');
    const wooded = (start: number) => {
      const stations = route.sections.filter(s => s.meters > start && s.meters < start + 800);
      return stations.filter(({ p }) => woodland(p.x,p.z)).length / stations.length;
    };
    expect(wooded(100)).toBeGreaterThan(.5);
    expect(wooded(10250)).toBeLessThan(.15);
  });

  it('fills both jump banks with the game cast behind the tape and reuses the batches', async () => {
    const [cast, source] = await Promise.all([loadPassengers(), loadCheers()]);
    const scene = new Scene(), route = mountainRoute('fafe','down');
    buildJumpBanks(route);
    const crowd = new RallySpectators(source);
    crowd.attach(scene, route);
    const [near, far, flags] = scene.children as InstancedMesh[];
    expect(near.geometry.getAttribute('position').array)
      .toEqual((cast.scene.children[0] as Mesh).geometry.getAttribute('position').array);
    expect(near.geometry.index!.count).toBeLessThanOrEqual(1500 * 3);
    expect(far.geometry.index!.count).toBeLessThan(near.geometry.index!.count / 2);
    expect(near.count).toBeGreaterThan(10);
    const start = near.count + far.count;
    const station = route.sections.find(s => s.meters >= pack.stage.jump)!;
    crowd.update(.1,station.p.x,station.p.z);
    expect(near.count + far.count).toBeGreaterThan(start * 3);
    expect(flags.count).toBeGreaterThan(10);
    const matrix = new Matrix4(), point = new Vector3();
    const points: Vector3[] = [], banks = [0,0];
    let clearance = Infinity, spacing = Infinity;
    for (const mesh of [near, far, flags]) {
      expect(mesh.castShadow).toBeFalse();
      expect(mesh.count).toBeLessThanOrEqual(mesh.instanceMatrix.count);
      if (mesh === flags) continue;
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i,matrix);
        point.setFromMatrixPosition(matrix).add(mesh.position);
        const road = route.sample(point.x,point.z);
        clearance = Math.min(clearance, road.offset);
        if (Math.abs(road.along - pack.stage.jump) < 20) {
          const side = (point.x - station.p.x)*station.tz - (point.z - station.p.z)*station.tx;
          banks[Number(side > 0)]++;
        }
        for (const p of points) spacing = Math.min(spacing, (point.x - p.x)**2 + (point.z - p.z)**2);
        points.push(point.clone());
      }
    }
    expect(clearance).toBeGreaterThan(3.3 + FAFE_VERGE + .8);
    expect(Math.sqrt(spacing)).toBeGreaterThan(.83);
    expect(Math.min(...banks)).toBeGreaterThan(100);
    crowd.detach();
    expect(scene.children.length).toBe(0);
    crowd.attach(scene,route);
    expect(scene.children[0]).toBe(near);
  });

  it('animates hands, hops and flags independently and culls spectators outside the camera', async () => {
    const source = await loadCheers(), scene = new Scene(), route = mountainRoute('fafe','down');
    const crowd = new RallySpectators(source);
    crowd.attach(scene,route);
    const [near, far, flags] = scene.children as InstancedMesh[];
    const station = route.sections.find(s => s.meters >= pack.stage.jump)!;
    const { x, y, z } = station.p;
    crowd.update(.1,x,z,undefined,true);
    const actor = source.actor.clone(), palm = new Vector3();
    const hand = (i: number) => {
      near.getMorphAt(i,actor);
      return actor.getVertexPosition(actor.userData['grip'],palm).clone();
    };
    const before = Array.from({length:near.count}, (_,i) => hand(i));
    const flag = flags.instanceMatrix.array.slice(0,16);
    const heights = before.map((_,i) => near.instanceMatrix.array[16*i+13]);
    crowd.update(.21,x,z,undefined,true);
    expect(before.some(v => v.y > 1)).toBeTrue();
    expect(before.filter((v,i) => hand(i).distanceTo(v) > .04).length).toBeGreaterThan(30);
    const hops = heights.map((h,i) => near.instanceMatrix.array[16*i+13]-h);
    expect(Math.max(...hops)).toBeGreaterThan(.07);
    expect(Math.min(...hops)).toBeLessThan(-.07);
    expect(flags.instanceMatrix.array.slice(0,16)).not.toEqual(flag);
    const all = near.count + far.count;
    const camera = new PerspectiveCamera(60, 1, .1, 160);
    scene.position.set(-x,0,-z);
    camera.position.set(0, y+2, 0);
    camera.lookAt(station.tx, y+2, station.tz);
    crowd.update(.1,x,z,camera);
    expect(near.count + far.count).toBeGreaterThan(0);
    expect(near.count + far.count).toBeLessThan(all);
    const overhead = new OrthographicCamera(-80,80,80,-80,.1,160);
    overhead.position.set(0,y+60,0);
    overhead.lookAt(0,y,0);
    crowd.update(.1,x,z,overhead);
    expect(near.count).toBe(0);
    expect(far.count).toBe(all);
    const empty = route.sections.find(s => s.meters >= 2000)!.p;
    crowd.update(.1,empty.x,empty.z);
    expect(scene.children.every(child => !child.visible)).toBeTrue();
  });

  it('mixes the actual spectators independently of the view and reserves the roar for the jump', async () => {
    const route = mountainRoute('fafe','down'), scene = new Scene();
    const crowd = new RallySpectators(await loadCheers());
    crowd.attach(scene,route);
    function mix(at: number, airborne = false, camera?: PerspectiveCamera) {
      const { p, tx, tz } = route.sections.find(s => s.meters >= at)!;
      crowd.update(.12,p.x,p.z,camera,airborne,Math.atan2(tx,tz));
      return { ...crowd.sound };
    }
    const jump = pack.stage.jump;
    expect(mix(jump - 170).level).toBe(0);
    expect(mix(jump - 110).level).toBeLessThan(mix(jump - 65).level);
    expect(mix(jump - 65).level).toBeLessThan(mix(jump).level);
    expect(mix(jump).level).toBeGreaterThan(mix(pack.stage.pereira).level);
    expect(mix(pack.stage.pereira,true).reaction).toBe(0);
    const normal = mix(jump);
    expect(normal.reaction).toBe(0);
    const hidden = new PerspectiveCamera(40, 1, .1, 1);
    const inAir = mix(jump,true,hidden);
    expect(inAir.level).toBeCloseTo(normal.level,5);
    expect(inAir.reaction).toBeGreaterThan(.6);
    const landing = mix(jump + 20);
    expect(landing.reaction).toBeLessThan(inAir.reaction);
    expect(landing.reaction).toBeGreaterThan(0);
    expect(mix(jump + 175).level).toBe(0);
    crowd.detach();
    expect(crowd.sound.level).toBe(0);
  });

  it('streams rally markers and the right surface across restarts without losing the wind farm', async () => {
    const forest = await forestAssets();
    const materials = { pilotGrass: new MeshStandardMaterial() };
    const stage = mountainStage('fafe', 'down', materials, forest);
    stage.update(...stage.route.course.start);
    const farm = stage.mesh.getObjectByName('Fafe · Parque eólico')!;
    expect(farm.children.length).toBe(2);
    const models = new Set<number>();
    stage.mesh.traverse(mesh => {
      if (!(mesh instanceof Mesh) || mesh.customDepthMaterial !== forest.depth) return;
      const crown = mesh.geometry.getAttribute('crown');
      for (let i=0; i<crown.count; i+=4) {
        const row = crown.getZ(i);
        models.add((row < 0 ? -1-row : row) / 3);
      }
    });
    expect(models.has(0)).toBeFalse();
    expect(models.has(1)).toBeTrue();
    expect(models.has(2)).toBeTrue();
    expect(models.has(3) || models.has(5)).toBeTrue();
    expect(stage.mesh.getObjectByName('Largada')).toBeDefined();
    const station = stage.route.sections.find(s => s.meters >= pack.stage.confurco[0])!;
    stage.update(station.p.x, station.p.z);
    let dirt = 0, asphalt = 0;
    stage.mesh.traverse(mesh => {
      if (!(mesh instanceof Mesh)) return;
      const strip = mesh.geometry.getAttribute('pavement');
      if (!strip) return;
      const colors = mesh.geometry.getAttribute('color');
      for (let i = 0; i < strip.count; i++) {
        if (strip.getW(i) <= 0) continue;
        const sealed = stage.route.tarmac!(strip.getY(i));
        const brown = colors.getX(i) - colors.getZ(i) > .18;
        if (sealed === brown) throw new Error('Wrong surface at ' + strip.getY(i));
        if (sealed) asphalt++;
        else dirt++;
      }
    });
    expect(asphalt).toBeGreaterThan(0);
    expect(dirt).toBeGreaterThan(0);
    stage.update(...stage.route.course.gates.at(-1)!);
    expect(stage.mesh.getObjectByName('Meta')).toBeDefined();
    expect(stage.mesh.getObjectByName('Fafe · Parque eólico')).toBe(farm);
    expect(mountainStage('fafe', 'down', materials, forest)).toBe(stage);
  });

  for (const type of ['delta', 'escort'] as const) it('launches and lands the ' + type + ' at the crest', () => {
    const fast = launch(28,type), slow = launch(10,type);
    expect(fast.flight).toBeGreaterThan(.4);
    expect(fast.apex).toBeGreaterThan(.3);
    expect(fast.landing).toBeGreaterThan(1.5);
    expect(fast.landed).toBeTrue();
    expect(fast.supportedInAir).toBe(0);
    expect(slow.supportedInAir).toBe(0);
    expect(slow.flight).toBeLessThan(fast.flight);
  });

  it('keeps the car on a road that falls slower than gravity', () => {
    const flight = new JumpFlight(), car = { roadY: 0, roadGrade: 0, speed: 20 };
    for (let tick = 0; tick < 600; tick++) {
      car.roadY = -.05 * 20 * tick * CONFIG.FIXED_DT;
      flight.settle(car, CONFIG.FIXED_DT);
      expect(flight.airborne).toBeFalse();
    }
  });
});
