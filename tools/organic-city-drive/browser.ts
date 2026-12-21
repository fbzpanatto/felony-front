import '@angular/compiler';
import { createEnvironmentInjector } from '@angular/core';
import { CONFIG } from '../../src/app/models/constants';
import { perfEnable } from '../../src/app/models/perf-probe';
import { Vehicle } from '../../src/app/models/vehicle';
import { AssetsService } from '../../src/app/services/assets.service';
import { GameStateService } from '../../src/app/services/game-state.service';
import { GraphicsService } from '../../src/app/services/graphics.service';
import { FacadeAtlasBuilder } from './buildings/facade-atlas';
import { buildMaspConcreteTexture, buildPreviewBuildings } from './buildings/materials';
import { PostProcessingService } from '../../src/app/services/post-processing.service';
import { StreetCityChunkSource } from '../../src/app/services/city/organic-street-chunks';
import { VehicleFactoryService } from '../../src/app/services/vehicle-factory.service';
import { makeDriveChecks } from './checks';
import { OrganicDriveRuntime } from './runtime';
import { Pedestrians } from '../../src/app/services/pedestrians/pedestrians';
import { makeStreetChecks } from './street-checks';

const query = new URLSearchParams(location.search);
const status = document.querySelector<HTMLOutputElement>('#status')!;
const keys: Record<string, boolean> = {};
const driveKeys = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space',
  'ShiftLeft', 'ShiftRight', 'KeyE', 'KeyR']);

async function startDrive() {
  const canvas = document.querySelector('canvas')!;
  const injector = createEnvironmentInjector([
    AssetsService, GameStateService, GraphicsService, PostProcessingService,
  ], null as never);
  const graphics = injector.get(GraphicsService);
  const state = injector.get(GameStateService);
  graphics.init(canvas);
  const { ctx, atlas, paintedMats } = graphics.cityAtlas;
  const buildings = new FacadeAtlasBuilder(ctx, atlas, paintedMats);
  buildings.buildAtlas();
  ctx.tex['maspRedConcrete'] = buildMaspConcreteTexture();
  buildPreviewBuildings(buildings);
  graphics.setQuality('high');
  const gl = canvas.getContext('webgl2');
  if (!gl) throw new Error('The Organic development drive requires WebGL2');
  const gpuInfo = gl.getExtension('WEBGL_debug_renderer_info');
  const device = {
    webgl: gl.getParameter(gl.VERSION) as string,
    gpu: gl.getParameter(gpuInfo?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER) as string,
    browser: navigator.userAgent,
    viewport: [innerWidth, innerHeight],
    devicePixelRatio,
  };

  const factory = new VehicleFactoryService(graphics);
  factory.init();
  await factory.glbReady('sedan');
  const createPlayer = () => {
    const sedan = new Vehicle('player', 'sedan', 0x2863a4, { player: true, variant: 0 });
    factory.createMesh(sedan, graphics.scene);
    sedan.mesh.visible = false;
    return sedan;
  };
  const runtime = new OrganicDriveRuntime({ graphics, state, createPlayer }, {
    seed: query.get('seed') ?? undefined, signed: query.get('fixture') === 'signed',
    world: query.get('world') === 'street' ? 'street' : 'organic',
  });

  const walkers = new Pedestrians();
  await walkers.prepare(graphics.scene);
  const update = (dt: number) => runtime.update(dt, keys);
  let walkEpoch = 0;
  let cameraEpoch = 0;
  const render = (dt = CONFIG.FIXED_DT) => {
    const player = runtime.player;
    const visible = runtime.visible;
    player.mesh.visible = visible;
    const focus = visible ? { x: player.pos.x, z: player.pos.y } : runtime.spawnPose;
    if (visible) player.syncMesh(factory.lampMatTail, factory.lampMatBrake, dt);
    if (cameraEpoch !== runtime.epoch) {
      cameraEpoch = runtime.epoch;
      graphics.updateCamera(4, focus.x, focus.z, 0, 0, false, player.angle);
    }
    graphics.updateCamera(dt, focus.x, focus.z, player.vel.x, player.vel.y, false, player.angle, player.roadY);
    graphics.updateSky(11, focus.x, focus.z, runtime.city.chunks);
    if (visible) {
      walkers.update(runtime.sidewalks, graphics.activeCamera, focus.x, focus.z, dt, walkEpoch !== runtime.epoch);
      walkEpoch = runtime.epoch;
    } else walkers.hide();
    graphics.render(dt, visible ? player : null);
    return graphics.renderInfo?.render;
  };

  window.addEventListener('keydown', event => {
    if (!driveKeys.has(event.code)) return;
    event.preventDefault();
    keys[event.code] = true;
    if (event.repeat) return;
    if (event.code === 'KeyE') runtime.recover();
    if (event.code === 'KeyR') {
      runtime.restart();
      graphics.resetCamera();
    }
  });
  window.addEventListener('keyup', event => { keys[event.code] = false; });
  window.addEventListener('blur', () => { for (const key of Object.keys(keys)) keys[key] = false; });

  let request = 0;
  window.addEventListener('pagehide', () => {
    cancelAnimationFrame(request);
    runtime.dispose();
    factory.dispose();
    injector.destroy();
  }, { once: true });

  if (query.get('replay') === '1') {
    status.hidden = true;
    const previous = document.body.lastElementChild;
    perfEnable(true);
    const overlay = document.body.lastElementChild;
    if (overlay !== previous) overlay?.setAttribute('hidden', '');
    const checks = runtime.source instanceof StreetCityChunkSource
      ? makeStreetChecks(runtime, update, render, keys, device)
      : makeDriveChecks(runtime, update, render, keys, graphics, device);
    return { runtime, checks };
  }

  let last = performance.now();
  const frame = (now: number) => {
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    update(dt);
    render(dt);
    const speed = Math.round(runtime.player.groundSpeed() * 3.6);
    const label = `${runtime.status} · ${speed} km/h`;
    if (status.textContent !== label) status.textContent = label;
    request = requestAnimationFrame(frame);
  };
  request = requestAnimationFrame(frame);
  return undefined;
}

if (query.get('world') === 'organic' || query.get('world') === 'street') {
  document.querySelector<HTMLElement>('#start')!.hidden = true;
  document.querySelector<HTMLElement>('#controls')!.hidden = false;
  status.textContent = 'Loading the district…';
  const ready = startDrive();
  if (query.get('replay') === '1') Object.assign(window, { organicCityDrive: ready });
  void ready.catch(error => {
    status.textContent = error instanceof Error ? error.message : String(error);
    console.error(error);
  });
}
