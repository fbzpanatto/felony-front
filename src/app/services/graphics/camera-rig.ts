import { signal } from '@angular/core';
import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import { PostProcessingService } from '../post-processing.service';
import type { GameStateService } from '../game-state.service';
import { BatchCuller } from '../city/batch-cull';
import { renderOrigin } from './render-origin';
import { applyIsoFrustum } from './scene-rig';
import { angleDamp, clamp } from '../../models/utils';
import { ThreatIndicator, ThreatPoint } from './threat-indicator';
import { BustMeter } from './bust-meter';
import { MIN_PERSPECTIVE_ZOOM, MOUNTAIN_FAR, MountainCamera, minimumDriveElevation } from './mountain-camera';
import { THIRD_PERSON_FAR, ThirdPersonCamera } from './third-person-camera';
import { CockpitCamera, CockpitCar } from './cockpit-camera';
import { HOOD_SHINE, playerShine } from './anime-coat';
import { mouseSteering, type MousePreference } from '../game/mouse-steering';

const MIN_CAMERA_ZOOM = 0.30;
const THREAT_SHIFT_MAX = 7;
const CAM_LEAD_SMOOTH = 2.5;
const CAM_LEAD_AHEAD = 0.2;
const CAM_LEAD_FAST = 0.15;
const SPEED_BLUR_FROM = 70 / CONFIG.MS_TO_KMH;
const SPEED_BLUR_RANGE = 90 / CONFIG.MS_TO_KMH;
const CAM_THREAT_SMOOTH = 1.5;
const CAM_ZOOM_SMOOTH = 1.3;

export abstract class CameraRig {
  abstract readonly post: PostProcessingService;
  abstract readonly batchCull: BatchCuller;
  protected abstract readonly gameState: Pick<GameStateService, 'speedBlur'>;
  protected abstract pixelRatio(): number;
  private readonly threatIndicator = new ThreatIndicator();
  private readonly bustMeter = new BustMeter();
  private readonly copIndicator = new ThreatIndicator({ variant: 'cop' });
  private readonly gpsIndicator = new ThreatIndicator({ variant: 'gps', range: Infinity, maxMarks: 1, edgeMargin: 220 });
  private readonly showcasePose = { x: 0, z: 0, angle: 0 };

  public activeCamera!: THREE.Camera;
  chaseFar = THIRD_PERSON_FAR;
  protected spawnViewReady = false;
  get spawnCamera(): THREE.Camera | null { return this.spawnViewReady ? this.activeCamera : null; }
  public isoYaw = 0;
  readonly mountainCameraExperiment = signal(false);
  readonly mountainCameraFollow = signal(true);
  private mountainYaw?: number;
  readonly driveTarget = { value: new THREE.Vector4(0, 0, 0, 0) };
  private readonly mountainView = new MountainCamera(40, 1, 0.5, MOUNTAIN_FAR);
  private readonly cameraBack = new THREE.Vector3();
  private mountainBlend = 0;
  private travelYaw = 0;
  private mountainPitch = 0;
  private draggingOrbit = false;
  private isoYawBeforeMountain?: number;

  toggleDriveCamera(): void {
    if (this.thirdPersonWanted) {
      this.resetCamera();
    } else if (this.mountainYaw === undefined) {
      this.setMountainCamera(this.showcasePose.angle);
    } else {
      this.setMountainCamera();
      this.toggleCamera();
    }
  }

  setDriveCamera(view: 0 | 1 | 2 | 3 | 4): void {
    if (view === 0) return this.resetCamera();
    if (view === 1) {
      if (this.thirdPersonWanted) this.resetCamera();
      if (this.mountainYaw === undefined) this.setMountainCamera(this.showcasePose.angle);
      return;
    }
    this.setMountainCamera();
    this.seatWanted = view === 3 ? 'hood' : view === 4 ? 'cabin' : undefined;
    if (!this.thirdPersonWanted) this.toggleCamera();
  }

