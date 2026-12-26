import { provideExperimentalZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { EMPTY, of, Subject } from 'rxjs';
import { AuthApiService } from '../api/auth-api.service';
import { PlayerApiService } from '../api/player-api.service';
import { AuthService } from '../auth.service';
import { CollectiblesService } from '../collectibles.service';
import { ControlsService } from '../game/controls.service';
import type { DriveCameraPreference } from '../game/drive-camera';
import { MOUSE_DEFAULT, type MousePreference } from '../game/mouse-steering';
import { GarageService } from '../garage.service';
import { MissionService } from '../mission.service';
import { PlayerSyncService } from '../player-sync.service';

describe('Driving preferences', () => {
  let controls: ControlsService;
  let auth: AuthService;
  let sync: PlayerSyncService;
  let saves: Subject<void>[];
  let mice: MousePreference[];
  let cameras: DriveCameraPreference[];

  beforeEach(() => {
    saves = [];
    mice = [];
    cameras = [];
    spyOn(Storage.prototype, 'setItem');
    spyOn(Storage.prototype, 'removeItem');
    TestBed.configureTestingModule({ providers: [
      provideExperimentalZonelessChangeDetection(),
      { provide: AuthApiService, useValue: {
        login: () => of({ usuario: { id: 'one' }, token: 'test' }), logout: () => EMPTY,
      } },
      { provide: PlayerApiService, useValue: {
        getPlayerState: () => of({
          garage: { mouseRange: 540, mouseDeadZone: 20, mouseLines: false, camera: { view: 3, follow: false } },
          wallet: { cash: 0, banked: 0 }, missions: [],
        }),
        setDriveCamera: (camera: DriveCameraPreference) => {
          const save = new Subject<void>();
          cameras.push(camera);
          saves.push(save);
          return save;
        },
        setMouse: (mouse: MousePreference) => {
          const save = new Subject<void>();
          mice.push(mouse);
          saves.push(save);
          return save;
        },
      } },
      { provide: GarageService, useValue: { hidratar: () => undefined } },
      { provide: MissionService, useValue: { hidratar: () => undefined } },
      { provide: CollectiblesService, useValue: {} },
    ] });
    sync = TestBed.inject(PlayerSyncService);
    controls = TestBed.inject(ControlsService);
    auth = TestBed.inject(AuthService);
  });

  it('loads the account camera and keeps the latest choice across refreshes until logout', async () => {
    const rig = {
      mountainCameraFollow: signal(true),
      resetCamera: jasmine.createSpy('resetCamera'),
      setDriveCamera: jasmine.createSpy('setDriveCamera'),
    };
    controls.camera.select(rig, 1);
    auth.login('guest@example.invalid', 'test').subscribe();
    await sync.hidratar();
    controls.camera.restore(rig);
    expect(rig.setDriveCamera).toHaveBeenCalledWith(3);
    expect(rig.mountainCameraFollow()).toBeFalse();
    expect(cameras).toEqual([]);
    controls.camera.select(rig, 4);
    controls.camera.select(rig, 2);
    await sync.hidratar();
    rig.setDriveCamera.calls.reset();
    controls.camera.restore(rig);
    expect(rig.setDriveCamera).toHaveBeenCalledOnceWith(2);
    expect(cameras).toEqual([{ view: 4, follow: false }]);
    saves[0].complete();
    expect(cameras[1]).toEqual({ view: 2, follow: false });
    controls.camera.select(rig, 1);
    auth.logout();
    saves[1].complete();
    expect(cameras.length).toBe(2);
    rig.setDriveCamera.calls.reset();
    controls.camera.restore(rig);
    expect(rig.setDriveCamera).not.toHaveBeenCalled();
    expect(rig.mountainCameraFollow()).toBeTrue();
  });

  it('keeps guest settings transient and restores the account choice without saving it again', async () => {
    controls.setMouse({ enabled: true });
    expect(controls.mouseSave()).toBe('session');
    auth.login('guest@example.invalid', 'test').subscribe();
    await sync.hidratar();
    expect(controls.mouse()).toEqual({ enabled: true, range: 540, deadZone: 20, lines: false });
    expect(mice).toEqual([]);
    auth.logout();
    expect(controls.mouse()).toEqual(MOUSE_DEFAULT);
  });

  it('serializes quick changes and discards queued saves after logout', async () => {
    auth.login('guest@example.invalid', 'test').subscribe();
    controls.setMouse({ enabled: true });
    controls.setMouse({ deadZone: 30 });
    const first = { ...MOUSE_DEFAULT, enabled: true }, second = { ...first, deadZone: 30 as const };
    expect(mice).toEqual([first]);
    await sync.hidratar();
    expect(controls.mouse()).toEqual(second);
    saves[0].next();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(mice).toEqual([first, second]);
    controls.setMouse({ lines: false });
    auth.logout();
    saves[1].next();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(mice).toEqual([first, second]);
    expect(controls.mouseSave()).toBe('session');
  });
});
