export const ROOF_TILE = 15;

export const ROOF_TILE_GLSL = /* glsl */`vec3 tileShade( vec3 base ) {
  vec3 p = vWallPos;
  // vWallNor skips the inverse transpose, so a stretched roof piece reports a tilted normal
  vec3 n = normalize( cross( dFdx( p ), dFdy( p ) ) );
  n *= sign( n.y );
  if ( n.y < 0.3 ) return base;
  float run = length( n.xz );
  float tone = 0.93 + 0.14 * wallNoise( p.xz * 0.35 + p.y * 0.2 );
  if ( run < 0.08 ) return base * tone;
  vec2 d = n.xz / run;
  float along = dot( p.xz, vec2( -d.y, d.x ) );
  float course = p.y / 0.36;
  float px = max( max( fwidth( along ), fwidth( course ) * 0.36 ), 0.001 );
  float fine = 1.0 - smoothstep( 0.1, 0.3, px );
  float barrel = 0.5 + 0.5 * cos( 6.2832 * along / 0.44 );
  float lap = smoothstep( 0.68, 1.0, fract( course ) );
  float tile = wallHash( floor( vec2( along / 0.44 + 0.5, course ) ) );
  float shade = mix( 1.0, ( 0.8 + 0.28 * barrel ) * ( 1.0 - 0.38 * lap ) * ( 0.94 + 0.12 * tile ), fine );
  return base * vec3( 1.0, 0.92, 0.88 ) * tone * shade;
}`;
