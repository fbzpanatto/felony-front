import { currentAt } from './town-current';
import '../../challenges/mountain/campos-fixture';
import * as THREE from 'three';
import { TownWorld } from './town-world';
import { townGround } from './town-ground';
import { townWaterMesh } from './town-water-mesh';
import { TownPack, type TownFeature, type TownTile } from './town-pack';
import { TownWater } from './town-water';

function valleyPack(features: TownFeature[]) {
  const tiles: TownTile[] = [0,1].map(i => ({
    i, j: 0, minX: i*480-240, minZ: -180, roads: [],
    h: Array.from({ length: 49*37 }, (_, k) => 900 - i*48 - k%49 + 2*Math.floor(k/49)),
  }));
  return new TownPack({
    place: 'campos-town', version: 1, roads: {}, features, tiles, transform: { altitudeOffsetM: 0 },
  }, tiles);
}

function valley(features: TownFeature[]) {
  return new TownWater(valleyPack(features));
}

function finish<T>(steps: Generator<void,T,void>) {
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

describe('Campos water levels', () => {
  it('follows the downhill tangent through reversed segments, a bend and a tile seam', () => {
    const water = valley([
      { kind:'river', name:null, p:[24000,8000,10000,8000] },
      { kind:'river', name:null, p:[30000,-8000,30000,8000,24000,8000] },
    ]);
    for (const x of [180,239.99,240.01,270]) {
      const [u,v] = currentAt(water,x,80);
      expect(u).toBeGreaterThan(0);
      expect(v).toBeCloseTo(0,6);
    }
    const [u,v] = currentAt(water,300,0);
    expect(u).toBeCloseTo(0,6);
    expect(v).toBeLessThan(0);
  });

  it('keeps a narrow diagonal stream above the bed across the tile seam in one draw per tile', () => {
    const pack = valleyPack([{ kind: 'stream', name: null, p: [20000,-10200,28000,-9000] }]);
    const world = new TownWorld(pack);
    const renderer = new THREE.WebGLRenderer();
    const target = new THREE.WebGLRenderTarget(160,64);
    const material = new THREE.MeshStandardMaterial();
    const camera = new THREE.OrthographicCamera(-20,20,8,-8,.1,400);
    const pixels = new Uint8Array(160*64*4);
    renderer.setClearAlpha(0);
    renderer.setRenderTarget(target);
    try {
      for (const i of [0,1]) {
        const tile = pack.tile(i,0)!;
        const ground = finish(townGround(world,tile,material));
        const water = finish(townWaterMesh(world.water,tile,ground.mesh.geometry))!;
        const scene = new THREE.Scene();
        scene.add(water);
        const cx = 220 + i*40;
        camera.position.set(cx,200,-96);
        camera.up.set(0,0,-1);
        camera.lookAt(cx,0,-96);
        renderer.render(scene,camera);
        expect(renderer.info.render.calls).toBe(1);
        renderer.readRenderTargetPixels(target,0,0,160,64,pixels);
        for (let col = 0; col < 160; col++) {
          const x = cx-20+(col+.5)/4, z = -102 + .15*(x-200);
          const row = Math.floor((-88-z)*4);
          expect(pixels[(row*160+col)*4+3]).withContext('stream at ' + x).toBe(255);
          expect(world.water.sample(x,z)!.level-ground.floor(x,z)).toBeGreaterThan(.025);
        }
        ground.mesh.geometry.dispose();
        water.geometry.dispose();
      }
    } finally {
      material.dispose();
      target.dispose();
      renderer.dispose();
    }
  });

  it('grades a single channel through reversed survey segments and a tile boundary', () => {
    const water = valley([
      { kind: 'river', name: null, p: [24000,0,0,0] },
      { kind: 'river', name: null, p: [24000,0,48000,0] },
    ]);
    let last = water.sample(0,0)!.level;
    for (let x = 1; x <= 480; x++) {
      const level = water.sample(x,0)!.level;
      expect(last-level).toBeGreaterThanOrEqual(-1e-8);
      expect(last-level).toBeLessThanOrEqual(.022001);
      expect(water.sample(x,5)!.level).toBeCloseTo(level, 6);
      last = level;
    }
    expect(last).toBeLessThan(water.sample(0,0)!.level);
  });

  it('cuts a level lake across the hillside and leaves distant ground alone', () => {
    const water = valley([{ kind: 'water', name: null, p: [20000,-3000,28000,-3000,28000,3000,20000,3000,20000,-3000] }]);
    expect(currentAt(water,240,0)).toEqual([0,0]);
    const level = water.sample(205,-22)!.level;
    expect(water.sample(270,23)!.level).toBe(level);
    expect(water.shape(240,0,level+3)).toBeLessThan(level);
    expect(water.shape(240,36,level+3)).toBeGreaterThan(level);
    expect(water.shape(240,72,112)).toBe(112);
  });
});
