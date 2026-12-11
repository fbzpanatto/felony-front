export const AZULEJO = 38;

export const AZULEJO_GLSL = /* glsl */`
bool azulejoHere() {
  return abs( floor( vWallKind * 16.0 + 0.5 ) - 38.0 ) < 0.5 && abs( vWallNor.y ) < 0.5;
}

vec3 azulejoShade( vec3 base ) {
  vec2 q = vec2( abs( vWallNor.x ) > abs( vWallNor.z ) ? vWallPos.z : vWallPos.x, vWallPos.y );
  vec2 uv = q / 0.32;
  vec2 tile = fract( uv ) - 0.5;
  float px = max( max( fwidth( uv.x ), fwidth( uv.y ) ), 0.001 );
  float edge = max( abs( tile.x ), abs( tile.y ) );
  float joint = smoothstep( 0.475 - px, 0.49 + px, edge );
  float flower = abs( length( tile ) - 0.24 - 0.055 * cos( atan( tile.y, tile.x + 0.000001 ) * 4.0 ) );
  float motif = 1.0 - smoothstep( 0.02, 0.04 + px, flower );
  motif *= 1.0 - smoothstep( 0.18, 0.5, px );
  float tone = 0.97 + 0.055 * wallHash( floor( uv ) );
  return base * tone * ( 1.0 - 0.08 * joint - 0.22 * motif );
}
`;
