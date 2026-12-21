import * as THREE from 'three';
import { pilotAsphaltKey } from './pilot-art';

describe('Pilot asphalt', () => {
  it('paints only on first use and shares the result across shader variants', () => {
    const materials: Record<string, THREE.Material> = {};
    const key = pilotAsphaltKey(materials);
    const material = materials[key] as THREE.MeshStandardMaterial;
    const texture = material.map!;
    const canvas = texture.image as HTMLCanvasElement;
    const alpha = () => canvas.getContext('2d')!.getImageData(0, 0, 1, 1).data[3];
    const compile = () => material.onBeforeCompile(
      { uniforms: {}, fragmentShader: '' } as THREE.WebGLProgramParametersWithUniforms,
      {} as THREE.WebGLRenderer);
    expect(alpha()).toBe(0);
    compile();
    expect(alpha()).toBe(255);
    const version = texture.version;
    compile();
    expect(texture.version).toBe(version);
    expect(materials[pilotAsphaltKey(materials)]).toBe(material);
    expect(material.map).toBe(texture);
  });
});
