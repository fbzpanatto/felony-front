import { supportsBodyKits } from '../../../models/body-kit';
import * as T from 'three';
import { Vehicle } from '../../../models/vehicle';
import type { VehicleType } from '../../../models/types';
import type { PartDef, PartSlot } from '../../../models/part';
import type { VehicleFactoryService } from '../../../services/vehicle-factory.service';
import { wheelSlotsFor } from '../../../services/vehicles/factory/wheels';
import { BayProps } from './props';
import { workshopRoom } from './room';
import { BodyKitPreview, type BodyKit } from '../../../services/vehicles/stylized/body-kits/preview';

const views: Record<PartSlot, number> = {
  engine: 0.73, turbo: 0.92, gearbox: 1.2, chassis: 1.07,
  suspension: 1.97, brake: 1.23, tire: 1.02, nitro: 2.32,
};

export function bayFrame(width: number, height: number, span: number, roof: number) {
  const aspect = width / Math.max(1, height);
  const horizontal = Math.max(span / 0.69, (roof + span * 0.36 + 0.94) * aspect / 0.84);
  return { horizontal, vertical: horizontal / aspect };
}

export type BayAction = 'install' | 'remove' | 'dyno';

export class WorkshopStage {
  private readonly props = new BayProps();
  private readonly scene = new T.Scene();
  private readonly room = workshopRoom(this.scene, this.props);
  private readonly camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 40);
  private readonly bench = new T.Scene();
  private readonly lens = new T.OrthographicCamera(-1.55, 1.55, 1.55, -1.55, 0.1, 20);
  private readonly renderer: T.WebGLRenderer;
  private readonly resize: ResizeObserver;
  private readonly reduced = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly focus = new T.Vector3();
  private readonly target = new T.Vector3();
  private readonly plinth = new T.Group();
  private readonly point = new T.Vector3();
  private readonly benchPivot = new T.Group();
  private model?: Vehicle;
  private kits?: BodyKitPreview;
  private orbit?: number;
  private serial = 0;
  private slot: PartSlot = 'tire';
  private yaw = views.tire;
  private span = 5.9;
  private roof = 1.6;
  private frame = 0;
  private last = 0;
  private turn = 0;
  private action?: { kind: BayAction; start: number };
  private scale = 1;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly factory: VehicleFactoryService) {
    this.renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false });
    this.renderer.autoClear = false;
    this.lens.position.set(0, 2.1, 6);
    this.lens.lookAt(0, 0, 0);
    const key = new T.DirectionalLight(0xfff5e5, 3);
    key.position.set(3, 5, 4);
    this.bench.add(key, new T.HemisphereLight(0xf1faff, 0x8196b9, 2), this.benchPivot, this.plinth);
    this.props.drum(this.plinth, 0x131b25, 0, -1.24, 0, 1.45, 0.47);
    this.props.drum(this.plinth, 0x83eaff, 0, -1.08, 0, 1.47, 0.055);
    this.props.drum(this.plinth, 0x354356, 0, -1, 0, 1.43, 0.1);
    this.resize = new ResizeObserver(() => this.request());
    this.resize.observe(canvas);
    this.select('tire');
  }

  async show(type: VehicleType | undefined, paint: number): Promise<void> {
    const serial = ++this.serial;
    this.model?.dispose(this.scene);
    this.model = undefined;
    this.kits = undefined;
    this.orbit = undefined;
    this.action = undefined;
    this.request();
    if (!type) return;
    await this.factory.glbReady(type);
    if (serial !== this.serial) return;
    const car = new Vehicle('traffic', type, paint, { variant: 0 });
    this.factory.createMesh(car, this.scene);
    this.model = car;
    if (supportsBodyKits(type)) this.kits = new BodyKitPreview(type, car.body, car.wheels, car.frontWheelPivots);
    const bounds = new T.Box3();
    car.mesh.updateMatrixWorld();
    car.mesh.traverseVisible(obj => {
      if (!(obj instanceof T.Mesh) || obj.name === 'underglow') return;
      if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
      bounds.union(obj.geometry.boundingBox.clone().applyMatrix4(obj.matrixWorld));
    });
    const size = bounds.getSize(new T.Vector3());
    this.scale = Math.min(4.75 / Math.max(size.z, car.spec.len), 2.33 / Math.max(size.x, car.spec.wid), 2.2 / Math.max(size.y, 0.1));
    car.mesh.scale.setScalar(this.scale);
    this.roof = Math.max(1.25, size.y * this.scale);
    this.span = Math.max(5.95, Math.hypot(size.z, size.x) * this.scale);
    this.aim();
    this.focus.copy(this.target);
    this.request();
  }

  preview(kit: BodyKit | null, installed: BodyKit = 'Original'): void {
    if (!this.kits || !this.model) return;
    this.kits.show(kit ?? installed, this.model.color);
    this.orbit = kit ? this.orbit ?? 0.85 : undefined;
    this.action = undefined;
    this.aim();
    this.request();
  }

  rotate(radians: number): void {
    if (this.orbit === undefined) return;
    this.orbit += radians;
    this.request();
  }

  private aim(): void {
    const car = this.model;
    if (!car) return;
    if (this.orbit !== undefined) {
      this.target.set(0, 2.6, 0);
      return;
    }
    const { len, wid, hgt } = car.spec;
    const rear = this.slot === 'nitro';
    this.target.set(wid * 0.37, hgt * 0.85, len * (rear ? -0.4 : 0.36));
    if (this.slot === 'gearbox' || this.slot === 'chassis') this.target.set(wid * 0.62, 0.4, 0);
    if (['brake', 'tire', 'suspension'].includes(this.slot)) {
      const axle = wheelSlotsFor(car.type, car.spec).find(w => w.front === (this.slot !== 'suspension') && w.x >= 0);
      if (axle) this.target.set(axle.x + 0.57, axle.y + 0.35, axle.z);
    }
    this.target.multiplyScalar(this.scale);
  }

  select(slot: PartSlot, part?: PartDef): void {
    if (this.slot !== slot) this.action = undefined;
    this.slot = slot;
    this.aim();
    this.benchPivot.clear();
    this.benchPivot.add(this.props.part(slot, part));
    this.turn = this.reduced.matches ? 0 : 1;
    this.request();
  }

  play(kind: BayAction): void {
    if (this.reduced.matches) return;
    this.action = { kind, start: performance.now() };
    this.request();
  }

  private request(): void {
    if (!this.frame) this.frame = requestAnimationFrame(this.draw);
  }

  private readonly draw = (now: number): void => {
    this.frame = 0;
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    const dt = Math.min(0.04, (now - this.last) / 1000);
    this.last = now;
    const ratio = Math.min(window.devicePixelRatio || 1, 1.75, 1800 / w);
    if (this.canvas.width !== Math.floor(w*ratio) || this.canvas.height !== Math.floor(h*ratio)) {
      this.renderer.setDrawingBufferSize(w, h, ratio);
    }
    const ease = this.reduced.matches ? 1 : 1 - Math.exp(-dt * 7);
    const targetYaw = this.orbit ?? views[this.slot];
    const delta = targetYaw - this.yaw;
    this.yaw += Math.atan2(Math.sin(delta), Math.cos(delta)) * ease;
    this.focus.lerp(this.target, ease);
    this.turn = Math.max(0, this.turn - dt * 1.45);
    const phase = this.action ? Math.min(1, (now - this.action.start) / 1350) : 1;
    const stroke = Math.sin(Math.PI * phase) ** 2;
    const dyno = this.action?.kind === 'dyno';
    const lift = 0.39 + stroke * (dyno ? 0.035 : 0.28);
    this.room.position(this.yaw, lift);
    if (this.model) {
      this.model.mesh.position.y = lift + 0.01;
      if (dyno) {
        const angle = 12 * Math.PI * (phase - Math.sin(phase * Math.PI * 2) / (Math.PI * 2));
        for (const wheel of this.model.wheels) wheel.rotation.x = angle;
      }
    }
    this.room.spot.position.copy(this.focus);
    this.room.spot.position.y += lift;
    this.room.spot.intensity = 1.35 + 4 * stroke;
    this.room.spot.color.set(this.action?.kind === 'remove' ? 0xffc870 : 0x85efff);
    const preview = this.orbit !== undefined;
    const { horizontal, vertical } = preview
      ? bayFrame(w, h, this.span * .87, this.roof + .15)
      : bayFrame(w, h, this.span, this.roof);
    const camera = this.camera;
    const offset = preview ? 0 : horizontal * 0.085;
    camera.left = -horizontal/2 + offset;
    camera.right = horizontal/2 + offset;
    camera.top = vertical/2;
    camera.bottom = -vertical/2;
    camera.updateProjectionMatrix();
    const y = this.roof * 0.5 + 0.38;
    camera.position.set(11*Math.sin(this.yaw), y + (preview ? 2.3 : 4), 11*Math.cos(this.yaw));
    camera.lookAt(0, y, 0);
    const r = this.renderer;
    r.setViewport(0, 0, w, h);
    r.clear();
    r.render(this.scene, camera);
    if (this.action || this.turn || Math.abs(Math.sin(delta / 2)) > 0.0005 || this.focus.distanceToSquared(this.target) > 0.00001) this.request();
    if (preview) return;
    const size = Math.min(w*0.26, h*0.46);
    const remove = this.action?.kind === 'remove';
    const transfer = !dyno && phase < 1;
    this.plinth.visible = true;
    this.benchPivot.visible = !transfer;
    this.benchPivot.position.y = 0;
    this.benchPivot.rotation.y = -0.56 + this.turn ** 2 * 1.65;
    r.clearDepth();
    r.setViewport(w-size, 0, size, size);
    r.render(this.bench, this.lens);
    if (transfer) {
      const t = T.MathUtils.smoothstep(remove ? 1 - phase : phase, 0.05, 0.94);
      const point = this.point.copy(this.room.spot.position).project(camera);
      const x = T.MathUtils.lerp(w - size/2, (point.x + 1)*w/2, t);
      const y = T.MathUtils.lerp(size/2, (point.y + 1)*h/2, t) + 0.14*h*Math.sin(Math.PI*t);
      const diameter = size * (1 - t);
      this.benchPivot.rotation.y += t * 4;
      this.plinth.visible = false;
      this.benchPivot.visible = true;
      if (diameter > 1) {
        r.clearDepth();
        r.setViewport(x - diameter/2, y - diameter/2, diameter, diameter);
        r.render(this.bench, this.lens);
      }
    }
    if (phase >= 1) this.action = undefined;
  };

  dispose(): void {
    this.serial++;
    this.resize.disconnect();
    cancelAnimationFrame(this.frame);
    this.model?.dispose(this.scene);
    this.room.dispose();
    this.props.dispose();
    this.renderer.dispose();
  }
}