  setMountainCamera(heading?: number): void {
    this.spawnViewReady = false;
    if (heading === undefined) {
      if (this.mountainYaw !== undefined && this.isoYawBeforeMountain !== undefined) this.isoYaw = this.isoYawBeforeMountain;
      this.mountainYaw = undefined;
      this.isoYawBeforeMountain = undefined;
    } else {
      if (this.mountainYaw === undefined) {
        this.isoYawBeforeMountain = this.isoYaw;
        const [x, , z] = CONFIG.CAM_ISO_OFFSET;
        this.mountainYaw = this.isoYaw + Math.atan2(z, x);
      } else {
        this.mountainYaw = -Math.PI / 2 - heading;
      }
    }
    this.mountainCameraExperiment.set(this.mountainYaw !== undefined);
    this.mountainBlend = 0;
    this.travelYaw = this.mountainYaw ?? 0;
    this.mountainPitch = 0;
    this.draggingOrbit = false;
  }
  private mouseLookWanted = false;
  protected renderer!: THREE.WebGLRenderer;
  renderInterior(scene: THREE.Scene, camera: THREE.Camera): void {
    this.renderer.render(scene, camera);
  }
  protected camIso!: THREE.OrthographicCamera;
  protected camThirdPerson?: ThirdPersonCamera;
  private thirdPersonWanted = false;
  protected camHood?: CockpitCamera;
  /** How hard the last blows still shake the car. */
  protected get shaking(): number { return 0; }
  private seatWanted?: 'hood' | 'cabin';
  protected get chaseView(): boolean {
    return this.activeCamera === this.camThirdPerson || this.activeCamera === this.camHood;
  }
  protected camD = CONFIG.CAM_ISO_D;
  public userZoomMult = 1.0;
  private userZoomTarget = 1.0;
  private get minZoom(): number { return this.mountainYaw === undefined ? MIN_CAMERA_ZOOM : MIN_PERSPECTIVE_ZOOM; }
  protected camFocus = new THREE.Vector3();
  private pursuitHeat01 = 0;
  private threatX = 0;
  private threatZ = 0;
  private threatW = 0;
  private threatWTarget = 0;
  private threatSX = 0;
  private threatSZ = 0;
  private leadX = 0;
  private leadZ = 0;
  private shakeOffset = new THREE.Vector3();
  private nitroOn = false;
  private readonly _blurCenter = new THREE.Vector3();

  protected initCamera(): void {
    const aspect = window.innerWidth / window.innerHeight;
    this.camIso = new THREE.OrthographicCamera(-this.camD * aspect, this.camD * aspect, this.camD, -this.camD, -100, 2000);
    applyIsoFrustum(this.camIso, this.camD, aspect);
    this.camIso.position.set(CONFIG.CAM_ISO_OFFSET[0], CONFIG.CAM_ISO_OFFSET[1], CONFIG.CAM_ISO_OFFSET[2]);
    this.camIso.lookAt(0, 0, 0);

    this.activeCamera = this.camIso;
  }

