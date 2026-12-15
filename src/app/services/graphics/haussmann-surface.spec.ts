import * as THREE from 'three';
import { Placer } from '../city/building-kit';
import { Job } from '../city/facade-parts';
import { SHOP_SOLIDS } from '../../models/palette';
import { haussmannSink } from '../city/styles/haussmann-pilot';
import { buildUnit, ShopSink } from '../city/shophouse';
import { EUROPEAN } from '../city/styles/european';
import { cityBatch } from './facade-lookup';
import { HAUSSMANN_COLORS, HAUSSMANN_GLASS, HAUSSMANN_PLASTER, HAUSSMANN_STONE, HAUSSMANN_SURFACES, HAUSSMANN_WINDOW } from './haussmann-surface';
import { facadeSurfaceUniforms } from './facade-surface';
import { loadFacadeSurface } from '../../../../tools/city-preview/facade-maps';
import { WALL_PLASTER, WALL_SURFACES, wallSurfaceAlpha, wallSurfaceShader } from './wall-surface';

describe('Haussmann surfaces', () => {
  it('keeps stone and plaster variation visible at street-camera scale, including while maps load', async () => {
    await loadFacadeSurface(4);
    const renderer = new THREE.WebGLRenderer();
    renderer.setSize(128, 128);
    const shaderError = jasmine.createSpy('shaderError');
    renderer.debug.onShaderError = shaderError;
    const geometry = new THREE.PlaneGeometry(12, 12);
    const target = new THREE.WebGLRenderTarget(128, 128);
    const camera = new THREE.OrthographicCamera(-6, 6, 6, -6, 0.1, 100);
    camera.position.set(0, 8, 10);
    camera.lookAt(0, 8, 0);
    const ready = facadeSurfaceUniforms.uFacadeReady.value;
    try {
      for (const kind of [HAUSSMANN_STONE, HAUSSMANN_PLASTER]) {
        const material = new THREE.MeshStandardMaterial({ color: 0xbda887, roughness: 0.85 });
        wallSurfaceShader(material, kind);
        const wall = new THREE.Mesh(geometry, material);
        wall.position.y = 8;
        const scene = new THREE.Scene();
        scene.add(wall, new THREE.HemisphereLight(0xffffff, 0xffffff, 2));
        for (const maps of [0, 1]) {
          facadeSurfaceUniforms.uFacadeReady.value = maps;
          renderer.setRenderTarget(target);
          renderer.render(scene, camera);
          const pixels = new Uint8Array(128 * 128 * 4);
          renderer.readRenderTargetPixels(target, 0, 0, 128, 128, pixels);
          const values: number[] = [];
          for (let y = 8; y < 120; y++) for (let x = 8; x < 120; x++) values.push(pixels[(y * 128 + x) * 4]);
          values.sort((a, b) => a - b);
          const spread = values[Math.floor(values.length * 0.95)] - values[Math.floor(values.length * 0.05)];
          expect(spread).withContext(`surface ${kind}, maps ${maps}`).toBeGreaterThanOrEqual(8);
        }
        material.dispose();
      }
      expect(shaderError).not.toHaveBeenCalled();
    } finally {
      facadeSurfaceUniforms.uFacadeReady.value = ready;
      target.dispose(); geometry.dispose(); renderer.dispose();
    }
  });

  it('remaps only finite surface keys while preserving placement, geometry identity and reconstruction', () => {
    const original: unknown[][] = [], improved: unknown[][] = [];
    const record = (out: unknown[][]): ShopSink => ({
      box: (...args) => out.push(args), geo: (...args) => out.push(args),
    });
    const sink = record(original);
    const plan = { type: 'haussmann' as const, rect: { x: 123, z: -48, sx: 20, sz: 18 }, floors: 6 };
    buildUnit(sink, plan, true, -1, 28, true, false, true, EUROPEAN);
    buildUnit(haussmannSink(record(improved)), plan, true, -1, 28, true, false, true, EUROPEAN);
    expect(improved.length).toBe(original.length);
    expect(improved.map(args => args.slice(1))).toEqual(original.map(args => args.slice(1)));
    expect(improved.some(args => args[0] === 'haussmann_shopGlass')).toBeTrue();
    expect(improved.some(args => args[0] === 'windowGlow')).toBeTrue();
    for (const [key, color] of Object.entries(HAUSSMANN_COLORS)) {
      expect(color).toBe(SHOP_SOLIDS[key === 'haussmann_window' ? 'shopGlass' : key.slice('haussmann_'.length)]);
      const batch = cityBatch({ atlas: {} }, key);
      expect(batch.key).toBe('solid');
      expect(batch.color).toBeDefined();
      expect(batch.surface).toBe(WALL_SURFACES[key]);
    }
    const rebuilt: unknown[][] = [];
    buildUnit(haussmannSink(record(rebuilt)), plan, true, -1, 28, true, false, true, EUROPEAN);
    expect(rebuilt).toEqual(improved);
  });

  it('keeps window cores aligned and cached across rotations, joined lots and rebuilds without layout RNG', () => {
    const recipe = EUROPEAN.recipes.haussmann!;
    const random = spyOn(Math, 'random').and.callThrough();
    for (const onZ of [false, true]) for (const dir of [-1, 1]) for (const width of [12, 29, 80]) {
      const draw = (pilot: boolean): unknown[][] => {
        const out: unknown[][] = [];
        const sink: ShopSink = { box: (...args) => out.push(args), geo: (...args) => out.push(args) };
        const p = new Placer(pilot ? haussmannSink(sink) : sink, { x: 120, z: -240, sx: width, sz: 20 }, onZ, dir, 42);
        const job: Job = { p, floors: 6, h: 19.7, wall: 'euWallLime', trim: 'euTrimLime', accent: 'euTrimLime', left: true, right: true, back: true,
          freeLeft: false, freeRight: false, style: EUROPEAN, windowSurface: pilot ? 'haussmann_window' : undefined };
        recipe(job);
        return out;
      };
      const baseline = draw(false), pilot = draw(true);
      expect(pilot.map(args => args.slice(1))).toEqual(baseline.map(args => args.slice(1)));
      expect(pilot.filter(args => args[0] === 'haussmann_window').length).toBe(1);
      random.calls.reset();
      expect(draw(true)).toEqual(pilot);
      expect(random).not.toHaveBeenCalled();
    }
  });

  it('keeps each window free of hash speckle under perspective interpolation', () => {
    const renderer = new THREE.WebGLRenderer();
    const material = new THREE.MeshStandardMaterial();
    wallSurfaceShader(material);
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const batch = new THREE.BatchedMesh(1, 24, 36, material);
    const id = batch.addInstance(batch.addGeometry(geometry));
    batch.setMatrixAt(id, new THREE.Matrix4().compose(new THREE.Vector3(123, 6.65, -48), new THREE.Quaternion(), new THREE.Vector3(19.4, 13.3, 17.4)));
    batch.setColorAt(id, new THREE.Vector4(0.01, 0.02, 0.03, wallSurfaceAlpha(HAUSSMANN_WINDOW)));
    const scene = new THREE.Scene();
    scene.add(batch, new THREE.HemisphereLight(0xffffff, 0x888888, 2));
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
    camera.position.set(140, 12, -12); camera.lookAt(123, 8, -39.3);
    const target = new THREE.WebGLRenderTarget(512, 512);
    renderer.setRenderTarget(target); renderer.render(scene, camera);
    let spread = 0;
    for (let row = 0; row < 2; row++) for (let col = 0; col < 7; col++) {
      const point = new THREE.Vector3(123 - 10 + (col + 0.5) * 20 / 7, 3.7 + (row + 0.13 + 0.75 * 0.75) * 3.2, -39.3).project(camera);
      const pixels = new Uint8Array(3 * 3 * 4);
      renderer.readRenderTargetPixels(target, Math.floor((point.x + 1) * 256) - 1, Math.floor((point.y + 1) * 256) - 1, 3, 3, pixels);
      for (let channel = 0; channel < 3; channel++) {
        const values = Array.from({ length: 9 }, (_, i) => pixels[i * 4 + channel]);
        spread = Math.max(spread, Math.max(...values) - Math.min(...values));
      }
    }
    expect(spread).toBeLessThan(10);
    batch.dispose(); geometry.dispose(); target.dispose(); material.dispose(); renderer.dispose();
  });

  it('renders pilot IDs in one opaque batch and leaves the neighboring original surface pixel-identical', async () => {
    await loadFacadeSurface(4);
    const renderer = new THREE.WebGLRenderer();
    renderer.setSize(128, 64);
    const shaderError = jasmine.createSpy('shaderError');
    renderer.debug.onShaderError = shaderError;
    const material = new THREE.MeshStandardMaterial({ roughness: 0.85 });
    wallSurfaceShader(material);
    const geometry = new THREE.PlaneGeometry(2, 2);
    const batch = new THREE.BatchedMesh(2, 8, 12, material);
    const geoId = batch.addGeometry(geometry);
    const ids = [batch.addInstance(geoId), batch.addInstance(geoId)];
    ids.forEach((id, i) => batch.setMatrixAt(id, new THREE.Matrix4().makeTranslation(i === 0 ? -1.4 : 1.4, 4, 0)));
    const color = new THREE.Color(0xcfc4ae);
    const tint = (id: number, kind: number): void => { batch.setColorAt(id, new THREE.Vector4(color.r, color.g, color.b, wallSurfaceAlpha(kind))); };
    ids.forEach(id => tint(id, WALL_PLASTER));
    const scene = new THREE.Scene();
    scene.add(batch, new THREE.HemisphereLight(0xffffff, 0x888888, 2));
    const camera = new THREE.OrthographicCamera(-3, 3, 1.5, -1.5, 0.1, 100);
    camera.position.set(0, 4, 10); camera.lookAt(0, 4, 0);
    const target = new THREE.WebGLRenderTarget(128, 64);
    const shoot = (): Uint8Array => {
      const pixels = new Uint8Array(128 * 64 * 4);
      renderer.setRenderTarget(target); renderer.render(scene, camera);
      renderer.readRenderTargetPixels(target, 0, 0, 128, 64, pixels);
      return pixels;
    };
    shoot();
    const memory = { ...renderer.info.memory };
    for (const ready of [0, 1]) {
      facadeSurfaceUniforms.uFacadeReady.value = ready;
      tint(ids[1], WALL_PLASTER);
      const before = shoot();
      for (const kind of new Set(Object.values(HAUSSMANN_SURFACES))) {
        tint(ids[1], kind);
        const after = shoot();
        let changed = 0;
        for (let y = 0; y < 64; y++) for (let x = 0; x < 128; x++) {
          const at = (y * 128 + x) * 4;
          if (x < 64) expect(after.slice(at, at + 4)).toEqual(before.slice(at, at + 4));
          else if (after[at] !== before[at] || after[at + 1] !== before[at + 1]) changed++;
        }
        expect(changed).withContext(`surface ${kind}, maps ${ready}`).toBeGreaterThan(32);
      }
    }
    facadeSurfaceUniforms.uFacadeReady.value = 1;
    expect(shaderError).not.toHaveBeenCalled();
    expect(renderer.info.memory).toEqual(memory);
    expect(material.transparent).toBeFalse();
    expect(HAUSSMANN_STONE).not.toBe(HAUSSMANN_GLASS);
    batch.dispose(); geometry.dispose(); target.dispose(); material.dispose(); renderer.dispose();
  });
});
