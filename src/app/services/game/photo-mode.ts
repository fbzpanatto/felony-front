import { Injectable, inject, signal } from '@angular/core';
import { InstancedMesh, Material, Mesh, PerspectiveCamera, Raycaster, Vector2, Vector3, type Camera, type Object3D } from 'three';
import { GraphicsService } from '../graphics.service';
import { PostProcessingService } from '../post-processing.service';
import { HoodCamera } from '../graphics/hood-camera';
import { PhotoCamera } from '../graphics/photo-camera';
import { PHOTO_START, type PhotoLook } from '../graphics/photo-look';
import { renderOrigin } from '../graphics/render-origin';
import { drivenGround } from '../vehicles/neon';
import { gamepad } from './gamepad';

/** Keys that move the camera: right, up, ahead, then the turn to the side and up. */
const KEYS: Readonly<Record<string, readonly number[]>> = {
  KeyD: [1, 0, 0, 0, 0], KeyA: [-1, 0, 0, 0, 0], KeyE: [0, 1, 0, 0, 0], KeyQ: [0, -1, 0, 0, 0], KeyW: [0, 0, 1, 0, 0], KeyS: [0, 0, -1, 0, 0],
  ArrowRight: [0, 0, 0, 1, 0], ArrowLeft: [0, 0, 0, -1, 0], ArrowUp: [0, 0, 0, 0, 1], ArrowDown: [0, 0, 0, 0, -1],
};
const SLIDE = 4, TURN = 1.2;

/** Freezes the paused game under a free camera, dresses the picture and saves it. The scene is drawn again only when something changed. */
@Injectable({ providedIn: 'root' })
export class PhotoMode {
  private readonly graphics = inject(GraphicsService);
  private readonly post = inject(PostProcessingService);
  readonly open = signal(false);
  readonly look = signal<Readonly<PhotoLook>>(PHOTO_START);
  /** Point of the screen in focus, or null for the car. */
  readonly spot = signal<Vector2 | null>(null);
  private camera?: PhotoCamera;
  private before?: Camera;
  private changed = true;
  private rough = false;
  private saving?: (saved: boolean) => void;
  private aspect = 0;
  readonly held = new Set<string>();

  start(): void {
    const { graphics } = this, [, car] = graphics.shot;
    const at = car?.mesh?.position ?? graphics.camFocus;
    this.before = graphics.activeCamera;
    this.camera ??= new PhotoCamera(1);
    this.camera.far = this.before instanceof PerspectiveCamera ? this.before.far : graphics.chaseFar;
    this.camera.begin(at.x, at.y, at.z, car?.angle ?? 0, this.walls(at, car?.mesh));
    this.look.set(PHOTO_START);
    this.spot.set(null);
    this.held.clear();
    graphics.updatePlayerMarker(0, false, at.x, at.y, at.z);
    graphics.setActiveCamera(this.camera);
    this.changed = true;
    this.open.set(true);
  }

  /** Tells whether something solid stands between the car and a lens. Trees and other repeated pieces do not count. */
  private walls({ x, y, z }: Vector3, car?: Object3D): (lens: Vector3) => boolean {
    const { x: atX, z: atZ } = renderOrigin, own = new Set<Object3D>(), solid: Object3D[] = [], from = new Vector3(x - atX, y + .8, z - atZ);
    car?.traverse(part => own.add(part));
    this.graphics.scene.traverseVisible(part => {
      if (part instanceof Mesh && !(part instanceof InstancedMesh) && part.material instanceof Material && !part.material.transparent && !own.has(part)) solid.push(part);
    });
    return lens => {
      const way = new Vector3(lens.x - atX, lens.y, lens.z - atZ).sub(from), ray = new Raycaster(from, way.clone().normalize(), 0, way.length());
      return ray.intersectObjects(solid, false).length > 0;
    };
  }

  close(): void {
    if (!this.open()) return;
    this.open.set(false);
    this.post.photo.rest();
    this.post.setSpeedBlur(0, 100, .5, .5);
    // The seat inside the car is set up again only once the game runs. Until then the photo stays on screen.
    if (!this.before || this.before instanceof HoodCamera) return;
    this.graphics.setActiveCamera(this.before);
    this.develop();
  }

  change(look: Partial<PhotoLook>): void {
    this.look.update(now => ({ ...now, ...look }));
    this.changed = true;
  }

  focus(spot: Vector2 | null): void {
    this.spot.set(spot);
    this.changed = true;
  }

  turn(yaw: number, tilt: number): void {
    this.camera?.turn(yaw, tilt);
    this.changed = true;
  }

  approach(factor: number): void {
    this.camera?.approach(factor);
    this.changed = true;
  }

  recenter(): void {
    const { camera } = this, [, car] = this.graphics.shot;
    if (camera) camera.begin(camera.car.x, camera.car.y - .6, camera.car.z, car?.angle ?? 0);
    this.focus(null);
  }

  /** Answers once the picture is on its way to the player's downloads. */
  save(): Promise<boolean> {
    return new Promise(resolve => this.saving = resolve);
  }

  /** Runs in every frame of the paused game. */
  draw(dt: number): void {
    const { camera } = this;
    if (!camera) return;
    this.steer(dt);
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    if (aspect !== this.aspect) this.changed = true;
    this.aspect = aspect;
    if (!this.changed && !this.rough && !this.saving) return;
    const quick = this.changed && !this.saving;
    this.changed = false;
    this.rough = quick;
    const look = this.look(), { at } = drivenGround;
    camera.place(renderOrigin, at && ((x, z) => at(x, z).y), look.zoom, look.roll, aspect);
    const car = camera.subject(renderOrigin), middle = car.clone().project(camera);
    this.post.photo.set(look, camera, car, this.spot(), quick);
    this.post.setSpeedBlur(look.motion / 100, 100, middle.x * .5 + .5, middle.y * .5 + .5);
    this.develop();
    if (this.saving) this.print(this.saving);
    this.saving = undefined;
  }

  private develop(): void {
    const [, ...shown] = this.graphics.shot;
    this.graphics.render(0, ...shown);
  }

  private steer(dt: number): void {
    const move = [gamepad.move.x, 0, -gamepad.move.y, gamepad.sight.x, -gamepad.sight.y];
    for (const code of this.held) KEYS[code]?.forEach((share, i) => move[i] += share);
    const near = (gamepad.drive?.throttle ?? 0) - (gamepad.drive?.brake ?? 0);
    if (near) this.approach(Math.exp(-1.4 * near * dt));
    if (!move.some(Boolean)) return;
    const [right, up, ahead, yaw, tilt] = move;
    this.camera?.slide(right * SLIDE * dt, up * SLIDE * dt, ahead * SLIDE * dt);
    this.turn(-yaw * TURN * dt, tilt * TURN * dt);
  }

  /** The canvas keeps its picture only until the browser shows it, so this must follow the drawing at once. */
  private print(done: (saved: boolean) => void): void {
    this.graphics.renderer.domElement.toBlob(blob => {
      if (!blob) return done(false);
      const link = document.createElement('a'), stamp = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString();
      link.href = URL.createObjectURL(blob);
      link.download = `felony-drift-${stamp.slice(0, 19).replace(/[:T]/g, '-')}.png`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1e4);
      done(true);
    }, 'image/png');
  }
}
