export const URBAN_CONCRETE = 32;
export const URBAN_PAVERS = 34;
export const URBAN_STREET_CURB = 35;

export const URBAN_SURFACES: Readonly<Record<string, number>> = {
  courtConcrete: URBAN_CONCRETE, parkTile: URBAN_CONCRETE, poolDeck: URBAN_CONCRETE,
  curb: URBAN_STREET_CURB, streetCurb: URBAN_STREET_CURB,
};

export const URBAN_GLSL = /* glsl */`
float urbanKind() {
  float kind = floor( vWallKind * 16.0 + 0.5 );
  return kind >= 32.0 && kind <= 35.0 ? kind : 0.0;
}

vec2 urbanUv() {
  vec3 n = normalize( vWallNor );
  return ( abs( n.y ) > 0.5 ? vWallPos.xz : vec2( abs( n.x ) > abs( n.z ) ? vWallPos.z : vWallPos.x, vWallPos.y ) ) / 2.0;
}

vec3 urbanShade( vec3 base ) {
  float kind = urbanKind();
  vec2 q = vWallPos.xz;
  float cloud = wallNoise( q * 0.11 );
  if ( kind > 33.5 && kind < 34.5 ) {
    float gray = dot( base, vec3( 0.2126, 0.7152, 0.0722 ) );
    return mix( vec3( gray ), base, 0.24 ) * vec3( 0.80, 0.82, 0.85 ) * ( 0.90 + 0.20 * cloud );
  }
  vec3 detail = uFacadeReady > 0.5 ? texture2D( uConcreteAlbedo, urbanUv() ).rgb * 4.0 : vec3( 1.0 );
  vec3 col = base * mix( vec3( 1.0 ), detail, 0.28 ) * ( 0.91 + 0.18 * cloud );
  if ( kind > 34.5 ) {
    float contact = 1.0 - smoothstep( 0.04, 0.22, vWallPos.y );
    col *= ( 0.97 + 0.06 * wallNoise( q * 0.7 + 3.1 ) ) * ( 1.0 - 0.18 * contact );
  }
  if ( kind < 32.5 && normalize( vWallNor ).y > 0.5 ) {
    float px = max( max( fwidth( q.x ), fwidth( q.y ) ), 0.001 );
    vec2 cell;
    float joint = wallCourses( q, vec2( 3.0 ), 0.0, 0.012, px, cell );
    col *= ( 0.97 + 0.06 * wallHash( cell ) ) * ( 1.0 - 0.12 * joint );
  }
  return col;
}

float urbanRoughness() {
  if ( urbanKind() < 34.5 || uFacadeReady < 0.5 ) return 0.9;
  return mix( 0.86, 0.96, texture2D( uConcreteAlbedo, urbanUv() ).a );
}

// Sky fill is strongly blue; shaded concrete reads neutral grey, so curbs take its luminance instead.
vec3 urbanAmbient( vec3 light ) {
  if ( urbanKind() < 34.5 ) return light;
  return mix( light, vec3( dot( light, vec3( 0.2126, 0.7152, 0.0722 ) ) ), 0.9 );
}

vec3 urbanNormal( vec3 n, vec3 viewPos, float faceDirection ) {
  if ( uFacadeReady < 0.5 ) return n;
  vec2 uv = urbanUv();
  vec2 xy = ( texture2D( uConcreteNormal, uv ).rg * 2.0 - 1.0 ) * 0.16;
  return uvNormal( xy, uv, n, viewPos, faceDirection );
}
`;
