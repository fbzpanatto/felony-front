import { signal } from '@angular/core';
import type * as THREE from 'three';
import { CONFIG } from '../../../models/constants';
import { CircuitRace } from '../circuit/circuit-race';
import type { Standing } from '../circuit/race-order';
import type { RaceRoom, RaceView, RacerView } from '../circuit/race-room.service';
import { RACE_LIMIT_MS } from '../course';
import type { DriftRanking } from '../drift-ranking';
import { encodeKeys, type DriftRun } from '../drift-run';
import type { VehicleFactoryService } from '../../vehicle-factory.service';
import type { MountainRoute } from './campos-route';
import { lineUp, startBox } from './start-line';

/** The player's part in an online race on a rally or drift stage: one run, first to arrive wins. */
export class StageRace {
  /** The car on track belongs to an online race. */
  readonly on = signal(false);
  readonly standings = signal<Standing[]>([]);
  private race?: CircuitRace;

  constructor(private readonly online: RaceRoom, private readonly ranking: DriftRanking, private readonly factory: VehicleFactoryService) {}

  start(view: RaceView, me: RacerView, run: DriftRun, route: MountainRoute, height: (x: number, z: number) => number, scene: THREE.Scene): void {
    const cars = view.racers.length;
    lineUp(route, run, me.slot, cars);
    this.race = new CircuitRace(this.online, view, me, { length: route.course.length, height, box: slot => startBox(route, slot, cars) }, scene, this.factory);
    this.standings.set([]);
    this.on.set(true);
  }

  /** Seconds of driving this frame owes to the race clock. A long absence is driven here, hands off. */
  owed(run: DriftRun): number {
    const idle = encodeKeys({}, run.throttle.manual);
    return CONFIG.FIXED_DT * this.race!.owed(run.ticks, () => {
      if (run.attempt.result) return false;
      run.tick(idle);
      this.ranking.record(idle, run);
      this.report(run, false);
      return true;
    });
  }

  report(run: DriftRun, live = true): void {
    const { attempt, car, ticks } = run;
    this.race?.report(car, ticks, attempt.progress * attempt.course.length, live);
  }

  /** Ends the run when the server or the time limit says so, and tells the room when the car is out. */
  referee({ attempt, timeMs }: DriftRun): void {
    if (this.race!.ended) attempt.abort('Corrida encerrada.');
    if (timeMs >= RACE_LIMIT_MS) attempt.abort('Tempo esgotado.');
    if (attempt.result?.reason) this.online.out();
  }

  /** Draws the rivals and refreshes the order. Returns the countdown. */
  draw(dt: number, { car }: DriftRun, camera: THREE.Camera): string {
    const race = this.race!;
    race.draw(dt, car, camera);
    race.rank(this.standings);
    return race.count;
  }

  clear(): void {
    this.race?.dispose();
    this.race = undefined;
    this.on.set(false);
  }
}
