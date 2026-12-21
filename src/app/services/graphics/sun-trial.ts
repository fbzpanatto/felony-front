import { isDevMode, signal } from '@angular/core';
import { ShaderChunk, ShaderLib } from 'three';
import { environment } from '../../../environments/environment';

export type ShadowTrial = 'fixed' | 'stable' | 'dynamic' | 'hybrid';

export function shadowTrial(search: string): ShadowTrial {
  const mode = new URLSearchParams(search).get('shadows');
  return mode === 'fixed' || mode === 'stable' || mode === 'hybrid' ? mode : 'dynamic';
}

export function softenShadowBoundary(chunk: string): string {
  return chunk.replace('directionalLightShadow.shadowIntensity,', `
    directionalLightShadow.shadowIntensity *
    (1.0 - smoothstep(devShadowRange.x, devShadowRange.y, max(
      abs(vDirectionalShadowCoord[ i ].x - 0.5),
      abs(vDirectionalShadowCoord[ i ].y - 0.5)
    ))),`);
}

const enabled = !environment.production && isDevMode();
const initial = shadowTrial(typeof location === 'undefined' ? '' : location.search);
const mode = signal<ShadowTrial>(initial);
export const shadowMode = mode.asReadonly();

// Three clones Vector2 uniforms. A plain pair stays shared across compiled materials.
const range = initial === 'fixed' ? { x: 1, y: 2 } : { x: .32, y: .49 };
export { range as shadowFadeRange };

export function setShadowMode(next: ShadowTrial): void {
  if (!enabled) return;
  range.x = next === 'fixed' ? 1 : .32;
  range.y = next === 'fixed' ? 2 : .49;
  mode.set(next);
}

if (enabled || initial !== 'fixed') {
  for (const name of ['standard', 'physical', 'phong', 'lambert', 'toon']) {
    const shader = ShaderLib[name];
    shader.uniforms['devShadowRange'] = { value: range };
    shader.fragmentShader = 'uniform vec2 devShadowRange;\n' + shader.fragmentShader.replace(
      '#include <lights_fragment_begin>', softenShadowBoundary(ShaderChunk.lights_fragment_begin));
  }
}
