import { provideExperimentalZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { wheelInSight } from '../../../services/game/dev-trials';
import { MOUSE_DEFAULT, mouseSteering } from '../../../services/game/mouse-steering';
import { MouseZonesComponent } from './mouse-zones.component';

describe('Mouse steering on screen', () => {
  afterEach(() => {
    wheelInSight.set(false);
    mouseSteering.configure(undefined, false);
  });

  it('draws the pointer and a wheel at the bottom centre only in the trial', () => {
    TestBed.configureTestingModule({ providers: [provideExperimentalZonelessChangeDetection()] });
    const fixture = TestBed.createComponent(MouseZonesComponent), root: HTMLElement = fixture.nativeElement;
    const show = (preference = { ...MOUSE_DEFAULT, enabled: true, lines: false }, locked = true) => { mouseSteering.configure(preference, locked); fixture.detectChanges(); };
    show();
    expect(root.querySelector('.wheel, .arrow')).toBeNull();
    wheelInSight.set(true);
    show(undefined, false);
    expect(root.querySelector('.wheel')!.textContent).toContain('CLIQUE PARA DIRIGIR');
    expect(root.querySelector('.arrow')).toBeNull();
    show();
    mouseSteering.move(window.innerWidth / 4);
    fixture.detectChanges();
    expect(root.querySelector('.arrow')!.getBoundingClientRect().left).toBeCloseTo(window.innerWidth * .75, 0);
    mouseSteering.move(9 * window.innerWidth, window.innerWidth, 9 * window.innerHeight);
    fixture.detectChanges();
    expect(root.querySelector('.arrow')!.getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth);
    expect(root.querySelector('.arrow')!.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight);
    const box = root.querySelector('.wheel')!.getBoundingClientRect();
    expect((box.left + box.right) / 2).toBeCloseTo(window.innerWidth / 2, 0);
    expect(box.bottom).toBeGreaterThan(window.innerHeight / 2);
    expect(box.bottom).toBeLessThan(window.innerHeight);
    expect(root.querySelector('.wheel b')!.textContent).toBe(`${Math.round(mouseSteering.angle())}°`);
  });
});
