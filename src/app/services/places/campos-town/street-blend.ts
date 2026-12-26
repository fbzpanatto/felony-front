import { MathUtils } from 'three';
import { RAIL_OFFSET } from '../real-road/real-road';

/** Gap between two pavements from which `TownCorners` draws a kerb in it. */
const KERB_ROOM = RAIL_OFFSET + .25;
const MOST = 512, LEVELS = 16;
/** How far from its pavement a street still has a say. */
export const STREET_REACH = 6;

/** Height of the streets around one point. A tile build asks for every vertex, so a pack reuses one and nothing is allocated. */
export class StreetBlend {
  private readonly weights = new Float64Array(MOST);
  private readonly edges = new Float64Array(MOST);
  private readonly heights = new Float64Array(MOST);
  private readonly offs = new Float64Array(MOST);
  private readonly levels = new Uint8Array(MOST);
  /** How surely a street of each level runs at the asked height beside the point. */
  private readonly here = new Float64Array(LEVELS);
  private count = 0;

  /** `fade` is the extra room over which a street at another height stops counting. */
  constructor(private readonly fade: number) {}

  clear(): void {
    this.count = 0;
  }

  /** `edge` is the distance from the point to the street's pavement, negative inside. */
  add(weight: number, edge: number, height: number, level: number): void {
    this.weights[this.count] = weight;
    this.edges[this.count] = edge;
    this.levels[this.count] = level + LEVELS/2;
    this.heights[this.count++] = height;
  }

  /**
   * A street at another height than `near` counts until a kerb fits between them. One of another level that does not come
   * by at that height, or one far enough above or below to pass over, does not count at all. False where all count in full.
   */
  letGo(near: number, level: number): boolean {
    const { weights, edges, heights, offs, levels, here, count } = this;
    let own = Infinity, other = false;
    here.fill(0);
    for (let k = 0; k < count; k++) {
      offs[k] = MathUtils.smoothstep(Math.abs(heights[k]-near),.4,1.2);
      if (offs[k]) other = true;
      if (offs[k] < 1) own = Math.min(own, edges[k] + offs[k] / (1-offs[k]));
      here[levels[k]] = Math.max(here[levels[k]], (1-offs[k]) * (1 - MathUtils.smoothstep(edges[k],0,STREET_REACH)));
    }
    here[level + LEVELS/2] = 1;
    // Never quite nothing: a corner that climbs between two streets can be far from the height of both.
    if (other) for (let k = 0; k < count; k++) {
      const room = MathUtils.smoothstep(own + edges[k],KERB_ROOM,KERB_ROOM+this.fade), over = MathUtils.smoothstep(Math.abs(heights[k]-near),3.6,4.2);
      weights[k] *= 1.0001 - Math.max(room, over, (1-here[levels[k]]) * offs[k]) * offs[k];
    }
    return other;
  }

  /** How much of the height comes from streets of other levels, from 0 to 1. */
  guests(level: number): number {
    let sum = 0, weight = 0;
    for (let k = 0; k < this.count; k++) {
      if (this.levels[k] !== level + LEVELS/2) sum += this.weights[k];
      weight += this.weights[k];
    }
    return sum && sum/weight;
  }

  /** NaN where no street reaches the point. */
  mean(): number {
    let sum = 0, weight = 0;
    for (let k = 0; k < this.count; k++) {
      sum += this.heights[k] * this.weights[k];
      weight += this.weights[k];
    }
    return sum/weight;
  }
}
