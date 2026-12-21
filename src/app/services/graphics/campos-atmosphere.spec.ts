import { Color, FogExp2, RepeatWrapping, Vector3 } from 'three';
import { PILOT_FOG_DENSITY } from '../../models/pilot-daylight';
import { CAMPOS_TOP } from '../../models/world-descriptor';
import { mountainOrigin } from '../challenges/mountain/campos-data';
import { canopyMap, camposHaze, mountainWeight, ridgeMap, ridgeOrigin, SerraFog } from './campos-atmosphere';
import { renderOrigin } from './render-origin';

describe('Campos mountain atmosphere', () => {
  it('fades outside the mountain corridor and restores the original fog', () => {
    const horizon = new Color(0xd8ac89);
    const fog = new FogExp2(0);
    const weight = mountainWeight(7908, -48815);
    expect(weight).toBe(1);
    expect(mountainWeight(3154, -43500)).toBe(1);
    expect(mountainWeight(CAMPOS_TOP.x + 6650, CAMPOS_TOP.z)).toBeCloseTo(0.5);
    expect(mountainWeight(0, 0)).toBe(0);
    camposHaze(fog, horizon, weight, 0, -48815);
    const town = fog.density;
    expect(town).toBeLessThan(PILOT_FOG_DENSITY);
    camposHaze(fog, horizon, weight, 1, -48815);
    expect(fog.density).toBeGreaterThan(town);
    camposHaze(fog, horizon, weight, 0, CAMPOS_TOP.z + 600);
    const transition = fog.density;
    expect(transition).toBeGreaterThan(town);
    camposHaze(fog, horizon, weight, 0, -43500);
    expect(fog.density).toBeGreaterThan(transition);
    expect(fog.density).toBeGreaterThan(PILOT_FOG_DENSITY);
    expect(fog.density).toBeLessThan(new SerraFog().density);
    expect(horizon.getHex()).toBe(0xd8ac89);
    camposHaze(fog, horizon, 0, 1, 0);
    expect(fog.density).toBe(PILOT_FOG_DENSITY);
    expect(fog.color.equals(horizon)).toBeTrue();
  });

  it('aligns both coordinate systems even after rebasing', () => {
    const drive = new Vector3(), drift = new Vector3();
    ridgeOrigin(drive, false);
    ridgeOrigin(drift, true);
    drive.add(new Vector3(CAMPOS_TOP.x - renderOrigin.x, CAMPOS_TOP.y, CAMPOS_TOP.z - renderOrigin.z));
    drift.add(new Vector3(mountainOrigin.x - renderOrigin.x, mountainOrigin.y, mountainOrigin.z - renderOrigin.z));
    expect(drive.distanceTo(drift)).toBeLessThan(0.001);
  });

  it('reuses a wrapping single-channel height map', () => {
    const map = ridgeMap();
    expect(ridgeMap()).toBe(map);
    expect(map.wrapS).toBe(RepeatWrapping);
    expect(map.wrapT).toBe(RepeatWrapping);
    expect(map.image.data?.byteLength).toBe(map.image.width * map.image.height);
  });

  it('reuses one small tile of clustered crowns with open clearings', () => {
    const map = canopyMap();
    expect(canopyMap()).toBe(map);
    expect(map.wrapS).toBe(RepeatWrapping);
    expect(map.wrapT).toBe(RepeatWrapping);
    const heights = map.image.data as Uint8Array;
    expect(heights.byteLength).toBeLessThanOrEqual(65536);
    expect(heights.some(h => h > 200)).toBeTrue();
    expect(heights.some(h => h === 0)).toBeTrue();
  });
});
