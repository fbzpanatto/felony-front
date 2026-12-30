import { changeFeel, feel, FEEL_GROUPS, feelDefaults, feelReport, RAINS, rainNow, readFeel, setRain, speedFeel } from './speed-feel';

describe('Speed feel levels', () => {
  afterEach(() => {
    speedFeel.set(feelDefaults());
    localStorage.removeItem('game_dev_speed_feel');
  });

  it('turns 100% into 1, a closed group into 0 and keeps km/h as they are', () => {
    speedFeel.set(feelDefaults());
    expect(feel().fov).toBe(1);
    expect(feel().rain).toBe(0);
    expect(feel().from).toBe(80);
    changeFeel(saved => ({ ...saved, levels: { ...saved.levels, fov: 150 }, groups: { ...saved.groups, rain: true } }));
    expect(feel().fov).toBe(1.5);
    expect(feel().rain).toBe(1);
    changeFeel(saved => ({ ...saved, on: false }));
    expect(feel().fov).toBe(0);
  });

  it('starts dry and switches between the three kinds of rain without touching the rest', () => {
    speedFeel.set(feelDefaults());
    expect(rainNow()).toBe('off');
    for (const { id } of [...RAINS].reverse()) {
      setRain(id);
      expect(rainNow()).toBe(id);
      expect(feel().rain > 0).toBe(id !== 'off');
      expect(feel().fov).toBe(1);
    }
  });

  it('gives players the levels the owner chose', () => {
    const { levels } = feelDefaults();
    const chosen = {
      from: 80, full: 200, revShake: 105, revSeat: 105, lines: 200, linesAlpha: 20, linesSoft: 200, flameSparks: 210,
      flameFlash: 200, leaves: 140, thunderRate: 6, pourRate: 12, thunder: 300, flash: 180,
    };
    for (const [key, level] of Object.entries(chosen)) expect(levels[key as keyof typeof levels]).withContext(key).toBe(level);
    const others = FEEL_GROUPS.flatMap(({ items }) => items).filter(({ key, unit }) => !unit && !(key in chosen));
    expect(others.filter(({ key }) => levels[key] !== 100).map(({ key }) => key)).toEqual([]);
  });

  it('gives every slider a name of its own, since two with one name move each other', () => {
    const keys = FEEL_GROUPS.flatMap(({ items }) => items.map(({ key }) => key));
    expect(keys.filter((key, i) => keys.indexOf(key) !== i)).toEqual([]);
  });

  it('survives a broken or old save', () => {
    expect(readFeel('{oops')).toEqual(feelDefaults());
    const saved = readFeel(JSON.stringify({ groups: { gone: true }, levels: { fov: 900, wind: 'x', gone: 3 } }));
    expect(saved.levels.fov).toBe(200);
    expect(saved.levels.wind).toBe(100);
    expect(Object.keys(saved.levels)).not.toContain('gone');
  });

  it('marks in the report what the owner changed', () => {
    const saved = feelDefaults();
    saved.levels.wind = 140;
    expect(feelReport(saved)).toContain('Volume geral: 140% (mudei)');
    expect(feelReport(saved)).toContain('Chuva [desligado]');
  });
});
