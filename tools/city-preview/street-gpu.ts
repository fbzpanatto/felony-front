import * as THREE from 'three';
import { CONFIG, QUALITY_PRESETS } from '../../src/app/models/constants';
import { makePilotDaylight, pilotRooms, PILOT_SUN_DIR, samplePilotDaylight } from '../../src/app/models/pilot-daylight';
import { Buckets } from '../../src/app/services/city/buckets';
import { ChunkMesh } from '../../src/app/services/city/chunk-mesh';
import { BatchCuller } from '../../src/app/services/city/batch-cull';
import { LAYER } from '../../src/app/services/city/geometry';
import { buildUnit } from '../../src/app/services/city/shophouse';
import { CENTRAL_OFFICE_FLOORS, CENTRAL_OFFICE_RECT } from '../../src/app/services/city/central-office';
import { LATIN } from '../../src/app/services/city/styles/latin';
import type { GraphicsService } from '../../src/app/services/graphics.service';
import { facadeSurfaceUniforms } from '../../src/app/services/graphics/facade-surface';
import { loadFacadeSurface } from './facade-maps';
import { cityBatch } from '../../src/app/services/graphics/facade-lookup';
import { CENTRAL_OFFICE_GLASS, centralOfficeGlassMaterial } from '../../src/app/services/graphics/glass-surface';
import { CENTRAL_OFFICE_LIGHT, centralOfficeLightMaterial, pilotNightUniforms, pilotWindowGlow } from '../../src/app/services/graphics/pilot-night';
import { applyIsoFrustum, createRenderer, createSceneLights, SunShadowFollow } from '../../src/app/services/graphics/scene-rig';
import { ChunkViewCull } from '../../src/app/services/graphics/chunk-view-cull';
import { ShadowCache } from '../../src/app/services/graphics/shadow-cache';
import { wallSurfaceShader } from '../../src/app/services/graphics/wall-surface';

type Variant = 'standard' | 'finished';

