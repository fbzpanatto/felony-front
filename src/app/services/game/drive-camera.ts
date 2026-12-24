import { Subject } from 'rxjs';
import type { CameraRig } from '../graphics/camera-rig';

type CameraPort = Pick<CameraRig, 'resetCamera' | 'setDriveCamera' | 'mountainCameraFollow'>;
type View = Parameters<CameraRig['setDriveCamera']>[0];
export interface DriveCameraPreference {
  readonly view: View;
  readonly follow: boolean;
}

const DEFAULT_CAMERA: DriveCameraPreference = { view: 0, follow: true };
const DRIFT_ORDER = [0, 1, 2] as const;
const RACE_ORDER = [0, 2, 1] as const;

export class DriveCamera {
  private preference = DEFAULT_CAMERA;
  readonly changes = new Subject<DriveCameraPreference>();

  load(preference?: DriveCameraPreference): void {
    this.preference = preference ?? DEFAULT_CAMERA;
  }

  restore(rig: CameraPort): void {
    rig.resetCamera();
    rig.mountainCameraFollow.set(this.preference.follow);
    if (this.preference.view) rig.setDriveCamera(this.preference.view);
  }

  select(rig: CameraPort, view: View): void {
    rig.setDriveCamera(view);
    if (this.preference.view === view) return;
    this.remember({ ...this.preference, view });
  }

  cycle(rig: CameraPort, mode: 'drift' | 'rally' | 'circuit'): void {
    const order = mode === 'drift' ? DRIFT_ORDER : RACE_ORDER;
    const { view } = this.preference;
    const current = view === 0 || view === 1 ? view : 2;
    this.select(rig, order[(order.indexOf(current) + 1) % order.length]);
  }

  toggleFollow(rig: CameraPort): void {
    const follow = !rig.mountainCameraFollow();
    rig.mountainCameraFollow.set(follow);
    this.remember({ ...this.preference, follow });
  }

  private remember(preference: DriveCameraPreference): void {
    this.preference = preference;
    this.changes.next(preference);
  }
}
