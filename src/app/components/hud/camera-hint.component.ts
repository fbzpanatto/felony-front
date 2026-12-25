import { ControlsService } from '../../services/game/controls.service';
import { ChangeDetectionStrategy, Component, inject, OnDestroy, signal } from '@angular/core';

@Component({
  selector: 'app-camera-hint',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (visible()) {
      <aside role="status">
        <strong>Câmera em perspectiva · {{ controls.keyOf('camera') }} para terceira pessoa</strong>
        <span>Mova o mouse ou arraste com o botão esquerdo</span>
        <span><b>↔</b> Girar · <b>↑</b> Horizonte · <b>↓</b> Chão</span>
        <span><b>Roda</b> Zoom · <b>Clique na roda</b> Restaurar zoom</span>
        <span><b>Duplo clique</b> Voltar a seguir o carro</span>
      </aside>
    }
  `,
  styleUrl: './camera-hint.component.scss',
})
export class CameraHintComponent implements OnDestroy {
  protected readonly controls = inject(ControlsService);
  readonly visible = signal(true);
  private readonly timeout = window.setTimeout(() => this.visible.set(false), 7000);

  ngOnDestroy(): void {
    window.clearTimeout(this.timeout);
  }
}
