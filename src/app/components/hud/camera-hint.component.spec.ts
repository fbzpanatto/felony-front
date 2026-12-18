import { Component, provideExperimentalZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CameraHintComponent } from './camera-hint.component';

@Component({
  standalone: true,
  imports: [CameraHintComponent],
  template: '@if (perspective()) { <app-camera-hint /> }',
})
class CameraHost {
  readonly perspective = signal(false);
}

describe('Perspective camera hint', () => {
  it('hides on exit and gives each entry seven seconds', () => jasmine.clock().withMock(() => {
    TestBed.configureTestingModule({ providers: [provideExperimentalZonelessChangeDetection()] });
    const fixture = TestBed.createComponent(CameraHost);
    const hint = (): HTMLElement | null => {
      fixture.detectChanges();
      return fixture.nativeElement.querySelector('[role="status"]');
    };
    expect(hint()).toBeNull();
    fixture.componentInstance.perspective.set(true);
    expect(hint()?.textContent).toContain('Duplo clique');
    jasmine.clock().tick(3000);
    fixture.componentInstance.perspective.set(false);
    expect(hint()).toBeNull();
    fixture.componentInstance.perspective.set(true);
    expect(hint()).not.toBeNull();
    jasmine.clock().tick(6000);
    expect(hint()).not.toBeNull();
    jasmine.clock().tick(1000);
    expect(hint()).toBeNull();
  }));
});
