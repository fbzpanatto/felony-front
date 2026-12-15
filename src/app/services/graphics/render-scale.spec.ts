import { cappedPixelRatio, renderRatioCap } from './render-scale';

describe('cappedPixelRatio', () => {
  it('never raises a preset or Intel ratio at 1080p', () => {
    for (const ratio of [0.75, 0.8, 0.85, 1]) {
      expect(cappedPixelRatio(1920, 1080, ratio)).toBe(ratio);
    }
    expect(cappedPixelRatio(1920, 1080, 2)).toBe(1);
    expect(cappedPixelRatio(3840, 2160, 0.75)).toBe(0.5);
  });

  it('limits pixel area with a single scale for both axes', () => {
    for (const [width, height] of [[3440, 1440], [1080, 1920], [1366, 768]]) {
      const ratio = cappedPixelRatio(width, height, 2);
      expect(width * height * ratio * ratio).toBeCloseTo(1920 * 1080);
      expect(Math.floor(width * ratio) * Math.floor(height * ratio)).toBeLessThanOrEqual(1920 * 1080);
    }
  });
});

describe('renderRatioCap', () => {
  it('caps integrated Intel GPUs', () => {
    expect(renderRatioCap('ANGLE (Intel, Vulkan 1.4.318 (Intel(R) UHD Graphics (CML GT2) (0x00009BC4)), Intel open-source Mesa driver)')).toBe(0.75);
    expect(renderRatioCap('ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe(0.75);
    expect(renderRatioCap('ANGLE (Intel, Intel(R) Arc(TM) Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe(0.75);
  });

  it('keeps discrete GPUs at full ratio', () => {
    expect(renderRatioCap('ANGLE (NVIDIA, Vulkan 1.4.329 (NVIDIA NVIDIA GeForce GTX 1650 (0x00001F99)), NVIDIA)')).toBe(Infinity);
    expect(renderRatioCap('ANGLE (Intel, Intel(R) Arc(TM) A770 Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe(Infinity);
    expect(renderRatioCap('ANGLE (AMD, AMD Radeon RX 6600 Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe(Infinity);
  });
});
