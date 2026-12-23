import { Camera, OrthographicCamera, PerspectiveCamera } from 'three';

// Drift challenges only carry the player, so their cameras see the relief out to the horizon skirt.
export const MOUNTAIN_FAR = 200_000;
export const MIN_PERSPECTIVE_ZOOM = 0.6;

export class MountainCamera extends PerspectiveCamera {}

export function keepsVisibleDetail(camera: Camera): boolean {
  return camera instanceof OrthographicCamera || camera instanceof MountainCamera;
}

// Keep the far ground corners inside the traffic range with room for camera lead.
export function minimumDriveElevation(distance: number, top: number, right: number, range: number): number {
  let low = Math.atan2(top, distance);
  let high = Math.PI / 2;
  for (let i = 0; i < 12; i++) {
    const angle = (low + high) / 2;
    const sin = Math.sin(angle);
    const reach = range * (sin - top / distance * Math.cos(angle));
    if (top * top + (right * sin) ** 2 > reach * reach) low = angle;
    else high = angle;
  }
  return high;
}
