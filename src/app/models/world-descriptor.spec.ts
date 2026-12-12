import { CITY_TILE_RADIUS, cityBoundsM, coast, corridorsAt, highways, insideCoast, regionAt, ringRoad, tileKind, worldDescriptor, WORLD_NORTH, WORLD_RADIUS_M, WORLD_VERSION } from './world-descriptor';

describe('world-descriptor', () => {
  it('pins version, radius and north axis', () => {
    const world = worldDescriptor();
    expect(world.version).toBe(WORLD_VERSION);
    expect(world.radiusM).toBe(WORLD_RADIUS_M);
    expect(world.north).toBe(WORLD_NORTH);
    expect(world.cityTiles).toBe(CITY_TILE_RADIUS);
  });

  it('is deterministic, memoized and frozen', () => {
    expect(worldDescriptor()).toBe(worldDescriptor());
    expect(Object.isFrozen(worldDescriptor())).toBeTrue();
    expect(Object.isFrozen(coast())).toBeTrue();
  });

  it('keeps the coast inside the world radius', () => {
    expect(coast().length).toBe(72);
    for (const { x, z } of coast()) {
      expect(Math.hypot(x, z)).toBeGreaterThan(97_000);
      expect(Math.hypot(x, z)).toBeLessThanOrEqual(WORLD_RADIUS_M);
    }
  });

  it('classifies tiles', () => {
    expect(tileKind(0, 0)).toBe('street-city');
    expect(tileKind(4, 4)).toBe('street-city');
    expect(tileKind(-4, -4)).toBe('street-city');
    expect(tileKind(5, 0)).toBe('open');
    expect(tileKind(0, -5)).toBe('open');
    expect(tileKind(0, -300)).toBe('sea');
    expect(tileKind(300, 0)).toBe('sea');
  });

  it('assigns regions by bearing', () => {
    expect(regionAt(0, 0)).toBe('home-city');
    expect(regionAt(0, -20_000)).toBe('touge');
    expect(regionAt(20_000, 0)).toBe('industry');
    expect(regionAt(0, 20_000)).toBe('coast');
    expect(regionAt(-20_000, 0)).toBe('sertao');
    expect(regionAt(0, -150_000)).toBe('sea');
  });

  it('keeps the ring road inside the coast', () => {
    expect(ringRoad().length).toBeGreaterThan(40);
    for (const { x, z } of ringRoad()) expect(insideCoast(x, z)).toBeTrue();
  });

  it('runs each highway from the city box to the ring road', () => {
    const box = cityBoundsM();
    const ring = ringRoad();
    expect(highways().map(h => h.id)).toEqual(['sp070', 'highway-south', 'highway-east', 'highway-west']);
    for (const { id, points, accessPoints } of highways()) {
      const first = points[0]!, last = points[points.length - 1]!;
      const onBox = (first.x === box.minX || first.x === box.maxX) && first.z >= box.minZ && first.z <= box.maxZ
        || (first.z === box.minZ || first.z === box.maxZ) && first.x >= box.minX && first.x <= box.maxX;
      expect(onBox).toBeTrue();
      expect(accessPoints[0]!.kind).toBe('city-exit');
      if (id === 'sp070') continue;
      expect(ring.some(p => p.x === last.x && p.z === last.z) || ring.some((p, k) => {
        const q = ring[(k + 1) % ring.length]!;
        return (p.x === q.x && p.x === last.x && Math.min(p.z, q.z) <= last.z && last.z <= Math.max(p.z, q.z))
          || (p.z === q.z && p.z === last.z && Math.min(p.x, q.x) <= last.x && last.x <= Math.max(p.x, q.x));
      })).toBeTrue();
      expect(accessPoints[accessPoints.length - 1]!.kind).toBe('ring-junction');
    }
  });

  it('finds the north highway on the tile just north of the city', () => {
    expect(corridorsAt(0, -5)).toContain('sp070');
    expect(corridorsAt(0, -5)).not.toContain('highway-south');
    expect(corridorsAt(3, -5)).toEqual([]);
    expect(corridorsAt(0, 5)).toContain('highway-south');
  });
});
