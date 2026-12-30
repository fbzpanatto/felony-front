import * as T from 'three';
import { BODY_KITS, KIT_CARS, supportsBodyKits } from '../../../../models/body-kit';
import { VEHICLE_SPECS } from '../../../../models/street-config';
import { Vehicle } from '../../../../models/vehicle';
import { PAINT, VEHICLE_PAINTS } from '../../../../models/vehicle-paints';
import { newStoredVehicle } from '../../../garage/stored-vehicle';
import { PlayerReflections } from '../../../graphics/player-reflections';
import { MUSCLE_COBRA_PAINT } from '../../factory/vehicle-mix';
import { wheelSlotsFor } from '../../factory/wheels';
import type { Exhaust } from '../../car-rears';
import { mountExhaust, PIPES } from '../../exhaust-pipes';
import { CLEARCOAT_ROUGHNESS_MIN, PAINT_FINISH } from '../finish';
import { getStylizedRigModule } from '../registry';
import { archWidth, profiles } from './profiles';
import { solidPaint } from './paint';
import { BodyKitPreview } from './preview';
import { mountBodyKit, repaintBodyKit, syncBodyKit } from './live';

describe('Workshop fleet', () => {
  it('offers kits on passenger cars, including the taxi and pickup, excluding all police vehicles, the Deora and the Mach 6', () => {
    expect(BODY_KITS).toEqual(['Original','Street','Sport'] as const);
    for (const [type,spec] of Object.entries(VEHICLE_SPECS)) {
      const eligible = spec.cls === 'car' && !['interceptor','interceptor-c5','swat','deora','mach6'].includes(type);
      expect(supportsBodyKits(type)).withContext(type).toBe(eligible);
    }
    expect(supportsBodyKits(undefined)).toBeFalse();
    expect(supportsBodyKits('unknown')).toBeFalse();
  });

  it('keeps each body aligned to the catalog axles, with ground clearance and shared geometry', () => {
    for (const type of KIT_CARS) {
      if (type === 'gol') continue;
      const root = new T.Group();
      const rig = new BodyKitPreview(type,root,[],[]);
      const profile = profiles[type];
      for (const slot of wheelSlotsFor(type,VEHICLE_SPECS[type])) {
        const end = slot.front ? profile.front : profile.rear;
        expect(Math.abs(end[0]-Math.abs(slot.z)*1000)).withContext(type).toBeLessThan(2);
        expect(Math.abs(end[1]-slot.r*1000)).withContext(type).toBeLessThan(2);
      }
      for (const kit of BODY_KITS) {
        if (kit === 'Original') continue;
        rig.show(kit,PAINT.blue);
        const parts = root.children[0];
        const bounds = new T.Box3().setFromObject(parts,true);
        const limit = ['kaido','fuoco','countach'].includes(type) ? 0 : kit === 'Street' ? .12 : .16;
        expect(bounds.max.x-bounds.min.x).withContext(type+' '+kit).toBeLessThanOrEqual(VEHICLE_SPECS[type].wid+limit);
        expect(bounds.min.y).withContext(type).toBeGreaterThan(.035);
        expect(bounds.max.z).withContext(type).toBeGreaterThan(profile.front[4]/1000);
        expect(-bounds.min.z).withContext(type).toBeGreaterThan(profile.rear[4]/1000);
        const meshes = parts.children as T.Mesh[];
        expect(meshes.length).toBe(2);
        rig.show(kit,PAINT.red);
        expect(root.children.length).toBe(1);
        expect((root.children[0].children[0] as T.Mesh).geometry).toBe(meshes[0].geometry);
      }
      rig.show('Original',PAINT.red);
      expect(root.children.length).toBe(0);
    }
  });

  it('blows the nitro through the pipes of the kit and hides the factory ones', () => {
    for (const type of KIT_CARS) {
      const root = new T.Group();
      mountExhaust(type,root);
      const factory = root.getObjectByName(PIPES);
      const preview = new BodyKitPreview(type,root,[],[]);
      for (const kit of ['Street','Sport'] as const) {
        preview.show(kit,PAINT.blue);
        const own = root.getObjectByName(type+'-kit-'+kit)!.userData['exhaust'] as Exhaust | undefined;
        expect(!own).withContext(type+' '+kit).toBe(type === 'countach');
        for (const [x,y,z,r] of own?.tips ?? []) {
          expect(Math.abs(x)).withContext(type+' '+kit+' x').toBeLessThan(1.3);
          expect(y-r).withContext(type+' '+kit+' y').toBeGreaterThan(.05);
          expect(z).withContext(type+' '+kit+' z').toBeLessThan(own?.aim ? -.6 : -1.9);
        }
        if (factory) expect(factory.visible).withContext(type+' '+kit).toBe(!own);
      }
      preview.show('Original',PAINT.blue);
      expect(root.children).toEqual(factory ? [factory] : []);
      if (factory) expect(factory.visible).withContext(type).toBeTrue();
    }
  });

  it('applies the player reflection pass only to painted panels across kit swaps and repaints', () => {
    const reflections = new PlayerReflections();
    const sky = new T.ShaderMaterial();
    try {
      for (const type of KIT_CARS) {
        const root = new T.Group();
        const preview = new BodyKitPreview(type,root,[],[]);
        for (const [kit,color] of [['Street',PAINT.blue],['Sport',PAINT.blue],['Sport',PAINT.red]] as const) {
          preview.show(kit,color);
          const [panel,trim] = root.children[0].children as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>[];
          const source = panel.material, detail = trim.material;
          if (type === 'dmc') {
            expect(source.roughness).toBe(PAINT_FINISH.roughness);
            expect(source).not.toBeInstanceOf(T.MeshPhysicalMaterial);
          } else {
            expect(source).withContext(type).toBeInstanceOf(T.MeshPhysicalMaterial);
            const paint = source as T.MeshPhysicalMaterial;
            expect(paint.clearcoat).toBe(1);
            expect(paint.clearcoatRoughness).toBe(CLEARCOAT_ROUGHNESS_MIN);
            expect(paint.roughness).toBeCloseTo(.42,1);
            expect(paint.metalness).toBeCloseTo(.1,1);
          }
          for (const mode of [undefined,'incoming'] as const) {
            reflections.apply(root,sky,undefined,mode);
            expect(panel.material).withContext(type + ' ' + kit).not.toBe(source);
            expect(trim.material).toBe(detail);
            reflections.restore();
            expect(panel.material).toBe(source);
          }
        }
      }
    } finally {
      reflections.dispose();
      sky.dispose();
    }
  });

  it('keeps the Muscle V8 hood clear and widens its kits progressively within 10 cm per side', () => {
    const root = new T.Group();
    const preview = new BodyKitPreview('muscle',root,[],[]);
    const hood = new T.Raycaster(new T.Vector3(0,2,1.65),new T.Vector3(0,-1,0),0,1.08);
    let width = VEHICLE_SPECS.muscle.wid;
    for (const kit of ['Street','Sport'] as const) {
      preview.show(kit,PAINT.blue);
      const bounds = new T.Box3().setFromObject(root,true);
      const next = bounds.max.x - bounds.min.x;
      expect(next).withContext(kit).toBeGreaterThan(width);
      expect(next).withContext(kit).toBeLessThanOrEqual(VEHICLE_SPECS.muscle.wid + .2);
      expect(hood.intersectObject(root,true)).withContext(kit).toHaveSize(0);
      width = next;
    }
  });

  it('fits a single progressively higher Muscle V8 spoiler below the roof and restores the deck', async () => {
    const spec = VEHICLE_SPECS.muscle;
    const module = getStylizedRigModule('muscle')!;
    const lamps = {head:new T.MeshStandardMaterial(),tail:new T.MeshBasicMaterial(),blinker:new T.MeshBasicMaterial()};
    const {root} = module.build({spec,slots:wheelSlotsFor('muscle',spec),lamps,bodyColor:MUSCLE_COBRA_PAINT});
    await module.ready!();
    const body = root.getObjectByName('body')!;
    const preview = new BodyKitPreview('muscle',root,[],[]);
    const ray = new T.Raycaster(new T.Vector3(0,2,-2.415),new T.Vector3(0,-1,0));
    root.updateMatrixWorld(true);
    const deck = ray.intersectObject(body)[0].point.y;
    expect(deck).toBeLessThan(1.11);
    let height = deck;
    for (const kit of ['Street','Sport'] as const) {
      preview.show(kit,MUSCLE_COBRA_PAINT);
      root.updateMatrixWorld(true);
      const panels = root.getObjectByName('muscle-kit-'+kit)!;
      const top = ray.intersectObject(panels)[0].point.y;
      expect(top).withContext(kit).toBeGreaterThan(height);
      expect(top).withContext(kit).toBeLessThan(spec.hgt);
      height = top;
    }
    preview.show('Original',MUSCLE_COBRA_PAINT);
    expect(ray.intersectObject(root)[0].point.y).toBeCloseTo(deck,4);
  });

  it('keeps the hatch within its catalog width and leaves the lower intake open across the center', () => {
    const root = new T.Group();
    const preview = new BodyKitPreview('hatch',root,[],[]);
    const ray = new T.Raycaster();
    for (const kit of ['Street','Sport'] as const) {
      preview.show(kit,PAINT.silver);
      root.updateMatrixWorld(true);
      const bounds = new T.Box3().setFromObject(root,true);
      expect(bounds.max.x - bounds.min.x).withContext(kit).toBeLessThanOrEqual(VEHICLE_SPECS.hatch.wid);
      const [paint,trim] = root.children[0].children;
      for (const x of [-.3,-.012,0,.012,.3]) {
        ray.set(new T.Vector3(x,.295,3),new T.Vector3(0,0,-1));
        const hit = ray.intersectObjects([paint,trim],false)[0];
        expect(hit?.object === trim && hit.point.z > 2).withContext(kit+' x='+x).toBeTrue();
      }
    }
  });

  it('matches the hatch paint atlas on every kit without tinting other cars sharing the same color', async () => {
    const module = getStylizedRigModule('hatch')!;
    const spec = VEHICLE_SPECS.hatch;
    const lamps = { head:new T.MeshStandardMaterial(), tail:new T.MeshBasicMaterial(), blinker:new T.MeshBasicMaterial() };
    const {root} = module.build({spec,slots:wheelSlotsFor('hatch',spec),lamps,bodyColor:PAINT.silver});
    await module.ready!();
    const body = root.getObjectByName('body') as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
    const {data,width,height} = (body.material.map as T.DataTexture).image;
    if (!data) throw new Error('Missing hatch paint atlas');
    const uv = body.geometry.getAttribute('uv');
    const base = new T.Color(PAINT.silver);
    const reference = (base.r + base.g + base.b) / 3;
    const weights: number[] = [];
    for (let i = 0; i < uv.count; i++) {
      const pixel = Math.floor(uv.getY(i)*height)*width + Math.floor(uv.getX(i)*width);
      const weight = Number(data[4*pixel+3]) / (255*reference);
      if (weight > .4) weights.push(weight);
    }
    expect(weights.length).toBeGreaterThan(0);
    const median = weights.sort((a,b)=>a-b)[Math.floor(weights.length/2)];
    const preview = new BodyKitPreview('hatch',root,[],[]);
    const sedan = new T.Group();
    new BodyKitPreview('sedan',sedan,[],[]).show('Street',PAINT.silver);
    const other = sedan.children[0].children[0] as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
    for (const kit of ['Street','Sport'] as const) {
      for (const color of VEHICLE_PAINTS.hatch) {
        preview.show(kit,color);
        const shell = root.getObjectByName('hatch-kit-'+kit)!.children[0] as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
        expect(shell.material).not.toBe(other.material);
        expect(shell.material.vertexColors).toBeTrue();
        expect(shell.material.color.getHex()).toBe(color);
        const tint = shell.geometry.getAttribute('color');
        let maxError = 0;
        for (let i = 0; i < tint.count; i++) {
          maxError = Math.max(maxError,Math.abs(tint.getX(i)-median),Math.abs(tint.getY(i)-median),Math.abs(tint.getZ(i)-median));
        }
        expect(maxError).withContext(kit).toBeLessThan(.09);
      }
    }
  });

  for (const type of ['kaido','fuoco','countach','pickup','hatch'] as const) {
    it('mounts after loading, repaints and restores the original running gear of ' + type, async () => {
      const car = new Vehicle('player',type,VEHICLE_PAINTS[type][0],{player:true,instanceId:'mine'});
      const module = getStylizedRigModule(type)!;
      const lamps = { head:new T.MeshStandardMaterial(), tail:new T.MeshBasicMaterial(), blinker:new T.MeshBasicMaterial() };
      const rig = module.build({spec:car.spec,slots:wheelSlotsFor(type,car.spec),lamps,bodyColor:car.color});
      car.mesh = new T.Group();
      car.body = rig.root;
      car.mesh.add(car.body);
      car.wheels = rig.refs.wheels;
      car.frontWheelPivots = rig.refs.frontWheelPivots;
      car.rigSuspension();
      const positions = () => car.wheels.map(w => w.getWorldPosition(new T.Vector3()));
      const stock = positions();
      const widths = car.wheels.map(w=>w.scale.x);
      const stored = newStoredVehicle('mine',type);
      mountBodyKit(car,()=>({...stored,bodyKit:'Sport'}));
      await module.ready!();
      expect(car.body.getObjectByName(type+'-kit-Sport')).toBeDefined();
      for (const kit of ['Street','Sport'] as const) {
        syncBodyKit(car,{...stored,bodyKit:kit});
        car.mesh.updateMatrixWorld(true);
        car.wheels.forEach((wheel,i)=>{
          if (type === 'kaido' || type === 'fuoco' || type === 'countach') {
            expect(wheel.getWorldPosition(new T.Vector3())).toEqual(stock[i]);
            expect(wheel.scale.x).toBe(widths[i]);
            return;
          }
          const box = new T.Box3().setFromObject(wheel,true);
          const edge = Math.max(-box.min.x,box.max.x);
          expect(edge).toBeCloseTo((archWidth(profiles[type],kit,stock[i].z>0)-4)/1000,4);
        });
      }
      car.color = VEHICLE_PAINTS[type][1];
      repaintBodyKit(car);
      const mesh = car.body.getObjectByName(type+'-kit-Sport')!.children[0] as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
      expect(mesh.material.color.getHex()).toBe(solidPaint(type,VEHICLE_PAINTS[type][1]).getHex());
      syncBodyKit(car,stored);
      expect(positions()).toEqual(stock);
      expect(car.body.getObjectByName(type+'-kit-Sport')).toBeUndefined();
    });
  }
});
