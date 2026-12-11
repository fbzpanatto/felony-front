export const TANK_ENAMEL = 36;
export const TANK_WOOD = 37;

export const TANK_GLSL = /* glsl */`
float tankKind() {
  float kind = floor( vWallKind * 16.0 + 0.5 );
  return kind == 36.0 || kind == 37.0 ? kind : 0.0;
}

vec3 tankShade( vec3 base ) {
  vec3 p = vWallPos;
  float patches = wallNoise( p.xz * 2.0 + p.y * 0.3 );
  float streaks = wallNoise( p.xz * 9.0 + p.y * 0.12 );
  float wood = step( 36.5, tankKind() );
  float stave = vKitUv.x * 24.0;
  float px = max( fwidth( stave ), 0.001 );
  float seam = 1.0 - smoothstep( 0.025, 0.025 + px, min( fract( stave ), 1.0 - fract( stave ) ) );
  seam *= 1.0 - smoothstep( 0.3, 0.9, px );
  float grain = wallNoise( vec2( vKitUv.x * 190.0, vKitUv.y * 5.0 ) );
  float weather = 0.86 + 0.24 * patches - 0.12 * streaks;
  float boards = 0.88 + 0.24 * wallHash( vec2( floor( stave ), 3.0 ) ) + 0.08 * ( grain - 0.5 );
  return base * weather * mix( 1.0, boards * ( 1.0 - seam * 0.22 ), wood );
}
`;
