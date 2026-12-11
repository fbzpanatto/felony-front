interface Equipment {
  readonly u: number;
  readonly v: number;
  readonly width: number;
  readonly depth: number;
  readonly base: number;
  readonly height: number;
}

export class RooftopLayout {
  readonly decks: number[] = [];
  private readonly occupied: Equipment[] = [];

  constructor(private readonly width: number, private readonly depth: number) {}

  reserve(u: number, v: number, width: number, depth: number, base: number, height: number): void {
    this.occupied.push({ u, v, width, depth, base, height });
  }

  place(u: number, v: number, width: number, depth: number, base: number, height: number): readonly [number, number] | null {
    const limitU = (this.width - width) / 2 - 1.05;
    const limitV = (this.depth - depth) / 2 - 1.05;
    if (limitU < 0 || limitV < 0) return null;
    const candidates: [number, number][] = [[Math.max(-limitU, Math.min(limitU, u)), Math.max(-limitV, Math.min(limitV, v))]];
    for (const x of [-1, 0, 1, -0.5, 0.5]) for (const z of [-1, 0, 1, -0.5, 0.5]) candidates.push([x * limitU, z * limitV]);
    for (const [x, z] of candidates) {
      const blocked = this.occupied.some(other => base < other.base + other.height - 0.01 && base + height > other.base + 0.01
        && Math.abs(x - other.u) < (width + other.width) / 2 + 0.25 && Math.abs(z - other.v) < (depth + other.depth) / 2 + 0.25);
      if (blocked) continue;
      this.reserve(x, z, width, depth, base, height);
      return [x, z];
    }
    return null;
  }
}