async function benchmark() {
  const width = 1280, height = 720, hour = 15.5;
  const canvas = document.createElement('canvas');
  document.body.append(canvas);
  const renderer = createRenderer(canvas);
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  const gl = renderer.getContext();
  if (!(gl instanceof WebGL2RenderingContext)) throw new Error('WebGL 2 required');
  const extension = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const debug = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = String(gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  if (/swiftshader|llvmpipe|software|lavapipe/i.test(gpu)) throw new Error(`Hardware WebGL required: ${gpu}`);
  if (!extension || !gl.getQuery(extension.TIME_ELAPSED_EXT, extension.QUERY_COUNTER_BITS_EXT)) {
    throw new Error(`WebGL GPU elapsed timer unavailable: ${gpu}`);
  }

  const scene = new THREE.Scene();
  const { sun, hemi, moonFill } = createSceneLights(scene);
  sun.shadow.mapSize.setScalar(QUALITY_PRESETS.high.shadowMap);
  new ShadowCache().install(renderer, sun, scene, new ChunkViewCull());
  const daylight = samplePilotDaylight(hour, makePilotDaylight());
  scene.background = new THREE.Color(daylight.background);
  sun.color.setHex(daylight.sun);
  sun.intensity = daylight.sunPower;
  hemi.color.setHex(daylight.sky);
  hemi.groundColor.setHex(daylight.ground);
  hemi.intensity = daylight.ambient;
  moonFill.intensity = 0;
  pilotNightUniforms.uRooms.value = pilotRooms(hour);
  pilotNightUniforms.uStreet.value = daylight.street;

  const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.83 });
  wallSurfaceShader(solid);
  const windowGlow = new THREE.MeshBasicMaterial({ toneMapped: false });
  pilotWindowGlow(windowGlow);
  const road = new THREE.MeshStandardMaterial({ color: 0x424146, roughness: 0.92 });
  const atlas = { atlas: {} };
  const batchCull = new BatchCuller();
  const plane = new THREE.PlaneGeometry(CONFIG.CHUNK, CONFIG.CHUNK).rotateX(-Math.PI / 2);
  const graphics = {
    geo: { box: new THREE.BoxGeometry(), plane, roadPlane: plane },
    mat: { solid, windowGlow, road, [CENTRAL_OFFICE_GLASS]: centralOfficeGlassMaterial(), [CENTRAL_OFFICE_LIGHT]: centralOfficeLightMaterial() },
    cityBatch: (key: string) => cityBatch(atlas, key),
    pilotAsphalt: () => 'road',
    batchCull,
  } as unknown as GraphicsService;
  const chunkMesh = new ChunkMesh(graphics, []);
  chunkMesh.setScene(scene);

  const street = (variant: Variant) => {
    const counts = { triangles: 0, instances: 0 };
    const groups: THREE.Group[] = [];
    for (const cx of [-1, 0, 1]) {
      const buckets = new Buckets(graphics, true);
      const sink = {
        proceduralOnly: true,
        box: (key: string, x: number, y: number, z: number, w: number, h: number, d: number) => {
          counts.triangles += 12;
          counts.instances++;
          buckets.box(key, x, y, z, w, h, d);
        },
        geo: (key: string, geometry: THREE.BufferGeometry, x: number, y: number, z: number, w: number, h: number, d: number, ry: number) => {
          counts.triangles += geometry.getIndex()!.count / 3;
          counts.instances++;
          buckets.geo(key, geometry, x, y, z, w, h, d, ry);
        },
      };
      buckets.in(LAYER.construcao, () => {
        for (const x of [-20, 20]) for (const side of [-1, 1]) {
          buildUnit(sink, {
            type: 'office', rect: { ...CENTRAL_OFFICE_RECT, x, z: 20 * side }, floors: CENTRAL_OFFICE_FLOORS,
            centralOfficePilot: variant === 'finished',
          }, true, -side, 9 + cx * 4 + x + side, true, true, true, LATIN);
        }
      });
      for (const side of [-1, 1]) buckets.box('centralFloor', 0, 0.10, 23 * side, CONFIG.CHUNK, 0.20, 32);
      const chunk = chunkMesh.montarChunk({ key: `${variant}/${cx}`, cx, cy: 0, arms: 0, bk: buckets, kinds: [], lots: [], chunkServices: [] });
      for (const mesh of chunk.nightMeshes) mesh.visible = daylight.street > 0.08;
      groups.push(chunk.group);
    }
    return { groups, counts };
  };
  const streets = { standard: street('standard'), finished: street('finished') };
  const activate = (variant: Variant): void => {
    for (const key of ['standard', 'finished'] as const) {
      for (const group of streets[key].groups) group.visible = key === variant;
    }
  };

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.5, 550);
  applyIsoFrustum(camera, CONFIG.CAM_ISO_D, width / height);
  const follow = new SunShadowFollow();
  const offset = new THREE.Vector3(...CONFIG.CAM_ISO_OFFSET);
  const focus = new THREE.Vector3();
  const pose = (frame: number): boolean => {
    const step = frame / 95;
    focus.set(-100 + step * 200, 0, -2.3 + 4.6 * step);
    camera.position.copy(focus).add(offset);
    camera.lookAt(focus);
    camera.updateMatrixWorld();
    const refreshed = follow.update(sun, renderer, PILOT_SUN_DIR, focus.x, focus.z, camera);
    batchCull.tick(renderer, camera, sun.shadow.camera, { x: 0, z: 0 }, refreshed);
    return refreshed;
  };
  const nextFrame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
  await loadFacadeSurface(renderer.capabilities.getMaxAnisotropy(), '../../../public/assets/facades/');
  if (!facadeSurfaceUniforms.uFacadeReady.value) throw new Error('Facade textures did not load');
  for (const variant of ['standard', 'finished'] as const) {
    activate(variant);
    await renderer.compileAsync(scene, camera);
    for (let frame = 0; frame < 96; frame += 2) {
      pose(frame);
      renderer.render(scene, camera);
    }
    gl.finish();
    await nextFrame();
  }

  const passes = [];
  for (let round = 0; round < 6; round++) {
    const variants: Variant[] = round % 2 ? ['finished', 'standard'] : ['standard', 'finished'];
    for (const variant of variants) {
      activate(variant);
      pose(0);
      renderer.render(scene, camera);
      gl.finish();
      gl.getParameter(extension.GPU_DISJOINT_EXT);
      const frames = [];
      for (let start = 0; start < 96; start += 4) {
        await nextFrame();
        const pending = [];
        for (let frame = start; frame < start + 4; frame++) {
          const refreshed = pose(frame);
          const timer = gl.createQuery()!;
          gl.beginQuery(extension.TIME_ELAPSED_EXT, timer);
          renderer.render(scene, camera);
          gl.endQuery(extension.TIME_ELAPSED_EXT);
          pending.push({ timer, frame, refreshed });
        }
        gl.flush();
        const last = pending[pending.length - 1].timer;
        for (let wait = 0; !gl.getQueryParameter(last, gl.QUERY_RESULT_AVAILABLE); wait++) {
          if (wait === 120) throw new Error('GPU query did not finish');
          await nextFrame();
        }
        const disjoint = Boolean(gl.getParameter(extension.GPU_DISJOINT_EXT));
        for (const { timer, frame, refreshed } of pending) {
          if (!disjoint) {
            const ms = gl.getQueryParameter(timer, gl.QUERY_RESULT) / 1e6;
            if (!(ms > 0 && Number.isFinite(ms))) throw new Error('Invalid GPU timer result');
            frames.push({ frame, refreshed, ms });
          }
          gl.deleteQuery(timer);
        }
      }
      passes.push({ round, variant, frames });
    }
    document.body.dataset['progress'] = String(round + 1);
  }
  return { renderer: gpu, width, height, hour, officeCount: 12, shadowMap: sun.shadow.mapSize.width,
    buildings: { standard: streets.standard.counts, finished: streets.finished.counts }, passes };
}

void benchmark().then(
  result => { document.body.dataset['result'] = JSON.stringify(result); },
  (error: unknown) => { document.body.dataset['error'] = error instanceof Error ? error.stack : String(error); },
);
