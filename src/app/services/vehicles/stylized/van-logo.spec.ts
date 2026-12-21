import * as THREE from 'three';
import { Vehicle } from '../../../models/vehicle';
import { VAN_BRAND_PAINTS, VAN_BRANDS, VAN_ORANGE, VAN_PALETTE, vanBrandIndex } from '../../../models/vehicle-liveries';
import { trafficOverlayMaps } from '../../graphics/traffic-texture-prewarm';
import { atlasMaterial } from './kaido/glb';
import { VAN_GLB } from './van-glb';

describe('Traffic van logos', () => {
  it('reserves 40% of rolls for seven equally likely brands', () => {
    const rolls = Array.from({ length: 700 }, (_, i) => vanBrandIndex((i + 0.5) / 700));
    expect(rolls.filter(i => i === -1).length).toBe(420);
    expect(vanBrandIndex(0.4)).toBe(-1);
    expect(VAN_BRANDS.length).toBe(7);
    for (const index of VAN_BRANDS.keys()) expect(rolls.filter(i => i === index).length).toBe(40);
  });

  it('keeps brand colors exclusive to traffic and outside the workshop palette', () => {
    expect(new Set([...VAN_PALETTE, ...VAN_BRAND_PAINTS]).size).toBe(11);
    for (const paint of VAN_BRAND_PAINTS) {
      expect(new Vehicle('traffic', 'van', paint).color).toBe(paint);
      expect(new Vehicle('player', 'van', paint).color).toBe(VAN_ORANGE);
    }
  });

  it('reuses one overlay across all brands and keeps solid paint independent', () => {
    const source = new THREE.MeshStandardMaterial();
    const base = new THREE.Texture();
    const paint = (hex: number) => atlasMaterial(source, base, VAN_GLB, hex);
    const overlay = trafficOverlayMaps.get(paint(VAN_BRAND_PAINTS[0]))!;
    expect(overlay).toBeInstanceOf(THREE.CanvasTexture);
    const image = overlay.image as HTMLCanvasElement;
    expect([image.width, image.height]).toEqual([1024, 1024]);
    for (const hex of VAN_BRAND_PAINTS) {
      const material = paint(hex);
      expect(material.map).toBe(base);
      expect(paint(hex)).toBe(material);
      expect(trafficOverlayMaps.get(material)).toBe(overlay);
      expect(material.customProgramCacheKey()).toBe('glbPaint:vanLogo');
    }
    for (const hex of VAN_PALETTE) {
      expect(paint(hex).customProgramCacheKey()).toBe('glbPaint');
      expect(trafficOverlayMaps.has(paint(hex))).toBeFalse();
    }
  });
});
