import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../../environments/environment';
import type { Allocation } from '../challenges/drift-build';
import type { Throttle } from '../challenges/drift-run';
import type { DriftTrack } from '../challenges/mountain/mountain-tracks';
import type { SerraDirection } from '../challenges/mountain/campos-data';

export interface DriftBoard { track: DriftTrack; direction: SerraDirection; carId: string }
export interface DriftResult { score: number; timeMs: number }
export interface DriftEntry extends DriftBoard, DriftResult { username: string; ghostId: number | null }
export interface DriftBody extends DriftBoard { levels: Allocation; throttle: Throttle; inputs: string }

@Injectable({ providedIn: 'root' })
export class DriftApiService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiUrl + '/drift';

  leaders(board?: Omit<DriftBoard, 'carId'> & { carId?: string }) {
    const path = board ? '/' + [board.track, board.direction, board.carId].filter(Boolean).join('/') : '';
    return this.http.get<DriftEntry[]>(this.base + '/leaders' + path);
  }

  ghost(id: number) {
    return this.http.get(this.base + '/ghosts/' + id, { responseType: 'arraybuffer' });
  }

  submit(body: DriftBody) {
    return this.http.post<{ result: DriftResult; best: DriftResult | null }>(this.base + '/attempts', body);
  }
}
