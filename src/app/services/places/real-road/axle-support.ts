interface Ground {
  groundY(worldX: number, worldZ: number, patchX: number, patchZ: number): number | null;
}

interface AxlePose {
  readonly pos: { readonly x: number; readonly y: number };
  readonly angle: number;
  roadY: number;
  roadGrade: number;
}

export function supportAxles(ground: Ground, pose: AxlePose, span: number, patchHalfLength = 0): void {
  const half = span / 2;
  const sin = Math.sin(pose.angle), cos = Math.cos(pose.angle);
  const dx = sin * half, dz = cos * half;
  const px = sin * patchHalfLength, pz = cos * patchHalfLength;
  const front = ground.groundY(pose.pos.x + dx, pose.pos.y + dz, px, pz) ?? pose.roadY;
  const rear = ground.groundY(pose.pos.x - dx, pose.pos.y - dz, px, pz) ?? front;
  applyAxleHeights(pose, span, front, rear);
}

export function applyAxleHeights(pose: AxlePose, span: number, front: number, rear: number, grade?: number): void {
  pose.roadY = (front + rear) / 2;
  pose.roadGrade = grade ?? (front - rear) / span;
}
