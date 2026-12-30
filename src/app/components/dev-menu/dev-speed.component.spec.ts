import { provideExperimentalZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FEEL_GROUPS, feelDefaults, speedFeel } from '../../services/game/speed-feel';
import { DevSpeedComponent } from './dev-speed.component';

describe('Speed sliders', () => {
  beforeEach(() => {
    speedFeel.set(feelDefaults());
    TestBed.configureTestingModule({ imports: [DevSpeedComponent], providers: [provideExperimentalZonelessChangeDetection()] });
  });
  afterEach(() => localStorage.removeItem('game_dev_speed_feel'));

  function open() {
    const fixture = TestBed.createComponent(DevSpeedComponent);
    fixture.detectChanges();
    return { fixture, host: fixture.nativeElement as HTMLElement };
  }

  it('shows one slider for every level and saves what it is dragged to', () => {
    const { host } = open();
    const sliders = Array.from(host.querySelectorAll<HTMLInputElement>('input[type=range]'));
    expect(sliders.length).toBe(FEEL_GROUPS.flatMap(group => group.items).length);
    const wind = host.querySelector<HTMLInputElement>('[aria-label="Volume geral"]')!;
    wind.value = '140';
    wind.dispatchEvent(new Event('input'));
    expect(speedFeel().levels.wind).toBe(140);
    wind.dispatchEvent(new Event('dblclick'));
    expect(speedFeel().levels.wind).toBe(100);
  });

  it('leaves the driving keys to the car during a drag', () => {
    const { host } = open(), slider = host.querySelector<HTMLInputElement>('input[type=range]')!;
    const press = () => {
      const event = new KeyboardEvent('keydown', { code: 'ArrowUp', cancelable: true });
      slider.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(press()).toBeFalse();
    slider.dispatchEvent(new Event('pointerdown'));
    expect(press()).toBeTrue();
    slider.dispatchEvent(new Event('pointerup'));
    expect(press()).toBeFalse();
  });

  it('starts the kind of rain that is clicked and stops it on a second click', () => {
    const { host } = open(), click = (name: string) => Array.from(host.querySelectorAll<HTMLButtonElement>('.kinds button')).find(button => button.textContent === name)!.click();
    click('Torrencial');
    expect([speedFeel().groups.rain, speedFeel().downpour]).toEqual([true, true]);
    click('Normal');
    expect([speedFeel().groups.rain, speedFeel().downpour]).toEqual([true, false]);
    click('Normal');
    expect(speedFeel().groups.rain).toBeFalse();
  });

  it('turns a group on without closing it', () => {
    const { host } = open(), rain = Array.from(host.querySelectorAll('details')).find(group => group.textContent?.includes('Chuva'))!;
    rain.querySelector<HTMLButtonElement>('summary button')!.click();
    expect(speedFeel().groups.rain).toBeTrue();
    expect(rain.open).toBeFalse();
  });
});
