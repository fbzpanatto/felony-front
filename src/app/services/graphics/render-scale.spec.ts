import { renderRatioCap } from './render-scale';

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
