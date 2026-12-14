import * as THREE from 'three';

export function setPersonAppearance(geometry: THREE.BufferGeometry, stride: number, offset: number,
  skin: number, hair: readonly number[] = []): void {
  const colors = geometry.getAttribute('color');
  const palette = [skin, ...hair].map(hex => new THREE.Color(hex));
  const data = new Float32Array(colors.count * 3);
  for (let i = 0; i < colors.count; i++) {
    const region = palette.findIndex(color => Math.abs(colors.getX(i) - color.r) < 0.00001
      && Math.abs(colors.getY(i) - color.g) < 0.00001 && Math.abs(colors.getZ(i) - color.b) < 0.00001);
    data[i * 3] = region < 0 ? 0 : region === 0 ? 1 : 2;
    data[i * 3 + 1] = stride;
    data[i * 3 + 2] = offset;
  }
  geometry.setAttribute('personAppearance', new THREE.BufferAttribute(data, 3));
}
