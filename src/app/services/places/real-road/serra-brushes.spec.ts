import * as T from 'three';
import { bindSerraBrushes } from './serra-brushes';

describe('SP-123 slope brushes', () => {
  function bind(): T.CanvasTexture {
    const shader = jasmine.createSpyObj<T.WebGLProgramParametersWithUniforms>('shader', [], { uniforms: {}, fragmentShader: '' });
    bindSerraBrushes(shader);
    return shader.uniforms['tuftMap'].value;
  }

  it('shares one repeating linear mask across terrain materials', () => {
    const mask = bind();
    expect(bind()).toBe(mask);
    expect(mask.wrapS).toBe(T.RepeatWrapping);
    expect(mask.wrapT).toBe(T.RepeatWrapping);
    expect(mask.colorSpace).toBe(T.NoColorSpace);
    expect(mask.generateMipmaps).toBeTrue();
  });

  it('keeps distinct blade, sweep and dab masks after painting', () => {
    const canvas: HTMLCanvasElement = bind().image;
    const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
    const isolated = [false, false, false];
    for (let i = 0; i < pixels.length; i += 4) {
      for (let channel = 0; channel < 3; channel++) {
        if (pixels[i + channel] > 128 && !pixels[i + (channel + 1) % 3] && !pixels[i + (channel + 2) % 3]) {
          isolated[channel] = true;
        }
      }
      if (isolated.every(Boolean)) break;
    }
    expect(isolated).toEqual([true, true, true]);
  });
});
