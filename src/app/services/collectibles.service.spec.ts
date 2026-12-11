import { computed, provideExperimentalZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import type { CollectibleItem } from '../models/collectibles';
import { PlayerApiService } from './api/player-api.service';
import type { ApiUser } from './api/api.types';
import { AuthService } from './auth.service';
import { CollectiblesService } from './collectibles.service';

const proof = { runId: 'test-run', eventId: 'test-event' };
const mural: CollectibleItem = { kind: 'mural', id: '4' };
const sticker: CollectibleItem = { kind: 'sticker', id: 'corroios' };

describe('CollectiblesService', () => {
  const usuario = signal<ApiUser | null>(null);
  const account = (id: string): ApiUser => ({ id, username: id, email: '' });
  let service: CollectiblesService;
  let save: jasmine.Spy<PlayerApiService['collectItems']>;

  beforeEach(() => {
    usuario.set(account('one'));
    save = jasmine.createSpy('collectItems');
    TestBed.configureTestingModule({ providers: [
      provideExperimentalZonelessChangeDetection(),
      { provide: AuthService, useValue: { usuario, autenticado: computed(() => !!usuario()) } },
      { provide: PlayerApiService, useValue: { collectItems: save } },
    ] });
    service = TestBed.inject(CollectiblesService);
  });

  it('saves a new item once before showing it in the album', async () => {
    const response = new Subject<{ inserted: number; collectibles: CollectibleItem[] }>();
    save.and.returnValue(response);
    const result = service.collect(mural, proof);
    expect(service.collection().mural.has(mural.id)).toBeFalse();
    expect(await service.collect(mural, proof)).toBe('pending');
    response.next({ inserted: 1, collectibles: [mural] });
    expect(await result).toBe('new');
    expect(service.collection().mural.has(mural.id)).toBeTrue();
    expect(await service.collect(mural, proof)).toBe('known');
    expect(save).toHaveBeenCalledOnceWith(proof);
  });

  it('does not submit a collectible without a server receipt', async () => {
    expect(await service.collect(mural, null)).toBe('error');
    expect(save).not.toHaveBeenCalled();
    expect(service.collection().mural.size).toBe(0);
  });

  it('keeps a failed save retryable and requires an account', async () => {
    save.and.returnValue(throwError(() => new Error('offline')));
    expect(await service.collect(mural, proof)).toBe('error');
    expect(service.collection().mural.size).toBe(0);
    save.and.returnValue(of({ inserted: 0, collectibles: [mural] }));
    expect(await service.collect(mural, proof)).toBe('known');
    usuario.set(null);
    expect(service.collection().mural.size).toBe(0);
    expect(await service.collect(sticker, null)).toBe('sign-in');
    expect(save.calls.count()).toBe(2);
  });

  it('loads and saves collectibles without accessing browser storage', async () => {
    const storage = spyOnProperty(window, 'localStorage', 'get').and.throwError('storage disabled');
    service.hydrate('one', []);
    expect(service.collection().sticker.size).toBe(0);
    service.hydrate('one', [sticker]);
    expect(service.collection().sticker.has(sticker.id)).toBeTrue();
    expect(save).not.toHaveBeenCalled();
    save.and.returnValue(of({ inserted: 1, collectibles: [sticker, mural] }));
    expect(await service.collect(mural, proof)).toBe('new');
    expect(storage).not.toHaveBeenCalled();
  });

  it('ignores stale responses after changing accounts', async () => {
    const response = new Subject<{ inserted: number; collectibles: CollectibleItem[] }>();
    save.and.returnValue(response);
    const result = service.collect(mural, proof);
    usuario.set(account('two'));
    service.hydrate('two', [sticker]);
    response.next({ inserted: 1, collectibles: [mural] });
    expect(await result).toBe('pending');
    expect(service.collection().mural.size).toBe(0);
    expect(service.collection().sticker.has(sticker.id)).toBeTrue();
  });

  it('celebrates a completed artwork collection for 4.6 seconds', () => {
    service.hydrate('one', Array.from({ length: 100 }, (_, id) => ({ kind: 'cinema', id: String(id) })));
    jasmine.clock().withMock(() => {
      expect(service.celebrate({ kind: 'cinema', id: '99' }, 25, 50)).toBeTrue();
      jasmine.clock().tick(4599);
      expect(service.reward()?.item.id).toBe('99');
      jasmine.clock().tick(1);
      expect(service.reward()).toBeNull();
    });
  });
});
