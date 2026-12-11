import '@angular/compiler';
import { createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { GraphicsService } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/services/graphics.service';
import { CityService } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/services/city.service';
import { AssetsService } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/services/assets.service';
import { PostProcessingService } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/services/post-processing.service';
import { GameStateService } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/services/game-state.service';
import { guestWorldForStart } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/models/guest-world';

async function inspect() {
  const context = createEnvironmentInjector([AssetsService, GameStateService, PostProcessingService], null as never);
  const graphics = runInInjectionContext(context, () => new GraphicsService());
  const state = context.get(GameStateService);
  const canvas = document.querySelector('canvas')!;
  graphics.init(canvas);
  graphics.setQuality('high');
  const city = new CityService(graphics, state, context.get(AssetsService));
  city.init(graphics.scene);
  await city.kitSettled();
  city.reset(guestWorldForStart(true, '?organicPilot=1&worldSeed=1234567890abcdef1234567890abcdef', 0));
  let updates = 0;
  const wanted = ['0,12', '0,13', '0,14', '0,15'];
  while (updates < 600 && !wanted.every(key => city.chunks.get(key)?.group.parent === graphics.scene)) {
    city.update(0, 1080);
    updates++;
  }
  graphics.updateSky(11, 0, 1080, city.chunks);
  for (let i = 0; i < 120; i++) graphics.updateCamera(1/60, 0, 1080, 0, 0, false);
  graphics.render();
  await new Promise<void>(done => requestAnimationFrame(() => done()));
  const gl = graphics.renderer.getContext();
  const rendererInfo = gl.getExtension('WEBGL_debug_renderer_info');
  const mounted = wanted.filter(key => city.chunks.get(key)?.group.parent === graphics.scene);
  if (mounted.length !== wanted.length) throw Error('Missing controls: ' + JSON.stringify({mounted, seen: [...city.chunks.keys()]}));
  return {renderer: rendererInfo && gl.getParameter(rendererInfo.UNMASKED_RENDERER_WEBGL),
    context: gl.getParameter(gl.VERSION), updates, mounted, noGame: !state.isGameStarted(),
    sceneChildren: graphics.scene.children.length, width: canvas.width, height: canvas.height};
}
(window as unknown as {graphicsProbe: Promise<unknown>}).graphicsProbe = inspect();
