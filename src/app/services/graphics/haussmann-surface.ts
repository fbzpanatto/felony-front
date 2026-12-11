import { SHOP_SOLIDS } from '../../models/palette';

export const HAUSSMANN_STONE = 24;
export const HAUSSMANN_PLASTER = 25;
export const HAUSSMANN_BRICK = 26;
export const HAUSSMANN_TRIM = 27;
export const HAUSSMANN_ROOF = 28;
export const HAUSSMANN_GLASS = 29;
export const HAUSSMANN_WINDOW = 30;
export const HAUSSMANN_CURTAIN = 31;

const SURFACES: readonly (readonly [string, number])[] = [
  ...['euWallLime', 'euWallGrey', 'euWallHoney'].map(key => [key, HAUSSMANN_STONE] as const),
  ...['euOchre', 'euSienna', 'euRose', 'euYellow'].map(key => [key, HAUSSMANN_PLASTER] as const),
  ...['euDutchBrick', 'shopChimney'].map(key => [key, HAUSSMANN_BRICK] as const),
  ...['euTrimLime', 'euTrimGrey', 'euTrimHoney', 'euTrimOchre', 'euTrimSienna', 'euTrimRose', 'euTrimYellow', 'euTrimDutch'].map(key => [key, HAUSSMANN_TRIM] as const),
  ['euZinc', HAUSSMANN_ROOF], ['shopGlass', HAUSSMANN_GLASS], ['shopCurtain', HAUSSMANN_CURTAIN], ['window', HAUSSMANN_WINDOW],
];

export const HAUSSMANN_SURFACES: Readonly<Record<string, number>> = Object.fromEntries(
  SURFACES.map(([key, kind]) => [`haussmann_${key}`, kind]),
);

export const HAUSSMANN_COLORS: Readonly<Record<string, number>> = Object.fromEntries(
  Object.keys(HAUSSMANN_SURFACES).map(key => [key, SHOP_SOLIDS[key === 'haussmann_window' ? 'shopGlass' : key.slice('haussmann_'.length)]]),
);

// Integer only because the floating origin sits on the 4800 m grid; mirrors the 0.71/1.13 seed in HAUSSMANN_WINDOW_VERTEX.
export const haussmannOriginSeed = (x: number, z: number): number => Math.round(0.71 * x + 1.13 * z);

export const HAUSSMANN_WINDOW_VERTEX = /* glsl */`
vHaussmannCore = vec4( 0.0 );
if ( abs( vWallKind * 16.0 - 30.0 ) < 0.5 ) {
  bool side = abs( objectNormal.x ) > 0.5;
  float span = length( side ? wallAxes[2] : wallAxes[0] );
  float along = side ? transformed.z : transformed.x;
  vec3 origin = modelMatrix[3].xyz;
  #ifdef USE_BATCHING
    origin = ( modelMatrix * batchingMatrix[3] ).xyz;
  #endif
  vHaussmannCore = vec4( ( along + 0.5 ) * span + 0.3,
    ( transformed.y + 0.5 ) * length( wallAxes[1] ), span + 0.6,
    floor( dot( origin.xz, vec2( 0.71, 1.13 ) ) + dot( normalize( vWallNor ), vec3( 3.0, 0.0, 7.0 ) ) + 0.5 ) + uWorldOrigin.w );
}
`;

