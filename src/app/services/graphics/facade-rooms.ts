export const facadeRooms = `
  float roomFloor(float h) {
    return floor((h + .12) / 3.2);
  }
  float roomSeed(float seed, float floorId) {
    return fract(seed + .618 * floorId);
  }
  float roomOccupancy(float pick, float rooms, float shop) {
    float room = smoothstep(pick-.10,pick+.10,rooms*.87 + .055);
    return mix(room,1.,shop * smoothstep(.04,.28,rooms));
  }
  float roomBrightness(float across, float seed, float h, float floorId) {
    float wave = fract(across * .137 + seed);
    float light = .27 + .73 * smoothstep(.06,.47,abs(wave - .5));
    return light * (.38 + .62 * smoothstep(.0,1.7,h - 3.2 * floorId));
  }
  vec3 roomTint(float pick) {
    return mix(vec3(1.,.36,.08),vec3(1.,.65,.32),fract(3.7*pick));
  }
`;
