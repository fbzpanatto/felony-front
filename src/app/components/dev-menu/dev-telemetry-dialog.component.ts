import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, input, output, viewChild } from '@angular/core';

@Component({
  selector: 'app-dev-telemetry-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './dev-telemetry-dialog.component.scss',
  template: `
    <dialog #panel aria-labelledby="telemetry-title" (cancel)="$event.preventDefault(); dismiss.emit()">
      <small>DEV · TELEMETRIA POLICIAL</small>
      <h2 id="telemetry-title">Perseguição encerrada</h2>
      <p>Os dados de todas as viaturas estão prontos para baixar.</p>
      <footer>
        <button type="button" class="primary" autofocus (click)="download.emit()">Baixar JSON</button>
        <button type="button" (click)="dismiss.emit()">{{ gameOver() ? 'Fechar' : 'Continuar' }}</button>
      </footer>
    </dialog>
  `
})
export class DevTelemetryDialogComponent implements AfterViewInit {
  readonly gameOver = input(false);
  readonly download = output<void>();
  readonly dismiss = output<void>();
  private readonly panel = viewChild.required<ElementRef<HTMLDialogElement>>('panel');

  ngAfterViewInit(): void {
    this.panel().nativeElement.showModal();
  }
}