export const HAUSSMANN_GLSL = /* glsl */`
float haussmannKind() {
  float kind = floor( vWallKind * 16.0 + 0.5 );
  return kind >= 24.0 && kind <= 31.0 ? kind : 0.0;
}

vec2 haussmannWallUv() {
  return vec2( abs( vWallNor.x ) > abs( vWallNor.z ) ? vWallPos.z : vWallPos.x, vWallPos.y );
}

vec2 haussmannRoofUv() {
  vec3 n = normalize( cross( dFdx( vWallPos ), dFdy( vWallPos ) ) );
  n *= sign( n.y );
  float run = length( n.xz );
  if ( run < 0.08 ) return vWallPos.xz / 1.2;
  vec2 d = n.xz / run;
  return vec2( dot( vWallPos.xz, vec2( -d.y, d.x ) ), vWallPos.y / run ) / 1.2;
}

float haussmannJoint( vec2 q ) {
  vec2 cell;
  float px = max( max( fwidth( q.x ), fwidth( q.y ) ), 0.001 );
  return wallCourses( q, vec2( 0.85, 0.38 ), 0.5, 0.006, px, cell );
}

vec3 haussmannWindow( vec3 base ) {
  bool upper = vHaussmannCore.y >= 3.7;
  float cols = clamp( floor( vHaussmannCore.z / ( upper ? 2.7 : 3.3 ) + 0.5 ), 1.0, 7.0 );
  vec2 grid = vec2( vHaussmannCore.x / vHaussmannCore.z * cols,
    upper ? ( vHaussmannCore.y - 3.7 ) / 3.2 : vHaussmannCore.y / 3.7 );
  vec2 room = floor( grid );
  vec2 pane = ( fract( grid ) - vec2( upper ? 0.29 : 0.3, upper ? 0.13 : 0.36 ) ) / vec2( upper ? 0.42 : 0.4, upper ? 0.75 : 0.4 );
  // Perspective interpolation must not perturb the per-window hash seed.
  float choice = wallHash( room + floor( vHaussmannCore.w + 0.5 ) );
  float facing = abs( dot( normalize( vWallNor ), normalize( cameraPosition + uWorldOrigin.xyz - vWallPos ) ) );
  float edge = min( min( pane.x, 1.0 - pane.x ), min( pane.y, 1.0 - pane.y ) );
  float reveal = mix( 0.52, 1.0, smoothstep( 0.0, 0.14, edge ) );
  vec3 tint = mix( vec3( 0.88, 0.97, 1.08 ), vec3( 1.12, 1.02, 0.88 ), choice );
  vec3 interior = ( base * ( 0.8 + 0.9 * choice ) + vec3( 0.015, 0.02, 0.025 ) ) * tint;
  interior *= 0.8 + 0.2 * smoothstep( 0.1, 0.9, pane.y );
  float blind = step( 0.68, choice ) * smoothstep( 0.24 + 0.3 * choice, 0.26 + 0.3 * choice, pane.y );
  float folds = 0.94 + 0.06 * cos( pane.x * 38.0 );
  float curtain = step( 0.27, choice ) * ( 1.0 - step( 0.68, choice ) ) * ( 1.0 - smoothstep( 0.22, 0.29, min( pane.x, 1.0 - pane.x ) ) );
  interior = mix( interior, vec3( 0.34, 0.32, 0.28 ) * tint * folds, max( blind, curtain ) );
  float fresnel = 0.06 + 0.055 * choice + 0.5 * pow( 1.0 - facing, 5.0 );
  return mix( interior * reveal, vec3( 0.27, 0.34, 0.4 ) * tint, fresnel );
}

vec3 haussmannShade( vec3 base ) {
  float kind = haussmannKind();
  vec2 q = haussmannWallUv();
  if ( kind == 30.0 ) return haussmannWindow( base );
  if ( kind == 31.0 ) return base * vec3( 0.65, 0.64, 0.61 ) * ( 0.96 + 0.04 * cos( q.x * 34.0 ) );
  if ( kind == 29.0 ) {
    vec3 n = normalize( vWallNor );
    float facing = abs( dot( n, normalize( cameraPosition + uWorldOrigin.xyz - vWallPos ) ) );
    float fresnel = 0.04 + 0.65 * pow( 1.0 - facing, 5.0 );
    float room = wallHash( floor( q / vec2( 2.7, 3.2 ) ) );
    vec3 interior = base * ( 0.6 + 0.5 * room );
    return mix( interior, vec3( 0.32, 0.39, 0.44 ), fresnel );
  }
  if ( kind == 28.0 ) {
    vec2 uv = haussmannRoofUv();
    vec3 detail = uFacadeReady > 0.5 ? texture2D( uSlateAlbedo, uv ).rgb * 4.0 : vec3( 1.0 );
    vec3 n = normalize( cross( dFdx( vWallPos ), dFdy( vWallPos ) ) );
    float flatTop = smoothstep( 0.94, 0.99, abs( n.y ) );
    float px = max( max( fwidth( uv.x ), fwidth( uv.y ) ), 0.001 );
    float seam = ( 1.0 - smoothstep( 0.008, 0.008 + px, min( fract( uv.x * 2.0 ), 1.0 - fract( uv.x * 2.0 ) ) ) ) * ( 1.0 - smoothstep( 0.1, 0.3, px ) );
    return base * mix( mix( vec3( 1.0 ), detail, 0.38 ), vec3( 0.96 - seam * 0.09 ), flatTop );
  }
  float cloud = wallNoise( q * vec2( 0.38, 0.14 ) ) * 0.65 + wallNoise( q * 0.85 + 17.0 ) * 0.35;
  float grain = wallNoise( q * 3.0 );
  float aging = 1.0 - 0.14 * ( 1.0 - smoothstep( 0.5, 3.0, q.y ) );
  vec3 col = mix( base, vec3( dot( base, vec3( 0.2126, 0.7152, 0.0722 ) ) ), 0.12 );
  if ( kind == 26.0 ) {
    vec2 cell;
    float px = max( max( fwidth( q.x ), fwidth( q.y ) ), 0.001 );
    float joint = wallCourses( q, vec2( 0.24, 0.075 ), 0.5, 0.004, px, cell );
    return col * ( 0.94 + 0.12 * wallHash( cell ) ) * ( 1.0 - 0.1 * joint ) * aging;
  }
  float joint = kind == 24.0 ? haussmannJoint( q ) : 0.0;
  if ( uFacadeReady > 0.5 && ( kind == 24.0 || kind == 25.0 ) ) {
    vec3 mineral = texture2D( uConcreteAlbedo, q / 2.0 ).rgb * 4.0;
    col *= mix( vec3( 1.0 ), mineral, kind == 24.0 ? 0.38 : 0.28 );
  }
  float variation = kind == 27.0 ? 0.025 : 0.3;
  return col * ( 1.0 + variation * ( cloud - 0.5 ) + 0.045 * ( grain - 0.5 ) ) * ( 1.0 - 0.12 * joint ) * aging;
}

float haussmannRoughness() {
  float kind = haussmannKind();
  if ( kind == 30.0 ) return 0.24;
  if ( kind == 31.0 ) return 0.94;
  if ( kind == 29.0 ) return 0.19;
  if ( kind == 28.0 ) return uFacadeReady > 0.5 ? clamp( texture2D( uSlateAlbedo, haussmannRoofUv() ).a, 0.62, 0.92 ) : 0.78;
  float grain = wallNoise( haussmannWallUv() * 2.0 );
  float rough = kind == 27.0 ? 0.76 : kind == 25.0 ? 0.91 : 0.84;
  if ( uFacadeReady > 0.5 && ( kind == 24.0 || kind == 25.0 ) ) rough = mix( rough, texture2D( uConcreteAlbedo, haussmannWallUv() / 2.0 ).a, 0.18 );
  return clamp( rough + 0.06 * ( grain - 0.5 ), 0.0, 1.0 );
}

vec3 haussmannNormal( vec3 n, vec3 viewPos, float faceDirection ) {
  float kind = haussmannKind();
  if ( kind >= 29.0 ) return n;
  if ( kind == 28.0 ) {
    if ( uFacadeReady < 0.5 || abs( normalize( cross( dFdx( vWallPos ), dFdy( vWallPos ) ) ).y ) > 0.94 ) return n;
    vec2 uv = haussmannRoofUv();
    return uvNormal( ( texture2D( uSlateNormal, uv ).rg * 2.0 - 1.0 ) * 0.3, uv, n, viewPos, faceDirection );
  }
  vec2 q = haussmannWallUv();
  float fine = 1.0 - smoothstep( 0.08, 0.3, max( fwidth( q.x ), fwidth( q.y ) ) );
  float h = wallNoise( q * 5.0 ) * 0.08 - ( kind == 24.0 ? haussmannJoint( q ) * 0.12 : 0.0 );
  n = bumpNormal( h, 0.06 * fine, n, viewPos, faceDirection );
  if ( uFacadeReady > 0.5 && ( kind == 24.0 || kind == 25.0 ) ) {
    vec2 uv = q / 2.0;
    return uvNormal( ( texture2D( uConcreteNormal, uv ).rg * 2.0 - 1.0 ) * 0.25, uv, n, viewPos, faceDirection );
  }
  return n;
}
`;
