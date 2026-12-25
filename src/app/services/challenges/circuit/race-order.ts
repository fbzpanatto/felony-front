import type { RacerView } from './race-room.service';

const MARK = 50;

/** `gap` counts milliseconds behind the leader, or whole laps when `lapped`. */
export interface Standing { racer: RacerView; gap: number | null; lapped: number }

/** Live order of a race from the metres each car has covered. Finished cars keep the server's order. */
export class RaceOrder {
  /** Race clock at which each seat passed every `MARK` metres; NaN for the ones before its first report. */
  private readonly marks = new Map<number, number[]>();
  private readonly metres = new Map<number, number>();

  constructor(private readonly length: number) {}

  progress(seat: number, distance: number, clock: number): void {
    this.metres.set(seat, distance);
    const next = Math.floor(distance / MARK), marks = this.marks.get(seat);
    if (!marks) this.marks.set(seat, Array.from({ length: next + 1 }, () => NaN));
    else while (marks.length <= next) marks.push(clock);
  }

  rank(racers: readonly RacerView[], clock: number): Standing[] {
    const metres = (racer: RacerView) => racer.done ? racer.laps * this.length : this.metres.get(racer.seat) ?? -racer.slot;
    const order = racers.map(racer => ({ racer, at: metres(racer) }))
      .sort((a, b) => Number(a.racer.out) - Number(b.racer.out) || b.at - a.at || a.racer.time - b.racer.time);
    const leader = order[0], ahead = this.marks.get(leader?.racer.seat) ?? [];
    return order.map(({ racer, at }) => {
      if (racer === leader.racer || racer.out) return { racer, gap: null, lapped: 0 };
      const lapped = Math.floor((leader.at - at) / this.length);
      if (lapped > 0) return { racer, gap: null, lapped };
      if (racer.done && leader.racer.done) return { racer, gap: racer.time - leader.racer.time, lapped };
      const own = this.marks.get(racer.seat) ?? [], mark = own.length - 1;
      const gap = own[mark] - (ahead[mark] ?? NaN), waiting = clock - (ahead[mark + 1] ?? clock);
      return { racer, gap: Number.isNaN(gap) ? null : Math.max(0, gap, waiting || 0), lapped };
    });
  }
}