  protected bindCameraControls(canvas: HTMLCanvasElement, onSceneClick?: (position: THREE.Vector2) => void): void {
    window.addEventListener('resize', () => {
      this.spawnViewReady = false;
      const w = window.innerWidth, h = window.innerHeight;
      const asp = w / h;
      applyIsoFrustum(this.camIso, this.camD, asp);
      for (const camera of [this.camThirdPerson, this.camHood]) {
        if (!camera) continue;
        camera.aspect = asp;
        camera.updateProjectionMatrix();
      }
      this.renderer.setDrawingBufferSize(w, h, this.pixelRatio());
      this.post.setSize(w, h, this.renderer.getPixelRatio());
    });
    canvas.addEventListener('wheel', (e: WheelEvent) => {
      e.preventDefault();
      if (this.activeCamera === this.camHood) return;
      if (this.activeCamera === this.camThirdPerson) {
        this.camThirdPerson?.zoomBy(Math.exp(e.deltaY * 0.0012));
        return;
      }
      const zoom = Math.max(this.minZoom, this.userZoomTarget) + e.deltaY * 0.0012;
      this.userZoomTarget = THREE.MathUtils.clamp(zoom, this.minZoom, CONFIG.CAM_ISO_ZOOM_MAX);
      this.spawnViewReady = false;
    }, { passive: false });
    let dragPointer: number | undefined;
    let dragX = 0, dragY = 0;
    const dragStart = new THREE.Vector2();
    let dragged = false;
    canvas.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      if (mouseSteering.preference()) return mouseSteering.center();
      dragPointer = e.pointerId;
      this.draggingOrbit = this.mountainYaw !== undefined;
      dragX = e.clientX;
      dragY = e.clientY;
      dragStart.set(e.clientX, e.clientY);
      dragged = false;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch (error) {
        if (!(error instanceof DOMException) || !['InvalidStateError', 'NotFoundError'].includes(error.name)) throw error;
      }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (mouseSteering.preference() || e.pointerId !== dragPointer || !(e.buttons & 1)) return;
      dragged ||= Math.hypot(e.clientX - dragStart.x, e.clientY - dragStart.y) > 5;
      const yaw = (e.clientX - dragX) * 0.006;
      const pitch = (e.clientY - dragY) * 0.006;
      dragX = e.clientX;
      dragY = e.clientY;
      if (!yaw && !pitch) return;
      if (this.draggingOrbit && (!dragged || document.pointerLockElement === canvas)) return;
      this.rotateCamera(yaw, pitch);
    });
    const endDrag = (e: PointerEvent) => {
      if (e.pointerId !== dragPointer) return;
      dragPointer = undefined;
      this.draggingOrbit = false;
    };
    const lockLook = () => this.requestMouseLook();
    canvas.addEventListener('click', lockLook);
    canvas.addEventListener('dblclick', () => { if (!mouseSteering.preference()) this.recenterCamera(); });
    window.addEventListener('keydown', lockLook);
    document.addEventListener('pointerlockchange', () => mouseSteering.configure(mouseSteering.preference(), document.pointerLockElement === canvas));
    document.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== canvas || (!e.movementX && !e.movementY)) return;
      if (mouseSteering.preference()) return mouseSteering.move(e.movementX);
      this.rotateCamera(e.movementX * 0.003, e.movementY * 0.003);
    });
    canvas.addEventListener('pointerup', (e) => {
      if (e.pointerId === dragPointer && !dragged && e.button === 0
        && Math.hypot(e.clientX - dragStart.x, e.clientY - dragStart.y) <= 5
        && document.pointerLockElement !== canvas) {
        const rect = canvas.getBoundingClientRect();
        const x = (e.clientX - rect.left) / rect.width;
        const y = (e.clientY - rect.top) / rect.height;
        if (x >= 0 && x <= 1 && y >= 0 && y <= 1) onSceneClick?.(new THREE.Vector2(x * 2 - 1, 1 - y * 2));
      }
      endDrag(e);
    });
    canvas.addEventListener('lostpointercapture', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('pointerleave', endDrag);
    window.addEventListener('auxclick', (e: MouseEvent) => {
      if (e.button !== 1) return;
      this.userZoomTarget = 1.0;
      this.spawnViewReady = false;
    });
  }

  setMouseLook(wanted: boolean, preference?: MousePreference): void {
    this.mouseLookWanted = wanted;
    const locked = document.pointerLockElement === this.renderer.domElement;
    mouseSteering.configure(wanted ? preference : undefined, locked);
    if (!wanted && locked) document.exitPointerLock();
  }
  private requestMouseLook(): void {
    const canvas = this.renderer.domElement;
    if (!this.mouseLookWanted || !canvas.requestPointerLock || document.pointerLockElement === canvas) return;
    Promise.resolve(canvas.requestPointerLock()).catch(() => undefined);
  }

  getFootMoveForward(direction: THREE.Vector3): void {
    this.activeCamera.getWorldDirection(direction);
  }

  toggleCamera(): void {
    this.thirdPersonWanted = !this.thirdPersonWanted;
    this.mountainCameraExperiment.set(!this.thirdPersonWanted && this.mountainYaw !== undefined);
    this.spawnViewReady = false;
  }

  resetCamera(): void {
    this.driveTarget.value.w = 0;
    this.setMountainCamera();
    this.thirdPersonWanted = false;
    this.seatWanted = undefined;
    this.camThirdPerson?.resetOrbit();
    this.setActiveCamera(this.camIso);
  }

  private setActiveCamera(camera: THREE.Camera): void {
    if (this.activeCamera === camera) return;
    this.activeCamera = camera;
    if (camera !== this.camHood) this.camHood?.leave();
    playerShine.value = camera === this.camHood ? HOOD_SHINE : 1;
    this.spawnViewReady = false;
    this.batchCull.releaseView();
    this.post.setCamera(camera);
  }

  recenterCamera(): void {
    if (this.chaseView) {
      this.camThirdPerson?.resetOrbit();
      this.camHood?.resetOrbit();
      return;
    }
    if (this.mountainYaw !== undefined) {
      this.mountainCameraFollow.set(true);
      this.setMountainCamera(this.showcasePose.angle);
    } else this.isoYaw = 0;
    this.spawnViewReady = false;
  }

  rotateCamera(yaw: number, pitch = 0): void {
    if (this.activeCamera === this.camHood) this.camHood?.orbit(yaw, pitch);
    else if (this.activeCamera !== this.camThirdPerson && this.mountainYaw !== undefined) {
      this.mountainYaw += yaw;
      this.mountainCameraFollow.set(false);
      this.mountainPitch = clamp(this.mountainPitch + pitch, -0.90, 0.72);
    } else if (this.activeCamera === this.camIso) this.isoYaw += yaw;
    else this.camThirdPerson?.orbit(yaw, pitch);
    this.spawnViewReady = false;
  }

  setPursuitFraming(heat01: number, threat: THREE.Vector2 | null): void {
    this.pursuitHeat01 = Math.max(0, Math.min(1, heat01));
    this.threatWTarget = threat ? 1 : 0;
    if (threat) { this.threatX = threat.x; this.threatZ = threat.y; }
  }

  /** Compass bearing (degrees clockwise from north) of the screen's up direction on the ground. */
  viewHeading(): number {
    const e = this.activeCamera.matrixWorld.elements;
    return 180 - Math.atan2(-e[8]!, -e[10]!) * 180 / Math.PI;
  }

  screenPan(dx: number, dz: number): number {
    const e = this.activeCamera.matrixWorld.elements;
    const rx = e[0], rz = e[2];
    const rl = Math.hypot(rx, rz), dl = Math.hypot(dx, dz);
    if (rl < 1e-6 || dl < 1e-6) return 0;
    return (rx * dx + rz * dz) / (rl * dl);
  }

  updateBustMeter(px: number, py: number, pz: number, active: boolean, capture: number, escape: number): void {
    if (this.activeCamera === this.camHood) {
      const spot = this.activeCamera.localToWorld(this._blurCenter.set(0, -1.6, -5));
      px = spot.x + renderOrigin.x;
      py = spot.y;
      pz = spot.z + renderOrigin.z;
    }
    this.bustMeter.update(this.renderer?.domElement, this.activeCamera, px, py, pz, active, capture, escape);
  }

  updateThreatIndicators(threats: readonly ThreatPoint[], px: number, py: number, pz: number, active: boolean, fmt: (m: number) => string): void {
    this.threatIndicator.update(this.renderer?.domElement, this.activeCamera, threats, px, py, pz, active, fmt);
  }

  updateCopIndicators(cops: readonly ThreatPoint[], px: number, py: number, pz: number, active: boolean, fmt: (m: number) => string): void {
    this.copIndicator.update(this.renderer?.domElement, this.activeCamera, cops, px, py, pz, active, fmt);
  }

  updateGpsIndicator(target: readonly ThreatPoint[], icon: string, px: number, py: number, pz: number, active: boolean, fmt: (m: number) => string): void {
    this.gpsIndicator.setIcon(icon);
    this.gpsIndicator.update(this.renderer?.domElement, this.activeCamera, target, px, py, pz, active, fmt);
  }

  protected followPlayer(dt: number, px: number, pz: number, vx: number, vz: number, onFoot: boolean, angle: number, py: number, shadowGroundY: number, menu = false, car?: CockpitCar): void {
    this.showcasePose.x = px;
    this.showcasePose.z = pz;
    this.showcasePose.angle = angle;
    const spd = Math.hypot(vx, vz);

    const lead = Math.max(0, Math.min(1, spd / 45));
    const leadK = 1 - Math.exp(-CAM_LEAD_SMOOTH * dt);
    const leadGain = CAM_LEAD_AHEAD * lead + CAM_LEAD_FAST * lead * lead + 1 / CONFIG.CAM_LERP;
    this.leadX += (vx * leadGain - this.leadX) * leadK;
    this.leadZ += (vz * leadGain - this.leadZ) * leadK;
    let tx = px + this.leadX;
    let tz = pz + this.leadZ;
    if (this.threatW < 0.01) { this.threatSX = this.threatX; this.threatSZ = this.threatZ; }
    const threatK = 1 - Math.exp(-CAM_THREAT_SMOOTH * dt);
    this.threatSX += (this.threatX - this.threatSX) * threatK;
    this.threatSZ += (this.threatZ - this.threatSZ) * threatK;
    this.threatW += (this.threatWTarget - this.threatW) * (1 - Math.exp(-1.0 * dt));
    if (!onFoot && this.threatW > 0.01) {
      const dx = this.threatSX - px, dz = this.threatSZ - pz;
      const d = Math.hypot(dx, dz);
      // Capped so the player car stays well inside the iso frame.
      const shift = Math.min(d * 0.25, THREAT_SHIFT_MAX) * this.threatW;
      if (d > 1e-3) {
        let sx = dx / d * shift, sz = dz / d * shift;
        if (spd > 1) {
          const back = (sx * vx + sz * vz) / spd;
          if (back < 0) { sx -= back * vx / spd; sz -= back * vz / spd; }
        }
        tx += sx; tz += sz;
      }
    }

    const manual = this.mountainYaw !== undefined && !this.mountainCameraFollow();
    if (this.mountainYaw !== undefined) {
      if (spd > 3) {
        const rear = Math.atan2(-vz, -vx);
        this.travelYaw = angleDamp(this.travelYaw, rear, 6, dt);
      }
      if (!this.draggingOrbit && this.mountainCameraFollow() && spd > 3) {
        const next = angleDamp(this.mountainYaw, this.travelYaw, 5, dt);
        this.mountainYaw += clamp(next - this.mountainYaw, -3 * dt, 3 * dt);
      }
      const blend = 1 - Math.exp(-2 * dt);
      this.mountainBlend += (1 - this.mountainBlend) * blend;
      tx -= 4 * this.mountainBlend * Math.cos(this.mountainYaw);
      tz -= 4 * this.mountainBlend * Math.sin(this.mountainYaw);
    }
    const focusFactor = 1 - Math.exp(-CONFIG.CAM_LERP * dt);
    this.camFocus.x += (tx - this.camFocus.x) * focusFactor;
    this.camFocus.z += (tz - this.camFocus.z) * focusFactor;
    this.camFocus.y += (py - this.camFocus.y) * focusFactor;
    const fy = this.camFocus.y;

    this.userZoomMult += (Math.max(this.minZoom, this.userZoomTarget) - this.userZoomMult) * (1 - Math.exp(-8.0 * dt));

    const speedD = CONFIG.CAM_ISO_D * (1 - lead) + CONFIG.CAM_ISO_D_FAST * lead;
    const heatD = CONFIG.CAM_ISO_D + (CONFIG.CAM_ISO_D_FAST - CONFIG.CAM_ISO_D) * this.pursuitHeat01;
    const baseWantD = manual ? CONFIG.CAM_ISO_D : Math.max(speedD, onFoot ? CONFIG.CAM_ISO_D : heatD);
    const wantD = baseWantD * this.userZoomMult;
    this.camD += (wantD - this.camD) * (1 - Math.exp(-CAM_ZOOM_SMOOTH * dt));

    const aspect = window.innerWidth / window.innerHeight;
    this.camIso.near = shadowGroundY ? -1200 : -100;
    if (menu) {
      const compact = window.innerWidth <= 700;
      applyIsoFrustum(this.camIso, CONFIG.CAM_ISO_D / 1.4, aspect, compact ? 0 : .16, compact ? -.18 : -.027);
    } else {
      applyIsoFrustum(this.camIso, this.camD, aspect);
    }

    const [ox, oy, oz] = CONFIG.CAM_ISO_OFFSET;
    const yaw = menu ? .4 : this.isoYaw;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const driftYaw = this.mountainYaw;
    let run = Math.hypot(ox, oz);
    let cameraHeight = driftYaw === undefined ? oy : THREE.MathUtils.lerp(oy, CONFIG.CAM_DRIFT_HEIGHT, this.mountainBlend);
    const pullback = THREE.MathUtils.lerp(3, 1, this.mountainBlend);
    const pitch = manual ? this.mountainPitch : 0;
    const horizon = THREE.MathUtils.smoothstep(-pitch, 0, 0.54);
    const panorama = THREE.MathUtils.smoothstep(-pitch, 0.54, 0.90);
    const halfHeight = THREE.MathUtils.lerp(
      Math.min(this.camIso.top, 32 - 17 * horizon, (54 - 27 * horizon) / aspect),
      Math.min(8.8, 19 / aspect) * (0.75 + 0.25 * this.userZoomMult), panorama
    );
    if (driftYaw !== undefined) {
      const limit = 0.38 * halfHeight * Math.min(1, aspect);
      const offset = Math.hypot(this.camFocus.x - px, this.camFocus.z - pz);
      if (offset > limit) {
        this.camFocus.x = px + (this.camFocus.x - px) * limit / offset;
        this.camFocus.z = pz + (this.camFocus.z - pz) * limit / offset;
      }
    }
    const shift = 0.26 * horizon;
    if (driftYaw !== undefined) {
      const radius = THREE.MathUtils.lerp(Math.hypot(run, cameraHeight), 14, panorama);
      const floor = minimumDriveElevation(radius * pullback, halfHeight * (1 + shift), halfHeight * aspect, CONFIG.TRAFFIC_DESPAWN - 40);
      const base = Math.max(floor, Math.atan2(cameraHeight, run));
      const tilt = pitch < 0 ? THREE.MathUtils.lerp(base, floor, Math.min(1, -pitch / 0.54)) : Math.min(1.4, base + pitch);
      const elevation = THREE.MathUtils.lerp(tilt, 0.36, panorama);
      run = radius * Math.cos(elevation);
      cameraHeight = radius * Math.sin(elevation);
    }
    const cameraX = driftYaw === undefined ? ox * cosY - oz * sinY : run * Math.cos(driftYaw);
    const cameraZ = driftYaw === undefined ? ox * sinY + oz * cosY : run * Math.sin(driftYaw);
    this.camIso.position.set(
      this.camFocus.x - renderOrigin.x + cameraX + this.shakeOffset.x,
      cameraHeight + fy + this.shakeOffset.y,
      this.camFocus.z - renderOrigin.z + cameraZ + this.shakeOffset.z
    );
    this.camIso.lookAt(this.camFocus.x - renderOrigin.x, fy, this.camFocus.z - renderOrigin.z);
    if (this.thirdPersonWanted && !menu) {
      const hood = this.seatWanted && !onFoot && car?.mesh ? this.camHood ??= new CockpitCamera(aspect) : undefined;
      const camera = hood ?? (this.camThirdPerson ??= new ThirdPersonCamera(aspect));
      const far = driftYaw === undefined ? this.chaseFar : MOUNTAIN_FAR;
      if (camera.far !== far) {
        camera.far = far;
        camera.updateProjectionMatrix();
      }
      if (hood) {
        if (this.activeCamera !== hood) hood.settle();
        hood.sit(this.seatWanted === 'cabin');
        hood.follow(car!, vx, vz, dt, this.nitroOn, this.shaking);
        this.camThirdPerson?.resetOrbit();
      } else this.camThirdPerson!.follow(px - renderOrigin.x, py, pz - renderOrigin.z, angle, onFoot, this.shakeOffset, dt, vx, vz);
      this.setActiveCamera(camera);
    } else if (driftYaw !== undefined) {
      const camera = this.mountainView;
      const height = this.camIso.position.y - fy;
      const distance = Math.hypot(run, height);
      camera.position.copy(this.camIso.position).addScaledVector(
        this.cameraBack.set(cameraX, height, cameraZ), pullback - 1
      );
      camera.quaternion.copy(this.camIso.quaternion);
      camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(halfHeight / (distance * pullback)));
      camera.setViewOffset(aspect, 1, 0, -shift, aspect, 1);
      this.setActiveCamera(camera);
    } else if (this.activeCamera !== this.camIso) {
      this.resetCamera();
    }
    this.updateSpeedBlur(dt, px, py, pz, onFoot ? 0 : spd, !onFoot && this.nitroOn);
    const target = this.driveTarget.value;
    if (this.activeCamera === this.mountainView && !menu && !onFoot) {
      target.set(px - renderOrigin.x, py + 1, pz - renderOrigin.z, 1).applyMatrix4(this.activeCamera.matrixWorldInverse);
    } else target.w = 0;
  }

  setNitro(on: boolean) {
    this.nitroOn = on;
  }

  private updateSpeedBlur(dt: number, px: number, py: number, pz: number, spd: number, nitro: boolean): void {
    const fast = THREE.MathUtils.clamp((spd - SPEED_BLUR_FROM) / SPEED_BLUR_RANGE, 0, 1);
    const target = this.gameState.speedBlur() ? fast * (nitro ? 1 : 0.75) : 0;
    this.activeCamera.updateMatrixWorld();
    const c = this._blurCenter.set(px - renderOrigin.x, py, pz - renderOrigin.z).project(this.activeCamera);
    if (this.activeCamera === this.camHood) c.set(0, 0, 0);
    this.post.setSpeedBlur(target, dt, c.x * 0.5 + 0.5, c.y * 0.5 + 0.5);
  }
}
