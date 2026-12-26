import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../../environments/environment';
import type { Allocation } from '../challenges/drift-build';
import type { Throttle } from '../challenges/drift-run';
import type { ChallengeMode, DriftTrack } from '../challenges/mountain/mountain-tracks';
import type { SerraDirection } from '../challenges/mountain/campos-data';

export type BoardTrack = DriftTrack | 'interlagos';
export interface DriftBoard<T extends BoardTrack = DriftTrack> { track: T; direction: SerraDirection; carId: string }
/** Course of an online room. */
export type RoomCourse = Pick<DriftBoard<BoardTrack>, 'track' | 'direction'>;
export type RaceMode = ChallengeMode | 'circuit';
export interface DriftResult { score: number; timeMs: number }
export interface DriftEntry<T extends BoardTrack = DriftTrack> extends DriftBoard<T>, DriftResult { username: string; ghostId: number | null }
export interface DriftBody<T extends BoardTrack = DriftTrack> extends DriftBoard<T> {
  levels: Allocation; throttle: Throttle; inputs: string;
  /** Green light of the online race the run belongs to. */
  race?: number;
}
/** One finished lap of an endless session. The server keeps the car between laps, so they arrive in order. */
export interface LapBody extends DriftBody<'interlagos'> { session: string; lap: number }
export interface OpenRoom extends RoomCourse { code: string; host: string; laps: number; players: number; racing: boolean }
/** `mine` is the room that still keeps a seat for this player. */
export interface RoomList { mine: string | null; rooms: OpenRoom[] }

@Injectable({ providedIn: 'root' })
export class DriftApiService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiUrl + '/drift';

  leaders<T extends BoardTrack = DriftTrack>(board?: Omit<DriftBoard<T>, 'carId'> & { carId?: string }) {
    const path = board ? '/' + [board.track, board.direction, board.carId].filter(Boolean).join('/') : '';
    return this.http.get<DriftEntry<T>[]>(this.base + '/leaders' + path);
  }

  ghost(id: number) {
    return this.http.get(this.base + '/ghosts/' + id, { responseType: 'arraybuffer' });
  }

  /** `result` is null for a lap that does not rank: outside the track limits, or the standing start of a race. */
  lap(body: LapBody) {
    return this.http.post<{ result: DriftResult | null; best: DriftResult | null }>(this.base + '/laps', body);
  }

  rooms(mode: RaceMode) {
    return this.http.get<RoomList>(this.base + '/rooms/' + mode);
  }

  submit(body: DriftBody) {
    return this.http.post<{ result: DriftResult; best: DriftResult | null }>(this.base + '/attempts', body);
  }
}
