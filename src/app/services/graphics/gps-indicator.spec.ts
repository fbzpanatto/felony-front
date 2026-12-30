import { PerspectiveCamera, Vector2 } from 'three';
import { GpsIndicator } from './gps-indicator';

describe('GpsIndicator', () => {
  it('points to a target out of view and measures the screen only when it changes', () => {
    const parent = document.createElement('div'), canvas = document.createElement('canvas');
    parent.style.cssText = 'position:relative;width:1280px;height:720px';
    parent.append(canvas);
    document.body.append(parent);
    const camera = new PerspectiveCamera(60, 16 / 9, .1, 500);
    camera.updateMatrixWorld();
    const gps = new GpsIndicator();
    const show = (x: number, z: number, active = true) => gps.update(canvas, camera, new Vector2(x, z), 'M0 0', 0, 800, active, m => m + ' m');
    try {
      show(300, -10);
      const mark = parent.querySelector<HTMLElement>('.gps-mark')!, host = mark.parentElement!;
      const width = spyOnProperty(host, 'clientWidth').and.callThrough();
      expect(mark.style.display).toBe('block');
      expect(parent.querySelector('.gps-mark__dist')!.textContent).toBe('800 m');
      show(-300, -10);
      expect(mark.style.transform).toContain('translate(');
      expect(width).not.toHaveBeenCalled();
      window.dispatchEvent(new Event('resize'));
      show(-300, -10);
      expect(width).toHaveBeenCalledTimes(1);
      show(0, -100);
      expect(mark.style.display).toBe('none');
      show(300, -10, false);
      expect(mark.style.display).toBe('none');
      expect(document.querySelectorAll('.gps-mark').length).toBe(1);
    } finally {
      parent.remove();
    }
  });
});
