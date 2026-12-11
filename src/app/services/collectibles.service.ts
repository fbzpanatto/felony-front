import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { CollectibleItem, CollectibleKind } from '../models/collectibles';
import { SEMI_LIVERIES } from '../models/vehicle-liveries';
import { CINEMA_ATLAS } from './graphics/cinema-posters';
import { MURAL_GRID } from './graphics/mural-art';
import { PlayerApiService } from './api/player-api.service';
import { AuthService } from './auth.service';
import type { StreetEventReceipt } from './game/street-world-authority';

type Collection = Record<CollectibleKind, ReadonlySet<string>>;
type CollectResult = 'new' | 'known' | 'pending' | 'sign-in' | 'error';
interface CollectibleReward {
  item: CollectibleItem;
  x: number;
  y: number;
  complete: boolean;
}

const EMPTY_COLLECTION: Collection = { sticker: new Set(), cinema: new Set(), mural: new Set() };
const TOTAL = { sticker: SEMI_LIVERIES.length, cinema: CINEMA_ATLAS.films, mural: MURAL_GRID ** 2 };

@Injectable({ providedIn: 'root' })
export class CollectiblesService {
  private readonly auth = inject(AuthService);
  private readonly api = inject(PlayerApiService);
  private readonly account = signal<{ id: string; items: Collection } | null>(null);
  private readonly pending = new Set<string>();
  private rewardTimer: ReturnType<typeof setTimeout> | undefined;

  readonly picking = signal(false);
  readonly rewardDurationMs = 4600;
  readonly reward = signal<CollectibleReward | null>(null);
  readonly signedIn = this.auth.autenticado;
  readonly collection = computed(() => {
    const account = this.account();
    return account && account.id === this.auth.usuario()?.id ? account.items : EMPTY_COLLECTION;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.rewardTimer));
  }

  hydrate(accountId: string, items: readonly CollectibleItem[]): void {
    if (this.auth.usuario()?.id !== accountId) return;
    this.merge(accountId, items);
  }

  async collect(item: CollectibleItem, receipt: StreetEventReceipt | null): Promise<CollectResult> {
    const accountId = this.auth.usuario()?.id;
    if (!accountId) return 'sign-in';
    if (this.collection()[item.kind].has(item.id)) return 'known';
    const key = JSON.stringify([accountId, item.kind, item.id]);
    if (this.pending.has(key)) return 'pending';
    if (!receipt) return 'error';
    this.pending.add(key);
    try {
      const saved = await firstValueFrom(this.api.collectItems(receipt));
      if (this.auth.usuario()?.id !== accountId) return 'pending';
      this.merge(accountId, saved.collectibles);
      if (!this.collection()[item.kind].has(item.id)) return 'error';
      return saved.inserted > 0 ? 'new' : 'known';
    } catch {
      return this.auth.usuario()?.id === accountId ? 'error' : 'pending';
    } finally {
      this.pending.delete(key);
    }
  }

  celebrate(item: CollectibleItem, x: number, y: number): boolean {
    const complete = this.collection()[item.kind].size === TOTAL[item.kind];
    clearTimeout(this.rewardTimer);
    this.reward.set({ item, x, y, complete });
    this.rewardTimer = setTimeout(() => this.reward.set(null), this.rewardDurationMs);
    return complete;
  }

  clearReward(): void {
    clearTimeout(this.rewardTimer);
    this.reward.set(null);
  }

  private merge(accountId: string, items: readonly CollectibleItem[]): void {
    const existing = this.collection();
    const next = {
      sticker: new Set(existing.sticker),
      cinema: new Set(existing.cinema),
      mural: new Set(existing.mural),
    };
    for (const { kind, id } of items) next[kind].add(id);
    this.account.set({ id: accountId, items: next });
  }
}
