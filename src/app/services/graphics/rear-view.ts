import { type Camera, Frustum, HalfFloatType, Matrix4, type PerspectiveCamera, type Scene, Vector2, type Vector3, type WebGLRenderer, WebGLRenderTarget } from 'three';
import { cabinView, type Cabin } from '../vehicles/cockpit/cabin-kit';
import type { Mirror } from '../vehicles/cockpit/mirror';
import { animeCoat } from './anime-coat';
import { sceneInk } from './anime-light';
import { AnimeOutput } from './anime-output';
import type { ChunkViewCull } from './chunk-view-cull';
import { sceneDepth } from './ground-light';
import { renderOrigin } from './render-origin';

/** Picture width for each kind of glass: what it takes on screen, as a share of the screen's height, up to a limit (px). */
const WIDE = { inside: { share: 0.68, most: 512 }, outside: { share: 0.3, most: 256 } } as const;

interface Picture {
  readonly raw: WebGLRenderTarget;
  readonly painted: WebGLRenderTarget;
}

const matrix = new Matrix4();
const front = new Frustum();
const spot = new Matrix4();
const screen = new Vector2();
const frustumOf = (camera: Camera, out: Frustum): Frustum =>
  out.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);

/**
 * Draws the world behind the car into the mirrors. Only the glasses on screen count and they take turns, one a frame,
 * after the main picture: the shadows, the matrices and the culled lists of that frame serve both.
 */
export class RearView {
  /** What the mirrors on screen see, so the world keeps those parts too. */
  readonly views: Frustum[] = [];
  private readonly seen: Mirror[] = [];
  private readonly pool: Frustum[] = [];
  private readonly pictures = new WeakMap<Mirror, Picture>();
  private readonly ink = new AnimeOutput();
  private cabin?: Cabin;
  private turn = 0;
  private renderer?: WebGLRenderer;
  private scene?: Scene;
  private cull?: ChunkViewCull;

  clear(): void {
    this.cabin = undefined;
    this.seen.length = this.views.length = 0;
  }

  /** Needs fresh matrices on the eye and on the cabin. */
  aim(cabin: Cabin, eye: PerspectiveCamera): void {
    this.clear();
    this.cabin = cabin;
    frustumOf(eye, front);
    for (const [i, mirror] of cabin.mirrors.entries()) {
      mirror.glass.updateWorldMatrix(false, false);
      if (!front.intersectsObject(mirror.glass)) continue;
      // The far relief is drawn for the distance where the street ends, so both cameras end there.
      if (mirror.camera.far !== eye.far) {
        mirror.camera.far = eye.far;
        mirror.camera.updateProjectionMatrix();
      }
      mirror.camera.updateWorldMatrix(false, false);
      this.seen.push(mirror);
      this.views.push(frustumOf(mirror.camera, this.pool[i] ??= new Frustum()));
    }
  }

  /** `at` in true world coordinates. */
  sees({ x, y, z }: Vector3, radius: number): boolean {
    for (const view of this.views) {
      let inside = true;
      for (const { normal, constant } of view.planes) inside &&= normal.x * (x - renderOrigin.x) + normal.y * y + normal.z * (z - renderOrigin.z) + constant >= -radius;
      if (inside) return true;
    }
    return false;
  }

  /** The job to run once the main picture is done, if any glass is on screen. */
  job(renderer: WebGLRenderer, scene: Scene, cull?: ChunkViewCull): (() => void) | undefined {
    if (!this.seen.length) return undefined;
    this.renderer = renderer;
    this.scene = scene;
    this.cull = cull;
    return this.draw;
  }

  private readonly draw = (): void => {
    const { renderer, scene, cabin } = this;
    if (!renderer || !scene || !cabin) return;
    const i = this.turn++ % this.seen.length, mirror = this.seen[i], { camera, outside } = mirror;
    const { raw, painted } = this.pictureOf(mirror, renderer), anime = animeCoat.value;
    const { shadowMap } = renderer, castShadows = shadowMap.render, target = renderer.getRenderTarget();
    spot.copy(cabinView.value);
    cabinView.value.copy(cabin.root.matrixWorld).invert().multiply(camera.matrixWorld);
    this.cull?.narrow(this.views[i]);
    cabin.root.visible = !outside;
    // A glass that drew itself would read the picture being written.
    for (const { glass } of cabin.mirrors) glass.visible = false;
    shadowMap.render = () => undefined;
    scene.matrixWorldAutoUpdate = false;
    try {
      renderer.setRenderTarget(raw);
      renderer.render(scene, camera);
      if (anime) {
        this.ink.prepare(camera, raw, sceneInk.inkNight.value, renderer.toneMappingExposure);
        this.ink.render(renderer, painted, raw, 0, false);
      }
    } finally {
      renderer.setRenderTarget(target);
      scene.matrixWorldAutoUpdate = true;
      shadowMap.render = castShadows;
      for (const { glass } of cabin.mirrors) glass.visible = true;
      cabin.root.visible = true;
      cabinView.value.copy(spot);
    }
    const { view, painted: finished } = mirror.glass.material.uniforms;
    view.value = (anime ? painted : raw).texture;
    finished.value = anime;
  };

  private pictureOf(mirror: Mirror, renderer: WebGLRenderer): Picture {
    const { share, most } = mirror.outside ? WIDE.outside : WIDE.inside;
    const wide = Math.min(most, Math.round(share * renderer.getDrawingBufferSize(screen).y)), tall = Math.round(wide / mirror.camera.aspect);
    let picture = this.pictures.get(mirror);
    if (!picture) {
      picture = {
        raw: new WebGLRenderTarget(wide, tall, { type: HalfFloatType, stencilBuffer: true, depthTexture: sceneDepth(wide, tall) }),
        painted: new WebGLRenderTarget(wide, tall, { depthBuffer: false }),
      };
      this.pictures.set(mirror, picture);
    }
    picture.raw.setSize(wide, tall);
    picture.painted.setSize(wide, tall);
    return picture;
  }
}
