import { ChangeDetectionStrategy, Component, HostListener, OnDestroy, OnInit, inject, output, signal } from '@angular/core';
import { Vector2 } from 'three';
import { PhotoMode } from '../../services/game/photo-mode';
import { PHOTO_FILTERS, PHOTO_SLIDERS, PHOTO_START, type PhotoLook } from '../../services/graphics/photo-look';

/** A press that moves less than this, px, is a click. */
const STILL = 5;

@Component({
  selector: 'app-photo-mode',
  standalone: true,
  templateUrl: './photo-mode.component.html',
  styleUrl: './photo-mode.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PhotoModeComponent implements OnInit, OnDestroy {
  protected readonly photo = inject(PhotoMode);
  readonly closed = output();
  protected readonly filters = PHOTO_FILTERS;
  protected readonly groups = PHOTO_SLIDERS;
  protected readonly start = PHOTO_START;
  protected readonly exp = Math.exp;
  protected readonly shown = signal(true);
  protected readonly thirds = signal(false);
  protected readonly saving = signal(false);
  protected readonly message = signal('');
  protected from?: { x: number; y: number; moved: number };

  ngOnInit(): void {
    document.documentElement.classList.add('photographing');
    // Ahead of every other listener, or the paused game would take the keys too.
    window.addEventListener('keydown', this.key, true);
    window.addEventListener('keyup', this.key, true);
  }

  ngOnDestroy(): void {
    document.documentElement.classList.remove('photographing');
    window.removeEventListener('keydown', this.key, true);
    window.removeEventListener('keyup', this.key, true);
    this.photo.close();
  }

  private readonly key = (event: KeyboardEvent): void => {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    event.stopImmediatePropagation();
    const { code, target } = event, down = event.type === 'keydown';
    // A slider in use keeps its own arrow keys.
    if (!down || (target instanceof HTMLInputElement && code.startsWith('Arrow'))) this.photo.held.delete(code);
    else if (code === 'Escape' || code === 'KeyP') this.closed.emit();
    else if (code === 'KeyH' && !event.repeat) this.shown.update(on => !on);
    else this.photo.held.add(code);
  };

  @HostListener('window:blur')
  blur(): void { this.photo.held.clear(); }

  protected slide(key: keyof PhotoLook, level: number): void {
    if (Number.isFinite(level)) this.photo.change({ [key]: level });
  }

  protected wears({ paint }: typeof PHOTO_FILTERS[number]): boolean {
    const look = this.photo.look();
    return Object.entries(paint).every(([key, level]) => look[key as keyof PhotoLook] === level);
  }

  protected press(event: PointerEvent): void {
    if (!event.isPrimary || event.button) return;
    (event.target as Element).setPointerCapture(event.pointerId);
    this.from = { x: event.clientX, y: event.clientY, moved: 0 };
  }

  protected drag({ clientX: x, clientY: y, isPrimary }: PointerEvent): void {
    const { from } = this;
    if (!from || !isPrimary) return;
    from.moved += Math.abs(x - from.x) + Math.abs(y - from.y);
    if (from.moved > STILL) this.photo.turn((from.x - x) * .005, (y - from.y) * .004);
    [from.x, from.y] = [x, y];
  }

  protected lift({ clientX, clientY }: PointerEvent): void {
    if (this.from && this.from.moved <= STILL) this.photo.focus(new Vector2(clientX / window.innerWidth, 1 - clientY / window.innerHeight));
    this.from = undefined;
  }

  protected async save(): Promise<void> {
    this.saving.set(true);
    const saved = await this.photo.save();
    this.saving.set(false);
    this.message.set(saved ? 'Foto salva na pasta de downloads.' : 'Não deu para salvar a foto. Tente de novo.');
  }
}
