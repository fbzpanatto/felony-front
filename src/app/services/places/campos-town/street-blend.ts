import { MathUtils } from 'three';
import { RAIL_OFFSET } from '../real-road/real-road';

/** Gap between two pavements from which `TownCorners` draws a kerb in it. */
const KERB_ROOM = RAIL_OFFSET + .25;
const MOST = 512;

/** Height of the streets around one point. A tile build asks for every vertex, so a pack reuses one and nothing is allocated. */
export class StreetBlend {
  private readonly weights = new Float64Array(MOST);
  private readonly edges = new Float64Array(MOST);
  private readonly heights = new Float64Array(MOST);
  private readonly offs = new Float64Array(MOST);
  private count = 0;

  clear(): void {
    this.count = 0;
  }

  /** `edge` is the distance from the point to the street's pavement, negative inside. */
  add(weight: number, edge: number, height: number): void {
    this.weights[this.count] = weight;
    this.edges[this.count] = edge;
    this.heights[this.count++] = height;
  }

  /** A street at another height than `near` counts until a kerb fits between them. False where there is none. */
  letGo(near: number): boolean {
    const { weights, edges, heights, offs, count } = this;
    let own = Infinity, other = false;
    for (let k = 0; k < count; k++) {
      offs[k] = MathUtils.smoothstep(Math.abs(heights[k]-near),.4,1.2);
      if (offs[k]) other = true;
      if (offs[k] < 1) own = Math.min(own, edges[k] + offs[k] / (1-offs[k]));
    }
    // Never quite nothing: a corner that climbs between two streets can be far from the height of both.
    if (other) for (let k = 0; k < count; k++) weights[k] *= 1.0001 - MathUtils.smoothstep(own + edges[k],KERB_ROOM,KERB_ROOM+1) * offs[k];
    return other;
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
