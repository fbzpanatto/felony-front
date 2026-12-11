import { CONFIG } from '../../models/constants';
import { Vehicle } from '../../models/vehicle';
import { IsoViewTracker } from './iso-view';

describe('IsoViewTracker.setYaw', () => {
  const player = { pos: { x: 0, y: 0 }, vel: { x: 0, y: 0 } } as unknown as Vehicle;
  const sinE = CONFIG.CAM_ISO_OFFSET[1] / Math.hypot(Math.hypot(CONFIG.CAM_ISO_OFFSET[0], CONFIG.CAM_ISO_OFFSET[2]), CONFIG.CAM_ISO_OFFSET[1]);
  const depth = CONFIG.CAM_ISO_D_FAST * CONFIG.CAM_ISO_ZOOM_MAX / sinE;

  it('moves the elongated axis of the view along with the camera', () => {
    spyOnProperty(window, 'innerWidth').and.returnValue(100);
    spyOnProperty(window, 'innerHeight').and.returnValue(100);
    const view = new IsoViewTracker();
    view.focus(player);
    const alongDefaultDepth = Math.SQRT1_2 * (depth - 1);
    expect(view.contains(alongDefaultDepth, alongDefaultDepth, 0)).toBeTrue();

    view.setYaw(Math.PI / 2);
    expect(view.contains(alongDefaultDepth, alongDefaultDepth, 0)).toBeFalse();
    expect(view.contains(-alongDefaultDepth, alongDefaultDepth, 0)).toBeTrue();
  });

  it('protects the zoomed-out edge and respects the half-width cap on ultrawide screens', () => {
    const width = spyOnProperty(window, 'innerWidth').and.returnValue(1920);
    spyOnProperty(window, 'innerHeight').and.returnValue(1080);
    const view = new IsoViewTracker();
    const halfWidth = CONFIG.CAM_ISO_D_FAST * CONFIG.CAM_ISO_ZOOM_MAX * 1920 / 1080;
    const edge = (halfWidth - 1) * Math.SQRT1_2;
    expect(view.contains(edge, -edge, 0)).toBeTrue();
    width.and.returnValue(3840);
    const outside = 81 * Math.SQRT1_2;
    expect(view.contains(outside, -outside, 0)).toBeFalse();
  });
});
