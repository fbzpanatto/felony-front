import * as T from 'three';
import { ChunkViewCull } from '../../graphics/chunk-view-cull';
import { STATIC_SHADOW } from '../../graphics/shadow-cache';
import { asphaltReduction } from '../../graphics/pixel-surface';
import { EDGE_INSET, LANE_WIDTH, type RoadSection } from './real-road';
import { pavement, serraPavement } from './road-mesh';

describe('SP-123 asphalt', () => {
  it('paints only the Anime driving surface and reuses the program across style changes', () => {
    const radius = LANE_WIDTH + EDGE_INSET;
    const section = (z: number): RoadSection => ({
      p: new T.Vector3(0, 0, z), tx: 0, tz: 1, leftCut: 0, rightCut: 0, meters: 150 + z, divider: 0, radius,
      layout: { lanes: 2, travelLanes: 1, radius, divider: 0, structure: 'road' },
    });
    const road = { sections: [section(-6), section(0), section(6)] };
    const root = new T.Group(), view = new ChunkViewCull();
    root.userData[STATIC_SHADOW] = true;
    const standard = pavement(road, [0, 1], () => true);
    const deck = serraPavement(root, road, [0, 1], () => true);
    const next = serraPavement(root, road, [1], () => true);
    expect(deck.material).toBe(next.material);
    expect(deck.material).toBe(standard.material);

    const renderer = new T.WebGLRenderer();
    const target = new T.WebGLRenderTarget(128, 128);
    const camera = new T.OrthographicCamera(-6, 6, 6, -6, .1, 30);
    camera.position.set(0, 10, 0);
    camera.up.set(0, 0, -1);
    camera.lookAt(0, 0, 0);
    const scene = new T.Scene();
    scene.add(root, new T.AmbientLight(0xffffff, Math.PI));
    const reduction = asphaltReduction.value;
    const draw = (mesh: T.Mesh, anime: boolean, pixel = 0) => {
      asphaltReduction.value = pixel;
      const buffer = new Uint8Array(128 * 128 * 4);
      root.add(mesh);
      view.hide(scene, camera, undefined, pixel > 0, anime);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      expect(renderer.info.render.calls).toBe(1);
      renderer.readRenderTargetPixels(target, 0, 0, 128, 128, buffer);
      view.show();
      root.remove(mesh);
      return buffer;
    };
    const same = (a: Uint8Array, b: Uint8Array) => a.every((byte, i) => byte === b[i]);
    try {
      const reference = draw(standard, false);
      expect(same(draw(standard, true), reference)).toBeTrue();
      expect(same(draw(deck, false), reference)).toBeTrue();
      expect(same(draw(deck, true), reference)).toBeFalse();
      expect(deck.material).not.toBe(standard.material);
      expect(deck.material).toBe(next.material);
      const programs = renderer.info.programs!.length;
      expect(same(draw(deck, false, .15), draw(standard, false, .15))).toBeTrue();
      expect(same(draw(deck, false), reference)).toBeTrue();
      expect(deck.material).toBe(standard.material);
      draw(deck, true);
      expect(renderer.info.programs!.length).toBe(programs);

      const geometry = deck.geometry;
      const layer = geometry.getAttribute('pavement');
      geometry.setIndex(Array.from(geometry.index!.array).filter(i => layer.getW(i) <= 0));
      const markings = draw(deck, false);
      expect(markings.some(x => x > 0)).toBeTrue();
      expect(same(draw(deck, true), markings)).toBeTrue();
      expect(renderer.getContext().getError()).toBe(0);
    } finally {
      asphaltReduction.value = reduction;
      for (const mesh of [standard, deck, next]) mesh.geometry.dispose();
      target.dispose();
      renderer.dispose();
    }
  });
});
