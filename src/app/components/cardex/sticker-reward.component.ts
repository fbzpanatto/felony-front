import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { CollectiblesService } from '../../services/collectibles.service';
import { SEMI_LIVERIES } from '../../models/vehicle-liveries';
import { stickerImage } from '../../models/collectibles';
import { artworkImage } from './artwork-image';

const CONFETTI_COLORS = ['#ffcf54', '#ed1534', '#40d9ef', '#ffeac1', '#ab8aff'];
const CONFETTI = Array.from({ length: 36 }, (_, index) => ({
  left: (index * 37) % 100,
  drift: (index * 17) % 35 - 17,
  delay: 220 + (index * 137) % 1050,
  duration: 2200 + (index * 101) % 1000,
  color: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
}));

@Component({
  selector: 'app-sticker-reward',
  standalone: true,
  template: `
    @if (collectibles.reward(); as reward) {
      @for (item of [reward]; track item) {
        @if (item.item.kind === 'sticker') {
          @if (brandFor(item.item.id); as brand) {
            <div class="pickup" [style.--x]="item.x + '%'" [style.--y]="item.y + '%'" aria-hidden="true">
              <img [src]="imageFor(brand)" alt="">
            </div>
          }
        }
        @if (item.complete) {
          <div class="confetti" aria-hidden="true">
            @for (piece of confetti; track $index) {
              <span [style.left.%]="piece.left" [style.--drift]="piece.drift + 'vw'"
                    [style.background-color]="piece.color" [style.animation-delay.ms]="piece.delay"
                    [style.animation-duration.ms]="piece.duration"></span>
            }
          </div>
        }
        <div class="reward" [class.complete]="item.complete" [attr.data-collection]="item.item.kind"
             [style.--reward-duration]="collectibles.rewardDurationMs + 'ms'" role="status">
          <div class="foil">
            <span>Parabéns!</span>
            <strong>{{ item.complete ? (item.item.kind === 'sticker' ? 'Álbum completo!' : 'Coleção completa!') :
              item.item.kind === 'cinema' ? 'Cartaz novo' : item.item.kind === 'mural' ? 'Mural novo' : 'Figurinha nova' }}</strong>
            @if (item.item.kind === 'sticker') {
              @if (brandFor(item.item.id); as brand) {
                <img [src]="imageFor(brand)" [alt]="brand.name">
                <p class="sticker-slogan">{{ brand.slogan }}</p>
              }
            } @else {
              @let art = artworkFor(item.item.kind, +item.item.id);
              <img class="reward-artwork" [class.portrait]="item.item.kind === 'mural'" [src]="art.src" [alt]="art.label">
            }
          </div>
        </div>
      }
    }
  `,
  styleUrl: './sticker-reward.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StickerRewardComponent {
  readonly collectibles = inject(CollectiblesService);
  readonly artworkFor = artworkImage;
  readonly brandFor = (id: string) => SEMI_LIVERIES.find(brand => brand.id === id);
  readonly imageFor = stickerImage;
  readonly confetti = CONFETTI;
}
