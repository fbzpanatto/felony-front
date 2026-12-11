import { MathUtils, RectAreaLight, type Scene } from 'three';
import { isDestroyed, type BreakableRef } from '../city/breakables';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';

export interface StationCanopy {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly alongX: boolean;
  readonly dir: number;
  readonly width: number;
  readonly depth: number;
}

export interface StreetLightSource {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly pole?: BreakableRef;
}

interface StationChunk {
  readonly group: { readonly visible: boolean };
  readonly stationCanopies: readonly StationCanopy[];
  readonly streetLightSources?: readonly StreetLightSource[];
}

const RANGE = 42;
const FULL_RANGE = 21;
const STREET_RANGE = 13;
let ltcReady = false;

export class StationLights {
  private streetLight?: RectAreaLight;
  private lights?: readonly [RectAreaLight, RectAreaLight, RectAreaLight];

  update(scene: Scene, street: number, x: number, z: number, chunks: ReadonlyMap<string, StationChunk>): void {
    let nearest: StationCanopy | undefined;
    let distanceSquared = RANGE * RANGE;
    let streetSource: StreetLightSource | undefined;
    let streetDistance = STREET_RANGE * STREET_RANGE;
    if (street > 0.02) {
      for (const chunk of chunks.values()) {
        if (!chunk.group.visible) continue;
        for (const source of chunk.streetLightSources ?? []) {
          const d = (source.x - x) ** 2 + (source.z - z) ** 2;
          if (d >= streetDistance || (source.pole && isDestroyed(source.pole.x, source.pole.z, source.pole.entity))) continue;
          streetDistance = d;
          streetSource = source;
        }
        for (const station of chunk.stationCanopies) {
          const d = (station.x - x) ** 2 + (station.z - z) ** 2;
          if (d >= distanceSquared) continue;
          distanceSquared = d;
          nearest = station;
        }
      }
    }

    if ((nearest || streetSource) && !ltcReady) {
      RectAreaLightUniformsLib.init();
      ltcReady = true;
    }

    const night = MathUtils.smoothstep(street, 0.08, 0.85);
    if (streetSource) {
      const lamp = this.streetLight ??= new RectAreaLight(0xffb063, 0, 1.55, 0.92);
      if (lamp.parent !== scene) scene.add(lamp);
      lamp.visible = true;
      lamp.position.set(streetSource.x, streetSource.y - 0.03, streetSource.z);
      lamp.rotation.x = -Math.PI / 2;
      lamp.intensity = 40 * night * (1 - MathUtils.smoothstep(Math.sqrt(streetDistance), 6, STREET_RANGE));
    } else if (this.streetLight) {
      this.streetLight.visible = false;
    }

    if (!nearest) {
      if (this.lights) for (const light of this.lights) light.visible = false;
      return;
    }

    if (!this.lights) {
      this.lights = [
        new RectAreaLight(0xf3f6ff),
        new RectAreaLight(0xf3f6ff),
        new RectAreaLight(0xffc634),
      ];
    }
    if (this.lights[0].parent !== scene) scene.add(...this.lights);

    const { y, alongX, width, depth, dir } = nearest;
    const strength = night * (1 - MathUtils.smoothstep(Math.sqrt(distanceSquared), FULL_RANGE, RANGE));
    for (const [i, light] of this.lights.entries()) {
      const trim = i === 2;
      const v = trim ? dir * (depth / 2 + 0.045) : (i === 0 ? -1 : 1) * depth * 0.32;
      light.visible = true;
      light.position.set(nearest.x + (alongX ? 0 : v), y - 0.018, nearest.z + (alongX ? v : 0));
      light.rotation.set(-Math.PI / 2, 0, alongX ? 0 : Math.PI / 2);
      light.width = width * (trim ? 0.98 : 0.82);
      light.height = trim ? 0.12 : 0.17;
      light.intensity = (trim ? 10 : 24) * strength;
    }
  }
}
