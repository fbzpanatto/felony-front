import { minimumDriveElevation } from './mountain-camera';

describe('Drive camera ground coverage', () => {
  it('keeps distant corners within range throughout zoom and camera transitions', () => {
    for (const distance of [72, 220]) {
      for (const aspect of [0.6, 1, 16 / 9, 3.5]) {
        for (const zoom of [8, 18, 32]) {
          const height = Math.min(zoom, 54 / aspect);
          const top = height * 1.26;
          const right = height * aspect;
          const angle = minimumDriveElevation(distance, top, right, 135);
          const scale = 1 / (1 - top / (distance * Math.tan(angle)));
          const reach = Math.hypot(scale * right, scale * top / Math.sin(angle));
          expect(reach).toBeLessThanOrEqual(135);
          expect(reach).toBeGreaterThan(133);
        }
      }
    }
  });
});
