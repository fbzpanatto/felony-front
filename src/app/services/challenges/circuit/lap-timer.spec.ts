import { LapTimer } from './lap-timer';

function drive(timer: LapTimer, from: number, metres: number, step = 5) {
  for (let s = 0; s < metres; s += step) timer.tick(100, (from + s + step) % timer.length, false);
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
    timer.tick(100, 500, true);
    drive(timer, 500, 500);
    expect(timer.laps[0].valid).toBeFalse();
    timer.tick(100, 300, false);
    drive(timer, 300, 700);
    expect(timer.laps[1].valid).toBeFalse();
    drive(timer, 0, 1000);
    expect(timer.laps[2].valid).toBeTrue();
    expect(timer.best).toBe(timer.laps[2].ms);
  });

  it('holds the penalty while off the track and for five seconds after the return', () => {
    const timer = new LapTimer(1000, 0);
    for (let i = 0; i < 20; i++) timer.tick(100, 5, true);
    expect(timer.penalty).toBe(5000);
    for (let i = 0; i < 49; i++) timer.tick(100, 5, false);
    expect(timer.penalty).toBe(100);
    timer.tick(100, 5, false);
    expect(timer.penalty).toBe(0);
  });

  it('opens the first flying lap at the line, without the approach', () => {
    const timer = new LapTimer(1000, -200);
    timer.tick(100, 805, true);
    drive(timer, 805, 190);
    expect([timer.approach, timer.invalid, timer.current, timer.laps.length]).toEqual([true, false, 0, 0]);
    drive(timer, 995, 5);
    expect([timer.approach, timer.current]).toEqual([false, 0]);
    drive(timer, 0, 3000);
    expect(timer.laps).toEqual(Array(3).fill({ ms: 20_000, valid: true }));
    expect(timer.done).toBeFalse();
  });

  it('counts a race from the green light, even from a slot behind the finish line', () => {
    const timer = new LapTimer(1000, -10, 2);
    expect(timer.approach).toBeFalse();
    drive(timer, 990, 1010);
    expect(timer.laps).toEqual([{ ms: 20_200, valid: true }]);
    expect(timer.distance).toBe(1000);
  });

  it('refuses the short lap opened by a cut across the line', () => {
    const flying = new LapTimer(1000, -200);
    flying.tick(100, 100, false);
    drive(flying, 100, 900);
    expect(flying.laps[0].valid).toBeFalse();
    const timer = new LapTimer(1000, 0);
    drive(timer, 0, 800);
    timer.tick(100, 100, false);
    drive(timer, 100, 1900);
    expect(timer.laps.map(lap => lap.valid)).toEqual([false, false, true]);
  });

  it('counts a line crossed, reversed and crossed again only once', () => {
    const timer = new LapTimer(1000, 990, 2);
    timer.tick(100, 995, false);
    timer.tick(100, 2, false);
    timer.tick(100, 995, false);
    timer.tick(100, 3, false);
    expect(timer.laps.length).toBe(1);
  });
});
