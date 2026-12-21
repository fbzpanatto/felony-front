import { Color, Scene, Sprite, Vector3, Vector4 } from 'three';
import type { Vehicle } from '../../models/vehicle';

export class SirenLight {
  readonly uniforms = {
    sirenCount: { value: 0 },
    sirenLamps: { value: [new Vector4(), new Vector4()] },
    sirenTints: { value: [new Color(), new Color()] },
  };
  private readonly position = new Vector3();

  update(police: readonly Vehicle[] | undefined, focus: Vector3, scene: Scene): void {
    this.uniforms.sirenCount.value = 0;
    if (!police) return;
    let first: Sprite | undefined, second: Sprite | undefined;
    let near = 24 ** 2, far = near;
    for (const car of police) {
      const glow = car.sirenGlow;
      if (!glow?.visible || !glow.material.opacity || !car.mesh?.visible || car.mesh.parent !== scene || !car.body.visible) continue;
      const distance = car.mesh.position.distanceToSquared(focus);
      if (distance >= far) continue;
      if (distance < near) {
        second = first;
        far = near;
        first = glow;
        near = distance;
      } else {
        second = glow;
        far = distance;
      }
    }
    if (first) this.add(first);
    if (second) this.add(second);
  }

  private add(glow: Sprite): void {
    const i = this.uniforms.sirenCount.value++;
    const p = glow.getWorldPosition(this.position);
    this.uniforms.sirenLamps.value[i].set(p.x, p.y, p.z, glow.material.opacity);
    this.uniforms.sirenTints.value[i].copy(glow.material.color);
  }
}

export const sirenReflection = `
  if (sirenCount > 0 && gloss > 0.) {
    vec3 surfacePoint = cameraPosition - vViewPosition * mat3(viewMatrix);
    for (int i = 0; i < sirenCount; i++) {
      vec4 lamp = sirenLamps[i];
      vec3 delta = lamp.xyz - surfacePoint;
      float distanceToLamp = length(delta);
      vec3 directionToLamp = delta / max(.001, distanceToLamp);
      float litSide = saturate(dot(normal, mat3(viewMatrix) * directionToLamp));
      float falloff = (1. - smoothstep(2., 20., distanceToLamp)) * (1. - smoothstep(2.5, 4.5, abs(delta.y)));
      vec3 miss = (ray - directionToLamp) * vec3(1., 2.4, 1.);
      float stripe = 1. - smoothstep(.005, .18, dot(miss, miss));
      outgoingLight += sirenTints[i] * lamp.w * gloss * falloff * (.6 + .4 * coatNight)
        * litSide * (.26 + .95 * stripe + .24 * fresnel);
    }
  }
`;
