import { LapTimer } from './lap-timer';

function drive(timer: LapTimer, from: number, metres: number, outside = 0, step = 5) {
  for (let s = 0; s < metres; s += step) timer.tick(100, (from + s + step) % timer.length, outside);
}

describe('LapTimer', () => {
  it('counts a short first lap from the grid, then full laps across the finish line', () => {
    const timer = new LapTimer(1000, 60, 2);
    drive(timer, 60, 940);
    expect(timer.laps.length).toBe(1);
    expect(timer.laps[0]).toEqual({ ms: 18_800, valid: true });
    drive(timer, 0, 1000);
    expect(timer.done).toBeTrue();
    expect(timer.laps[1].ms).toBe(20_000);
    expect(timer.best).toBe(18_800);
  });

  it('invalidates a lap that leaves the track limits or cuts across', () => {
    const timer = new LapTimer(1000, 0, 3);
    drive(timer, 0, 500);
    timer.tick(100, 500, 2);
    drive(timer, 500, 500);
    expect(timer.laps[0].valid).toBeFalse();
    timer.tick(100, 300, 0);
    drive(timer, 300, 700);
    expect(timer.laps[1].valid).toBeFalse();
    drive(timer, 0, 1000);
    expect(timer.laps[2].valid).toBeTrue();
    expect(timer.best).toBe(timer.laps[2].ms);
  });

  it('counts a line crossed, reversed and crossed again only once', () => {
    const timer = new LapTimer(1000, 990, 2);
    timer.tick(100, 995, 0);
    timer.tick(100, 2, 0);
    timer.tick(100, 995, 0);
    timer.tick(100, 3, 0);
    expect(timer.laps.length).toBe(1);
  });
});
