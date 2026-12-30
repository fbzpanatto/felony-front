import { Scene, type Camera, type Object3D, type WebGLRenderer } from 'three';

/** Layer no camera draws: the effects wait here while the rain covers the ground behind them. */
const WAIT = 7;
const held = new Set<Object3D>();
const stage = new Scene();
stage.matrixWorldAutoUpdate = false;
let picture: Object3D | null = null;

/**
 * Marks light, fire or smoke that hangs in front of the ground. The rain tells wet asphalt by the colour of the picture, so a flame
 * drawn before it leaves a dry hole in the shape of the flame.
 */
export function overRain<T extends Object3D>(effect: T): T {
  held.add(effect);
  return effect;
}

/** Keeps the effects out of the picture of this scene until `drawOverRain`. */
export function holdBack(scene: Object3D): void {
  picture = scene;
  for (const effect of held) effect.layers.set(WAIT);
}

/** Draws them on the wet picture, behind whatever its depth puts in front of them. */
export function drawOverRain(renderer: WebGLRenderer, camera: Camera): void {
  for (const effect of held) {
    effect.layers.set(0);
    if (shown(effect)) stage.children.push(effect);
  }
  if (stage.children.length) renderer.render(stage, camera);
  stage.children.length = 0;
}

function shown(effect: Object3D): boolean {
  let at: Object3D | null = effect;
  while (at?.visible && at !== picture) at = at.parent;
  return !!at?.visible;
}
