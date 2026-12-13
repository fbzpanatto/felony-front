export const ROOF_TILE = 15;

export const ROOF_TILE_GLSL = /* glsl */`vec3 tileShade( vec3 base ) {
  vec3 p = vWallPos;
  vec3 n = normalize( vWallNor );
  n *= sign( n.y );
  if ( n.y < 0.3 ) return base;
  float run = length( n.xz );
  float tone = 0.93 + 0.14 * wallNoise( p.xz * 0.35 + p.y * 0.2 );
  if ( run < 0.08 ) return base * tone;
  vec2 d = n.xz / run;
  float along = dot( p.xz, vec2( -d.y, d.x ) );
  float course = p.y / 0.36;
  float px = max( max( fwidth( along ), fwidth( course ) * 0.36 ), 0.001 );
  float fine = 1.0 - smoothstep( 0.035, 0.19, px );
  float barrel = 0.5 + 0.5 * cos( 6.2832 * along / 0.44 );
  float lap = 1.0 - smoothstep( 0.0, 0.2, abs( fract( course + 0.5 ) - 0.5 ) );
  float shade = mix( 0.9, ( 0.85 + 0.18 * barrel ) * ( 1.0 - 0.18 * lap ), fine );
  return base * vec3( 1.0, 0.92, 0.88 ) * tone * shade;
}`;
