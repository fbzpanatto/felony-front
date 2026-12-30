import { provideExperimentalZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { VehicleType } from '../../models/types';
import { PlayerApiService } from '../../services/api/player-api.service';
import { AudioService } from '../../services/audio.service';
import { AuthService } from '../../services/auth.service';
import { CarIconService } from '../../services/car-icon.service';
import { GameLoopService } from '../../services/game-loop.service';
import { bavarianSound } from '../../services/game/dev-trials';
import { TestDriveComponent } from './test-drive.component';

describe('TestDriveComponent engine sound', () => {
  const drive = signal<{ vehicle: VehicleType } | null>(null);
  let fixture: ComponentFixture<TestDriveComponent>;
  const picker = (): HTMLSelectElement | null => fixture.nativeElement.querySelector('select[name="sound"]');

  beforeEach(() => {
    drive.set(null);
    TestBed.configureTestingModule({
      imports: [TestDriveComponent],
      providers: [
        provideExperimentalZonelessChangeDetection(),
        { provide: PlayerApiService, useValue: {} },
        { provide: AudioService, useValue: {} },
        { provide: AuthService, useValue: { testDrive: drive, isTester: signal(true) } },
        { provide: GameLoopService, useValue: { testDrive: drive } },
        { provide: CarIconService, useValue: { iconRendered: () => 0, getIcon: () => '' } },
      ],
    });
    bavarianSound.set(0);
    fixture = TestBed.createComponent(TestDriveComponent);
  });

  afterEach(() => bavarianSound.set(1));

  it('offers the three sounds only for the bavarian', () => {
    fixture.detectChanges();
    expect(picker()).toBeNull();
    drive.set({ vehicle: 'bavarian' });
    fixture.detectChanges();
    expect(picker()?.options.length).toBe(3);
  });

  it('switches the sound while the test runs', async () => {
    drive.set({ vehicle: 'bavarian' });
    fixture.detectChanges();
    await fixture.whenStable();
    const select = picker()!;
    expect(select.selectedIndex).toBe(1);
    select.selectedIndex = 2;
    select.dispatchEvent(new Event('change'));
    expect(bavarianSound()).toBe(1);
  });
});
