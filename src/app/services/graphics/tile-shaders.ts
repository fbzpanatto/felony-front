import type { Object3D, Scene } from 'three';

type Warm = (part: Object3D) => Promise<void>;

const warmers = new WeakMap<Scene, Warm>();

export function warmShadersWith(scene: Scene, warm: Warm): void {
  warmers.set(scene, warm);
}

export function warmShaders(scene: Scene, part: Object3D): Promise<void> | undefined {
  return warmers.get(scene)?.(part);
}

/**
 * Builds the shaders of a streamed part before it joins the scene, or its first draw would freeze the frame for them.
 * `rush` is for callers that step the build without giving the browser a turn: waiting there would never end.
 */
export function* shadersReady(scene: Scene, part: Object3D, rush: () => boolean): Generator<void, void, void> {
  let ready = false;
  const warm = warmShaders(scene, part);
  if (!warm) return;
  void warm.then(() => { ready = true; });
  while (!ready && !rush()) yield;
}
