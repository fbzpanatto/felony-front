export function pedestrianGap(x: number, y: number, z: number, angle: number, halfLength: number,
  halfWidth: number, footX: number, footY: number, footZ: number): number {
  if (Math.abs(y - footY) > 1.5) return Infinity;
  const dx = footX - x, dz = footZ - z;
  const fx = Math.sin(angle), fz = Math.cos(angle);
  const along = dx * fx + dz * fz;
  if (along < 0 || Math.abs(dx * fz - dz * fx) > halfWidth + 0.65) return Infinity;
  return Math.max(0, along - halfLength - 1.2);
}
