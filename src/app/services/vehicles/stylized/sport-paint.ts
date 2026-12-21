import type { MeshStandardMaterial } from 'three';
import { SPECIAL_PAINTS, SpecialPaintType, VEHICLE_PAINTS } from '../../../models/vehicle-paints';

// The Kanjo dragon is also in the finish map. Keep the original finish on trim and the special.
function smoothKanjoPaint(material: MeshStandardMaterial): void {
  const paint = material.onBeforeCompile;
  material.customProgramCacheKey = () => 'glbPaint:kanjo';
  material.onBeforeCompile = (shader, renderer) => {
    paint.call(material, shader, renderer);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        float paintedPanel = smoothstep(0.0, 0.78, paintSample.a);
        roughnessFactor = mix(roughnessFactor, 0.42, paintedPanel);
        metalnessFactor = mix(metalnessFactor, 0.1, paintedPanel);`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          material.clearcoat = mix(material.clearcoat, clearcoat, paintedPanel);
        #endif`);
  };
}

export function sportPaint(type: Exclude<SpecialPaintType, 'moto' | 'bavarian' | 'tofu86'>, embedded = false) {
  const variants = VEHICLE_PAINTS[type];
  return {
    variants, factoryPaint: variants[0], shaderPaint: true,
    paintMap: `assets/cars/${type}/paint-mask.png`,
    shadedMask: true,
    paintOverlay: type === 'kanjo' ? smoothKanjoPaint : undefined,
    embeddedLivery: embedded ? SPECIAL_PAINTS[type] : undefined,
  };
}
