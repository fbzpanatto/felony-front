import { SKY_KEYS, makeSkySample, sampleSky, skyBodyDirs } from './daytime';

const channel = (hex: number, shift: number): number => ((hex >> shift) & 0xff) / 255;

describe('sampleSky ground colour', () => {
  it('returns the keyframe ground channels at a keyframe hour', () => {
    const key = SKY_KEYS[5];
    const s = sampleSky(key.h, makeSkySample());
    expect(s.gndR).toBeCloseTo(channel(key.gnd, 16), 6);
    expect(s.gndG).toBeCloseTo(channel(key.gnd, 8), 6);
    expect(s.gndB).toBeCloseTo(channel(key.gnd, 0), 6);
  });

  it('interpolates halfway between two keyframes', () => {
    const a = SKY_KEYS[6];
    const b = SKY_KEYS[7];
    const s = sampleSky((a.h + b.h) / 2, makeSkySample());
    expect(s.gndR).toBeCloseTo((channel(a.gnd, 16) + channel(b.gnd, 16)) / 2, 6);
    expect(s.gndG).toBeCloseTo((channel(a.gnd, 8) + channel(b.gnd, 8)) / 2, 6);
    expect(s.gndB).toBeCloseTo((channel(a.gnd, 0) + channel(b.gnd, 0)) / 2, 6);
  });

  it('wraps at 24 h', () => {
    const wrapped = sampleSky(24, makeSkySample());
    const start = sampleSky(0, makeSkySample());
    expect(wrapped.gndR).toBeCloseTo(start.gndR, 6);
    expect(wrapped.gndG).toBeCloseTo(start.gndG, 6);
    expect(wrapped.gndB).toBeCloseTo(start.gndB, 6);
  });

  it('is finite on every keyframe', () => {
    for (const key of SKY_KEYS) {
      const s = sampleSky(key.h, makeSkySample());
      expect(Number.isFinite(s.gndR) && Number.isFinite(s.gndG) && Number.isFinite(s.gndB)).toBe(true);
    }
  });
});

describe('skyBodyDirs', () => {
  const sun = { x: 0, y: 0, z: 0 };
  const moon = { x: 0, y: 0, z: 0 };
  const at = (hour: number) => {
    skyBodyDirs(hour, sun, moon);
    return { sun: { ...sun }, moon: { ...moon } };
  };

  it('keeps both directions normalized', () => {
    for (let h = 0; h < 24; h += 0.5) {
      const { sun: s, moon: m } = at(h);
      expect(Math.hypot(s.x, s.y, s.z)).toBeCloseTo(1, 6);
      expect(Math.hypot(m.x, m.y, m.z)).toBeCloseTo(1, 6);
    }
  });

  it('puts the sun above the horizon during the day and below it at midnight', () => {
    expect(at(12).sun.y).toBeGreaterThan(0.2);
    expect(at(0).sun.y).toBeLessThan(0);
  });

  it('rises in the east and sets in the west', () => {
    expect(at(6).sun.x).toBeGreaterThan(0.9);
    expect(at(18.6).sun.x).toBeLessThan(-0.9);
    expect(at(6).sun.y).toBeGreaterThan(0);
    expect(at(18.6).sun.y).toBeGreaterThan(0);
  });

  it('keeps the moon above the horizon at night and below it at noon', () => {
    expect(at(0).moon.y).toBeGreaterThan(0.2);
    expect(at(12).moon.y).toBeLessThan(0);
  });

  it('wraps around 24 h', () => {
    const a = at(0);
    const b = at(24);
    expect(b.sun.x).toBeCloseTo(a.sun.x, 6);
    expect(b.sun.y).toBeCloseTo(a.sun.y, 6);
    expect(b.moon.y).toBeCloseTo(a.moon.y, 6);
  });
});
