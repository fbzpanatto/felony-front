import { provideExperimentalZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DevTelemetryDialogComponent } from './dev-telemetry-dialog.component';

describe('DevTelemetryDialogComponent', () => {
  it('keeps the prompt open for downloads and offers dismissal after game over', () => {
    TestBed.configureTestingModule({ providers: [provideExperimentalZonelessChangeDetection()] });
    const fixture = TestBed.createComponent(DevTelemetryDialogComponent);
    const download = jasmine.createSpy(), dismiss = jasmine.createSpy();
    fixture.componentInstance.download.subscribe(download);
    fixture.componentInstance.dismiss.subscribe(dismiss);
    fixture.detectChanges();
    const panel: HTMLDialogElement = fixture.nativeElement.querySelector('dialog');
    const buttons = panel.querySelectorAll('button');
    expect(panel.matches(':modal')).toBeTrue();
    buttons[0].click();
    expect(download).toHaveBeenCalledTimes(1);
    expect(dismiss).not.toHaveBeenCalled();
    expect(panel.open).toBeTrue();
    expect(buttons[1].textContent).toContain('Continuar');
    fixture.componentRef.setInput('gameOver', true);
    fixture.detectChanges();
    expect(buttons[1].textContent).toContain('Fechar');
    buttons[1].click();
    expect(dismiss).toHaveBeenCalledTimes(1);
    panel.dispatchEvent(new Event('cancel'));
    expect(dismiss).toHaveBeenCalledTimes(2);
  });
});
