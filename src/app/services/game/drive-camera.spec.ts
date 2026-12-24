import { signal } from '@angular/core';
import { DriveCamera, type DriveCameraPreference } from './drive-camera';

describe('Drive camera', () => {
  const rig = {
    mountainCameraFollow: signal(true),
    resetCamera: jasmine.createSpy('resetCamera'),
    setDriveCamera: jasmine.createSpy('setDriveCamera'),
  };
  let camera: DriveCamera;
  let changes: DriveCameraPreference[];

  beforeEach(() => {
    rig.mountainCameraFollow.set(true);
    rig.resetCamera.calls.reset();
    rig.setDriveCamera.calls.reset();
    camera = new DriveCamera();
    changes = [];
    camera.changes.subscribe(value => changes.push(value));
  });

  it('restores every view on each attempt without saving a menu reset or a temporary orbit', () => {
    for (const view of [0, 1, 2, 3, 4] as const) {
      camera.load({ view, follow: true });
      camera.restore(rig);
      rig.resetCamera();
      rig.mountainCameraFollow.set(false);
      rig.setDriveCamera.calls.reset();
      camera.restore(rig);
      if (view) expect(rig.setDriveCamera).toHaveBeenCalledOnceWith(view);
      else expect(rig.setDriveCamera).not.toHaveBeenCalled();
      expect(rig.mountainCameraFollow()).toBeTrue();
    }
    expect(changes).toEqual([]);
  });

  it('keeps explicit follow settings across view changes and retries', () => {
    camera.select(rig, 1);
    camera.toggleFollow(rig);
    camera.select(rig, 4);
    camera.select(rig, 4);
    rig.mountainCameraFollow.set(true);
    camera.restore(rig);
    expect(rig.mountainCameraFollow()).toBeFalse();
    expect(changes).toEqual([
      { view: 1, follow: true }, { view: 1, follow: false }, { view: 4, follow: false },
    ]);
  });

  for (const mode of ['drift', 'rally', 'circuit'] as const) {
    it(`preserves the Y key order in ${mode} when entering with a cockpit view`, () => {
      camera.select(rig, 4);
      for (let i = 0; i < 3; i++) camera.cycle(rig, mode);
      expect(changes.map(c => c.view)).toEqual(mode === 'drift' ? [4, 0, 1, 2] : [4, 1, 0, 2]);
    });
  }
});
