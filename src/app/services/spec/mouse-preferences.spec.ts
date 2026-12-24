import { provideExperimentalZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { EMPTY, of, Subject } from 'rxjs';
import { AuthApiService } from '../api/auth-api.service';
import { PlayerApiService } from '../api/player-api.service';
import { AuthService } from '../auth.service';
import { CollectiblesService } from '../collectibles.service';
import { ControlsService } from '../game/controls.service';
import { GarageService } from '../garage.service';
import { MissionService } from '../mission.service';
import { PlayerSyncService } from '../player-sync.service';

describe('Mouse steering preferences', () => {
  let controls: ControlsService;
  let auth: AuthService;
  let sync: PlayerSyncService;
  let saves: Subject<void>[];
  let ranges: number[];

  beforeEach(() => {
    saves = [];
    ranges = [];
    spyOn(Storage.prototype, 'setItem');
    spyOn(Storage.prototype, 'removeItem');
    TestBed.configureTestingModule({ providers: [
      provideExperimentalZonelessChangeDetection(),
      { provide: AuthApiService, useValue: {
        login: () => of({ usuario: { id: 'one' }, token: 'test' }), logout: () => EMPTY,
      } },
      { provide: PlayerApiService, useValue: {
        getPlayerState: () => of({ garage: { mouseRange: 540 }, wallet: { cash: 0, banked: 0 }, missions: [] }),
        setMouseRange: (range: number) => {
          const save = new Subject<void>();
          ranges.push(range);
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

  it('keeps guest settings transient and restores the account choice without saving it again', async () => {
    controls.setMouseRange(900);
    expect(controls.mouseSave()).toBe('session');
    auth.login('guest@example.invalid', 'test').subscribe();
    await sync.hidratar();
    expect(controls.mouseRange()).toBe(540);
    expect(ranges).toEqual([]);
    auth.logout();
    expect(controls.mouseRange()).toBe(0);
  });

  it('serializes quick changes and discards queued saves after logout', async () => {
    auth.login('guest@example.invalid', 'test').subscribe();
    controls.setMouseRange(900);
    controls.setMouseRange(360);
    expect(ranges).toEqual([900]);
    await sync.hidratar();
    expect(controls.mouseRange()).toBe(360);
    saves[0].next();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(ranges).toEqual([900, 360]);
    controls.setMouseRange(720);
    auth.logout();
    saves[1].next();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(ranges).toEqual([900, 360]);
    expect(controls.mouseSave()).toBe('session');
  });
});
