import { Color, Vector3, Vector4 } from 'three';
import type { ServiceZone } from '../city.service';

export type ServiceLamp = Pick<ServiceZone, 'type' | 'x' | 'z'> & { readonly y?: number };

const colors = {
  home: new Color(0xffbd42),
  safe: new Color(0x43ff85),
  repair: new Color(0x49baff),
};

export class ServiceLight {
  readonly serviceLamp = { value: new Vector4(0, 0, 0, 0) };
  readonly serviceTint = { value: new Color() };

  update(spots: readonly ServiceLamp[], focus: Vector3): void {
    const lamp = this.serviceLamp.value;
    lamp.w = 0;
    let nearest = 52 ** 2;
    for (const spot of spots) {
      const distance = (spot.x - focus.x) ** 2 + (spot.z - focus.z) ** 2;
      if (distance >= nearest) continue;
      nearest = distance;
      lamp.set(spot.x, (spot.y ?? 0) + 4.2, spot.z, 1);
      this.serviceTint.value.copy(colors[spot.type]);
    }
  }
}

export const serviceReflection = `
  if (serviceLamp.w > 0. && gloss > 0.) {
    vec3 toLamp = serviceLamp.xyz - (cameraPosition + coatOrigin.xyz - vViewPosition * mat3(viewMatrix));
    float falloff = (1. - smoothstep(2., 9., length(toLamp.xz))) * smoothstep(0., 2., toLamp.y)
      * (1. - smoothstep(5., 7., toLamp.y));
    vec3 directionToLamp = toLamp / max(.001, length(toLamp));
    float litSide = saturate(dot(normal, mat3(viewMatrix) * directionToLamp));
    float stripe = smoothstep(.65, .99, dot(ray, directionToLamp));
    outgoingLight += serviceTint * gloss * falloff * (.55 + .45 * coatNight)
      * litSide * (.16 + .48 * stripe + .15 * fresnel);
  }
`;
