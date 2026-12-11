import { drawMinimapMarkers, MINIMAP_PX, MINIMAP_ZOOM, MinimapCopLike, MinimapSnapshot } from './hud';

describe('Minimap police markers', () => {
  function render(overrides: Partial<MinimapSnapshot> = {}): CanvasRenderingContext2D {
    const canvas = document.createElement('canvas');
    canvas.width = MINIMAP_PX;
    canvas.height = MINIMAP_PX;
    const context = canvas.getContext('2d')!;
    drawMinimapMarkers(context, 0, 0, overrides.cops ?? [], overrides.heli ?? null);
    return context;
  }

  function pixel(context: CanvasRenderingContext2D, x: number, z: number): number[] {
    return Array.from(context.getImageData(MINIMAP_PX / 2 + x * MINIMAP_ZOOM,
      MINIMAP_PX / 2 + z * MINIMAP_ZOOM, 1, 1).data);
  }

  const cop: MinimapCopLike = { id: 'patrol', alive: true, isBlock: false, pos: { x: -100, y: 50 } };

  it('restores live police positions with the previous blue marker', () => {
    expect(pixel(render({ cops: [cop] }), -100, 50)).toEqual([122, 145, 180, 255]);
  });

  it('keeps roadblocks visually distinct from moving police', () => {
    expect(pixel(render({ cops: [{ ...cop, isBlock: true }] }), -100, 50)).toEqual([237, 21, 52, 255]);
  });

  it('omits destroyed police', () => {
    const baseline = render().getImageData(0, 0, MINIMAP_PX, MINIMAP_PX).data;
    const actual = render({ cops: [{ ...cop, alive: false }] }).getImageData(0, 0, MINIMAP_PX, MINIMAP_PX).data;
    expect(actual).toEqual(baseline);
  });

  it('restores the helicopter as a red diamond with a blue center', () => {
    const context = render({ heli: { x: 100, y: -50 } });
    expect(pixel(context, 100, -50)).toEqual([122, 145, 180, 255]);
    expect(pixel(context, 100, -50 + 4 / MINIMAP_ZOOM)).toEqual([237, 21, 52, 255]);
  });
});
