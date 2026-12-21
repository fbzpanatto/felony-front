import * as THREE from 'three';
import { sunDir } from '../../models/daytime';
import { createSceneLights, SunShadowFollow } from './scene-rig';
import { shadowTrial, softenShadowBoundary } from './sun-trial';

describe('Sun shadow trial', () => {
  it('defaults to dynamic shadows and preserves explicit comparison modes', () => {
    expect(shadowTrial('')).toBe('dynamic');
    expect(shadowTrial('?world=campos')).toBe('dynamic');
    expect(shadowTrial('?shadows=other')).toBe('dynamic');
    expect(shadowTrial('?shadows=fixed')).toBe('fixed');
    expect(shadowTrial('?shadows=dynamic')).toBe('dynamic');
    expect(shadowTrial('?shadows=hybrid')).toBe('hybrid');
    expect(shadowTrial('?shadows=stable')).toBe('stable');
  });

  it('attenuates directional shadow edges without changing point lights', () => {
    const chunk = THREE.ShaderChunk.lights_fragment_begin;
    const faded = softenShadowBoundary(chunk);
    expect(faded).toContain('abs(vDirectionalShadowCoord[ i ].x - 0.5)');
    expect(faded).toContain('abs(vDirectionalShadowCoord[ i ].y - 0.5)');
    expect(faded).toContain('pointLightShadow.shadowIntensity,');
  });

  it('updates continuously or reuses stationary shadows until the sun moves enough', () => {
    const { sun } = createSceneLights(new THREE.Scene());
    const renderer = { shadowMap: { enabled: true } } as THREE.WebGLRenderer;
    const follow = new SunShadowFollow();
    const dir = new THREE.Vector3();
    const update = (hour: number, continuous: boolean) => {
      sunDir(hour, dir);
      return follow.update(sun, renderer, dir, 7908, -48815, undefined, 968, continuous);
    };
    expect(update(9, true)).toBeTrue();
    expect(sun.position.x).toBeGreaterThan(sun.target.position.x);
    expect(update(9, true)).toBeFalse();
    expect(update(9.002, false)).toBeFalse();
    expect(update(9.002, true)).toBeTrue();
    expect(update(15, false)).toBeTrue();
    expect(sun.position.x).toBeLessThan(sun.target.position.x);
  });
});
