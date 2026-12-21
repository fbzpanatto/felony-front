import { Color, Vector4, type Vector3 } from 'three';

export const SEARCHLIGHT_RADIUS = 13;
export const SEARCHLIGHT_COLOR = 0xfff2b0;

export class Searchlight {
  readonly searchLamp = { value: new Vector4(0, 0, 0, 0) };
  readonly searchTint = { value: new Color(SEARCHLIGHT_COLOR) };

  update(position: Vector3, opacity: number): void {
    this.searchLamp.value.set(position.x, position.y, position.z, opacity);
  }

  clear(): void {
    this.searchLamp.value.w = 0;
  }
}

export const searchlightReflection = `
  if (searchLamp.w > 0. && gloss > 0.) {
    vec3 delta = searchLamp.xyz - (cameraPosition + coatOrigin.xyz - vViewPosition * mat3(viewMatrix));
    float radius = length(delta.xz) / ${SEARCHLIGHT_RADIUS}.;
    if (radius < 1. && delta.y > 0.) {
      // Match the ground sprite's alpha stop at 35% of its radius.
      float pool = max(1. - radius * (.55 / .35), (1. - radius) * (.45 / .65));
      vec3 toLamp = normalize(delta);
      float litSide = saturate(dot(normal, mat3(viewMatrix) * toLamp));
      float alignment = dot(ray, toLamp);
      #ifdef VILLAGE_GLASS
        float response = .105 + 1.1 * smoothstep(.89, .998, alignment) + .12 * fresnel;
      #else
        float response = .32 + .88 * smoothstep(.8, .995, alignment) + .18 * fresnel;
      #endif
      outgoingLight += searchTint * searchLamp.w * gloss * pool * litSide
        * (.6 + .4 * coatNight) * response;
    }
  }
`;
