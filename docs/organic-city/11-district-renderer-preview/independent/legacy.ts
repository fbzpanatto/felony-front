import '@angular/compiler';
import { createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import * as THREE from 'three';
import { GraphicsService } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/services/graphics.service';
import { CityService } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/services/city.service';
import { AssetsService } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/services/assets.service';
import { PostProcessingService } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/services/post-processing.service';
import { GameStateService } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/services/game-state.service';
import { guestWorldForStart } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/models/guest-world';

function hashBytes(array: ArrayBufferView | undefined) {
  let hash = 2166136261;
  if (array) for (const byte of new Uint8Array(array.buffer, array.byteOffset, array.byteLength)) hash = Math.imul(hash ^ byte, 16777619);
  return hash >>> 0;
}

async function assess() {
  const env = createEnvironmentInjector([AssetsService, GameStateService, PostProcessingService], null as never);
  const graphics = runInInjectionContext(env, () => new GraphicsService());
  graphics.init(document.querySelector('canvas')!);
  graphics.setQuality('high');
  const state = env.get(GameStateService);
  const city = new CityService(graphics, state, env.get(AssetsService));
  city.init(graphics.scene);
  await city.kitSettled();
  city.reset(guestWorldForStart(true, '?organicPilot=1&worldSeed=1234567890abcdef1234567890abcdef', 0));
  const keys = ['0,12', '0,13', '0,14', '0,15'];
  for (let i = 0; i < 600 && !keys.every(key => city.chunks.has(key)); i++) city.update(0, 1080);
  if (keys.some(key => !city.chunks.has(key))) throw Error('Legacy stream failed to settle');
  const chunks = keys.map(key => {
    const ch = city.chunks.get(key)!;
    const batches = ch.ownedBatches.map(batch => {
      const attrs = Object.entries(batch.geometry.attributes).map(([name, value]) => [name, value.count, hashBytes(value.array)]);
      const matrix = new THREE.Matrix4();
      const transforms = Array.from({length: batch.instanceCount}, (_, i) => batch.getMatrixAt(i, matrix).elements.slice());
      return { attrs, index: hashBytes(batch.geometry.index?.array), transforms, material: String((batch.material as THREE.Material).name) };
    });
    const ground = ch.group.children.filter(node => node instanceof THREE.Mesh && node.geometry === graphics.geo['roadPlane']);
    if (ground.length !== 1) throw Error(`Expected one legacy plane in ${key}, saw ${ground.length}`);
    return { key, batches, groundCount: ground.length, lotCount: ch.group.userData['lotes'].length, solidCount: ch.group.userData['solidos'].length };
  });
  graphics.updateSky(11, 0, 1080, city.chunks);
  for (let i = 0; i < 120; i++) graphics.updateCamera(1 / 60, 0, 1080, 0, 0, false);
  graphics.render();
  return { chunks, gameStarted: state.isGameStarted() };
}

Object.assign(window, { independentResult: assess() });
