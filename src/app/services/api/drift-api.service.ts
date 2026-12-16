import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../../environments/environment';
import type { Allocation } from '../challenges/drift-build';
import type { Throttle } from '../challenges/drift-run';
import type { SerraDirection } from '../challenges/mountain/campos-data';

export interface DriftBoard { track: 'sp123'; direction: SerraDirection; carId: string }
export interface DriftResult { score: number; timeMs: number }
export interface DriftEntry extends DriftBoard, DriftResult { username: string }
export interface DriftBody extends DriftBoard { levels: Allocation; throttle: Throttle; inputs: string }

@Injectable({ providedIn: 'root' })
export class DriftApiService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiUrl + '/drift';

  leaders(board?: DriftBoard) {
    const path = board ? '/' + [board.track, board.direction, board.carId].join('/') : '';
    return this.http.get<DriftEntry[]>(this.base + '/leaders' + path);
  }

  submit(body: DriftBody) {
    return this.http.post<{ result: DriftResult; best: DriftResult }>(this.base + '/attempts', body);
  }
}
