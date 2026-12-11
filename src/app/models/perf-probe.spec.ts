import {
  perfBegin, perfDump, perfEnable, perfEnd, perfFrameEnd, perfFrameStart, perfReport, perfReset,
} from './perf-probe';

describe('Performance probe', () => {
  afterEach(() => {
    perfEnable(false);
    perfReset();
  });

  it('sums substeps in the slow frame across a report boundary', () => {
    let now = 100;
    spyOn(performance, 'now').and.callFake(() => now);
    spyOn(console, 'log');
    spyOn(console, 'table');
    perfEnable(true);
    perfReset();

    perfFrameStart();
    perfFrameEnd(null);
    now = 110;
    perfFrameStart();

    let start = perfBegin();
    now += 4;
    perfEnd('traffic.update', start);
    start = perfBegin();
    now += 7;
    perfEnd('traffic.update', start);
    perfFrameEnd(null);
    perfReport();

    now = 150;
    perfFrameStart();
    perfFrameEnd(null);
    now = 180;
    perfFrameStart();

    const report = JSON.parse(perfDump());
    expect(report.windows[0].spans['traffic.update']).toEqual({ n: 2, total: 11, avg: 5.5, p95: 7, max: 7 });
    expect(report.slowFrames[0]).toEqual(jasmine.objectContaining({
      gap: 40, work: 11, spans: { 'traffic.update': 11 }, counts: { 'traffic.update': 2 },
    }));
    expect(report.slowFrames[1].spans).toEqual({});
  });

  it('retains early freezes after the slow-frame history fills', () => {
    let now = 100;
    spyOn(performance, 'now').and.callFake(() => now);
    spyOn(console, 'log');
    spyOn(console, 'table');
    perfEnable(true);
    perfReset();

    perfFrameStart();
    const start = perfBegin();
    now += 50;
    perfEnd('gfx.draw', start);
    perfFrameEnd(null);
    now = 340;
    perfFrameStart();
    perfFrameEnd(null);
    for (let i = 0; i < 450; i++) {
      now += 23;
      perfFrameStart();
      perfFrameEnd(null);
    }

    const report = JSON.parse(perfDump());
    expect(report.slowFrames.length).toBe(400);
    expect(report.slowFrames).toContain(jasmine.objectContaining({
      gap: 240, work: 50, spans: { 'gfx.draw': 50 },
    }));
  });
});
