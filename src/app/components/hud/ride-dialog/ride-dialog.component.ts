import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { RideOffer } from '../../../services/game/ride-offer';

const FACE = [
  '...hhhhhh...',
  '..hhhhhhhh..',
  '..hssssssh..',
  '..ssssssss..',
  '..seessees..',
  '..ssssssss..',
  '..ssssssss..',
  '...smmmms...',
  '....ssss....',
  '..cccccccc..',
  '.cccccccccc.',
  '.cccccccccc.',
];
const DRIVER = FACE.map((row, i) => i === 0 ? '..kkkkkkkk..' : i === 1 ? '.kkkkkkkkkk.' : i === 4 ? '..gggggggg..' : row);
const SKIN = ['#f1c27d', '#c68642', '#8d5524', '#e0ac69', '#ffdbac', '#a0662f'];
const HAIR = ['#2b1d14', '#e8c35a', '#111', '#8a3b1c', '#cfcfcf', '#4a2a12'];
const SHIRT = ['#ff4f6d', '#3dd9ff', '#ffd23f', '#9b6bff', '#58e07a', '#ff8a3d'];

interface Pixel { readonly x: number; readonly y: number; readonly fill: string }

function pixels(rows: readonly string[], colors: Readonly<Record<string, string>>): Pixel[] {
  return rows.flatMap((row, y) => [...row].flatMap((key, x) => colors[key] ? [{ x, y, fill: colors[key] }] : []));
}

const PLAYER = pixels(DRIVER, { k: '#1b2230', s: '#e0ac69', g: '#0b0f16', m: '#7a3b2e', c: '#c6ff3d', h: '#1b2230' });

@Component({
  selector: 'app-ride-dialog',
  standalone: true,
  templateUrl: './ride-dialog.component.html',
  styleUrl: './ride-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RideDialogComponent {
  readonly ride = input.required<RideOffer>();
  protected readonly dialog = computed(() => this.ride().dialog());
  protected readonly line = computed(() => {
    const dialog = this.dialog();
    return dialog ? dialog.lines[dialog.index] : null;
  });
  protected readonly done = computed(() => this.dialog()?.shown === this.line()?.text);
  protected readonly portrait = computed(() => {
    const dialog = this.dialog();
    if (!dialog || this.line()?.who === 'player') return PLAYER;
    const r = dialog.rider % SKIN.length;
    return pixels(FACE, { h: HAIR[r], s: SKIN[r], e: '#14181f', m: '#7a3b2e', c: SHIRT[r] });
  });
}
