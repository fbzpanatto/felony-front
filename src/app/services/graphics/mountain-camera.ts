import { Camera, OrthographicCamera, PerspectiveCamera } from 'three';

export class MountainCamera extends PerspectiveCamera {}

export function keepsVisibleDetail(camera: Camera): boolean {
  return camera instanceof OrthographicCamera || camera instanceof MountainCamera;
}
