import * as THREE from 'three';

// Porto Norte pilot palette; six skins x five hairs keeps every pair reachable in 30 slots (person-appearance.spec).
export const PERSON_SKIN_COLORS = [0xf0ceb2, 0xdcb18d, 0xb77e58, 0x965d42, 0x794632, 0x4b3028] as const;
export const PERSON_HAIR_COLORS = [0x242323, 0x493323, 0x705640, 0x9b8057, 0x9b9187] as const;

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

function paletteGLSL(colors: readonly number[]): string {
  return colors.map(hex => `vec3(${new THREE.Color(hex).toArray().map(channel => channel.toFixed(8)).join(',')})`).join(',');
}

export const PERSON_APPEARANCE_GLSL = `
attribute vec3 personAppearance;
vec3 personColor(float slot, float region) {
  if (region < 1.5) {
    vec3 skin[${PERSON_SKIN_COLORS.length}] = vec3[](${paletteGLSL(PERSON_SKIN_COLORS)});
    return skin[int(mod(slot * 17.0 + floor(slot / 4.0) * 5.0 + 2.0, ${PERSON_SKIN_COLORS.length}.0))];
  }
  vec3 hair[${PERSON_HAIR_COLORS.length}] = vec3[](${paletteGLSL(PERSON_HAIR_COLORS)});
  return hair[int(mod(slot * 11.0 + floor(slot / 4.0) * 7.0 + 1.0, ${PERSON_HAIR_COLORS.length}.0))];
}
`;

export const PERSON_APPEARANCE_VERTEX = `
#ifdef USE_INSTANCING
  if (personAppearance.x > 0.5) {
    // Body batches contain every fourth slot; limbs contain every slot.
    float slot = float(gl_InstanceID) * personAppearance.y + personAppearance.z;
    vColor.rgb = personColor(slot, personAppearance.x);
  }
#endif
`;
