import { ARCHITECTURAL_WALL_COLORS } from './architectural-wall-colors';
import * as THREE from 'three';
import { URBAN_GLSL, URBAN_PAVERS, URBAN_SURFACES } from './urban-surface';
import { lawnSurfaceUniforms } from './lawn-surface';
import { HAUSSMANN_BRICK, HAUSSMANN_GLSL, HAUSSMANN_PLASTER, HAUSSMANN_ROOF, HAUSSMANN_STONE, HAUSSMANN_TRIM, HAUSSMANN_SURFACES, HAUSSMANN_WINDOW_VERTEX } from './haussmann-surface';
import { facadeSurfaceUniforms } from './facade-surface';
import { pilotNightUniforms } from './pilot-night';
import { worldOriginUniform } from './render-origin';
import { TANK_ENAMEL, TANK_GLSL, TANK_WOOD } from './tank-surface';
import { AZULEJO, AZULEJO_GLSL } from './azulejo-surface';
import { GLASS, GLASS_GLSL } from './glass-surface';
import { ROOF_TILE, ROOF_TILE_GLSL } from './roof-tile-surface';

export { GLASS } from './glass-surface';
export { ROOF_TILE } from './roof-tile-surface';

export const WALL_BRICK = 1;
export const WALL_ROUGHCAST = 2;
export const WALL_CONCRETE = 3;
export const WALL_PLASTER = 4;
const AWNING_CANVAS = 5;
export const ROOF_MEMBRANE = 6;
export const ROOF_GRAVEL = 7;
export const ROOF_PAVER = 8;
export const ROOF_SEAM = 9;
export const LEAF = 10;
export const WATER = 12;
export const LAWN = 13;
export const FLOWER = 14;
export const ASPHALT = 17;
export const GROUND = 18;
export const KIT_TRIM = 21;
export const FACADE_SLATE = 23;

const NO_SURFACE = 16;

export const WALL_SURFACE: boolean = typeof localStorage === 'undefined' || localStorage.getItem('wallSurface') !== '0';

const PILOT_WALL: Readonly<Record<number, number>> = {
  [HAUSSMANN_STONE]: WALL_PLASTER, [HAUSSMANN_PLASTER]: WALL_PLASTER, [HAUSSMANN_BRICK]: WALL_BRICK,
};

const BRICK_WALLS = ['standBrick', 'shopWallBrick', 'shopWallRust', 'amWallRed', 'amWallBrown', 'euDutchBrick', 'laBrick', 'houseClay', 'shopChimney', 'houseChimney'];
const PLASTER_WALLS = [
  'shopWallSlate', 'shopWallTeal', 'shopWallUmber', 'shopWallPale', 'amWallGrey',
  'shopWallStone', 'amWallTan', 'euWallLime', 'euWallHoney', 'euWallGrey', 'shopWallCream',
  'shopWallOlive', 'shopWallRose', 'shopWallMustard', 'amWallGreen', 'euOchre', 'euSienna', 'euRose', 'euYellow',
  'laWhite', 'laWallBlue', 'laWallPink', 'laWallYellow', 'laWallGreen',
  'houseWhite', 'houseCream', 'houseSage', 'houseSky', 'houseBlush', 'amHouseWhite', 'amHouseBlue', 'amHouseYellow', 'amHouseGrey',
];

export const WALL_SURFACES: Readonly<Record<string, number>> = {
  centralStone: HAUSSMANN_STONE, centralCornice: HAUSSMANN_TRIM, centralBrick: WALL_BRICK,
  centralPlaster: WALL_PLASTER, centralFloor: ROOF_PAVER,
  shopTank: TANK_ENAMEL, tankWood: TANK_WOOD,
  ptTileBlue: AZULEJO, ptTileGreen: AZULEJO,
  ...Object.fromEntries(Object.entries(HAUSSMANN_SURFACES).map(([key, kind]) => [key, PILOT_WALL[kind] ?? kind])),
  ...URBAN_SURFACES,
  ...Object.fromEntries(Object.keys(ARCHITECTURAL_WALL_COLORS).map(key => [key, WALL_PLASTER])),
  ...Object.fromEntries(BRICK_WALLS.map(key => [key, WALL_BRICK])),
  ...Object.fromEntries(PLASTER_WALLS.map(key => [key, WALL_PLASTER])),
  shopWallSand: WALL_ROUGHCAST, laWallOchre: WALL_ROUGHCAST,
  laRoughCream: WALL_ROUGHCAST, laRoughSand: WALL_ROUGHCAST,
  standConcrete: WALL_CONCRETE, amWallConcrete: WALL_CONCRETE, laConcrete: WALL_CONCRETE,
  shopAwningRed: AWNING_CANVAS, shopAwningTeal: AWNING_CANVAS, shopAwningTan: AWNING_CANVAS,
  lotAsphalt: ASPHALT,
  shopRoof: ROOF_MEMBRANE, jpDeckGreen: ROOF_MEMBRANE, amDeckSilver: ROOF_MEMBRANE,
  shopRoofGravel: ROOF_GRAVEL,
  shopRoofLight: ROOF_PAVER, laDeckClay: ROOF_PAVER, laDeckLime: ROOF_PAVER,
  euDeckLead: ROOF_SEAM,
  treeGreen: LEAF, treeDeep: LEAF, treeSage: LEAF, treePine: LEAF, treePalm: LEAF, treePink: LEAF, treeBlush: LEAF, treeAmber: LEAF, treeRust: LEAF,
  treeYellow: LEAF, treeViolet: LEAF, shrubGreen: LEAF, shrubOlive: LEAF, hedgeLeaf: LEAF,
  shopGlass: GLASS, windowGlass: GLASS,
  parkWater: WATER, parkWaterDeep: WATER, poolWater: WATER, lawnGreen: LAWN, lawnLight: LAWN, lawnTuft: LAWN, grass: LAWN, parkHedge: LEAF,
  bloomWhite: FLOWER,
  kitTrimCream: KIT_TRIM, kitTrimDark: KIT_TRIM, kitTrimGreen: KIT_TRIM, kitTrimRed: KIT_TRIM, kitTrimBlue: KIT_TRIM,
  euZinc: HAUSSMANN_ROOF, houseRoofSlate: HAUSSMANN_ROOF, amRoofShingle: HAUSSMANN_ROOF,
  amRoofDark: HAUSSMANN_ROOF, amRoofGreen: HAUSSMANN_ROOF, ruCopper: ROOF_SEAM,
  houseRoofClay: ROOF_TILE, amRoofClay: ROOF_TILE, houseRoofRed: ROOF_TILE, houseRoofBrown: ROOF_TILE,
  houseRoofTeal: ROOF_TILE, euTerracotta: ROOF_TILE, laClay: ROOF_TILE,
};

export function wallSurfaceAlpha(surface: number): number {
  return surface / NO_SURFACE;
}

const VERTEX_PARS = /* glsl */`
varying vec2 vKitUv;
varying vec4 vHaussmannCore;
varying vec3 vWallPos;
varying vec3 vWallNor;
varying float vWallKind;
uniform vec4 uWorldOrigin;
`;

const VERTEX_MAIN = (fixed: number): string => /* glsl */`
vec4 wallWorld = vec4( transformed, 1.0 );
mat3 wallAxes = mat3( modelMatrix );
#ifdef USE_BATCHING
  wallWorld = batchingMatrix * wallWorld;
  wallAxes = wallAxes * mat3( batchingMatrix );
#endif
vWallPos = ( modelMatrix * wallWorld ).xyz + uWorldOrigin.xyz;
vWallNor = wallAxes * objectNormal;
vKitUv = uv;
vWallKind = ${(fixed / NO_SURFACE).toFixed(4)};
#ifdef USE_BATCHING_COLOR
  vWallKind = getBatchingColor( getIndirectIndex( gl_DrawID ) ).a;
#endif
${HAUSSMANN_WINDOW_VERTEX}
`;

const FRAGMENT_PARS = /* glsl */`
varying vec2 vKitUv;
varying vec4 vHaussmannCore;
varying vec3 vWallPos;
varying vec3 vWallNor;
varying float vWallKind;
uniform vec4 uWorldOrigin;
uniform sampler2D uLawnMap;
uniform float uLawnMapReady;
uniform sampler2D uConcreteAlbedo;
uniform sampler2D uConcreteNormal;
uniform sampler2D uTrimAlbedo;
uniform sampler2D uTrimNormal;
uniform sampler2D uSlateAlbedo;
uniform sampler2D uSlateNormal;
uniform float uFacadeReady;
uniform float uStreet;
float wallHash( vec2 p ) {
  return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
}

float wallNoise( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( wallHash( i ), wallHash( i + vec2( 1.0, 0.0 ) ), f.x ),
              mix( wallHash( i + vec2( 0.0, 1.0 ) ), wallHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}

float wallCourses( vec2 q, vec2 size, float bond, float joint, float px, out vec2 cell ) {
  float row = floor( q.y / size.y );
  vec2 c = vec2( q.x / size.x + bond * mod( row, 2.0 ), q.y / size.y );
  cell = floor( c );
  vec2 f = fract( c );
  vec2 edge = min( f, 1.0 - f ) * size;
  float d = min( edge.x, edge.y );
  float line = 1.0 - smoothstep( joint - px, joint + px, d );
  return line * ( 1.0 - smoothstep( 0.2, 0.4, px ) );
}

${TANK_GLSL}
${AZULEJO_GLSL}

vec3 roofShade( vec3 base, float kind, vec2 q, float px ) {
  vec2 cell;
  float tone = 0.94 + 0.12 * ( wallNoise( q * 0.3 ) * 0.6 + wallNoise( q * 1.1 ) * 0.4 );
  if ( kind < 6.5 ) {
    float joint = wallCourses( q, vec2( 6.0, 1.2 ), 0.5, 0.03, px, cell );
    return base * tone * ( 0.98 + 0.04 * wallHash( cell ) ) * ( 1.0 - 0.12 * joint );
  }
  if ( kind < 7.5 ) {
    float grain = ( wallNoise( q * 7.0 ) - 0.5 ) * ( 1.0 - smoothstep( 0.1, 0.3, px ) );
    return base * tone * ( 1.0 + 0.12 * grain );
  }
  if ( kind < 8.5 ) {
    float joint = wallCourses( q, vec2( 1.0 ), 0.0, 0.025, px, cell );
    return base * tone * ( 0.96 + 0.08 * wallHash( cell ) ) * ( 1.0 - 0.14 * joint );
  }
  float joint = wallCourses( q.yx, vec2( 7.0, 1.1 ), 0.5, 0.03, px, cell );
  return base * tone * ( 0.97 + 0.06 * wallHash( cell ) ) * ( 1.0 - 0.16 * joint );
}

float leafNoise3( vec3 p ) {
  return ( wallNoise( p.xz + p.y * 0.71 ) + wallNoise( p.xy * 1.03 + 5.3 ) + wallNoise( p.zy * 0.97 - 2.1 ) ) / 3.0;
}

float leafClumps( vec3 p ) {
  float c = leafNoise3( p * 3.2 );
  float sprig = leafNoise3( p * 9.5 + 11.0 );
  return smoothstep( 0.32, 0.62, c ) * 0.75 + sprig * 0.25;
}

vec3 leafShade( vec3 base, vec3 n ) {
  vec3 p = vWallPos;
  float px = max( length( fwidth( p ) ), 0.001 );
  float fine = 1.0 - smoothstep( 0.12, 0.4, px );
  float dapple = wallNoise( p.xz * 0.9 + p.y * 0.8 ) * 0.6 + wallNoise( p.xz * 2.7 - p.y * 1.9 ) * 0.4;
  float lit = smoothstep( -0.3, 0.9, n.y );
  float clump = mix( 0.6, leafClumps( p ), fine );
  vec3 foliage = mix( vec3( dot( base, vec3( 0.2126, 0.7152, 0.0722 ) ) ), base, 0.85 );
  vec3 col = foliage * ( 0.58 + 0.48 * lit ) * ( 0.90 + 0.16 * dapple );
  col *= 0.78 + 0.28 * clump;
  float sun = lit * smoothstep( 0.45, 0.85, clump );
  return mix( col, col * vec3( 1.12, 1.08, 0.90 ), sun * 0.3 );
}

vec3 waterShade( vec3 base, vec2 q, float px ) {
  float swell = wallNoise( q * 0.35 ) * 0.6 + wallNoise( q * vec2( 1.1, 0.8 ) ) * 0.4;
  float glint = smoothstep( 0.66, 0.74, wallNoise( q * vec2( 2.6, 1.3 ) ) ) * ( 1.0 - smoothstep( 0.1, 0.3, px ) );
  return base * ( 0.86 + 0.3 * swell ) + vec3( 0.1, 0.13, 0.14 ) * glint;
}

float lawnHeight( vec2 q ) {
  float px = max( max( fwidth( q.x ), fwidth( q.y ) ), 0.001 );
  float tuft = smoothstep( 0.25, 0.75, wallNoise( q * 1.25 ) );
  float fine = 1.0 - smoothstep( 0.025, 0.06, px );
  return tuft * 0.8 + wallNoise( q * 3.4 + 7.0 ) * 0.2 * fine;
}

bool lawnGreen( vec3 c ) {
  return c.g > c.r * 1.1 && c.g > c.b * 1.15;
}

vec3 lawnShade( vec3 base, vec2 q, float px ) {
  float macro = wallNoise( q * 0.05 ) * 0.6 + wallNoise( q * 0.17 + 3.0 ) * 0.4;
  // World coordinates keep the paint and the scalloped fringe in the same phase.
  // The baked map is prefiltered and uses mipmaps; no subpixel blade noise here.
  vec3 col = uLawnMapReady > 0.5 ? texture2D( uLawnMap, q / 8.0 ).rgb : base * vec3( 0.94, 1.0, 0.9 );
  float gray = dot( col, vec3( 0.2126, 0.7152, 0.0722 ) );
  col = mix( vec3( gray ), col, 0.72 ) * vec3( 0.91, 0.80, 0.84 );
  return col * ( 0.78 + 0.38 * macro );
}

vec3 flowerShade( vec3 base, vec2 q ) {
  float head = smoothstep( 0.42, 0.6, wallNoise( q * 3.4 ) * 0.6 + wallNoise( q * 8.0 ) * 0.4 );
  return mix( vec3( 0.13, 0.24, 0.1 ), base * ( 0.9 + 0.3 * wallNoise( q * 1.3 ) ), head );
}

${GLASS_GLSL}

vec3 asphaltShade( vec3 base, vec2 q, float px ) {
  float cloud = wallNoise( q * 0.045 ) * 0.6 + wallNoise( q * 0.16 + 13.0 ) * 0.4;
  float mend = smoothstep( 0.62, 0.7, wallNoise( q * 0.07 + 31.0 ) );
  float fine = 1.0 - smoothstep( 0.06, 0.22, px );
  float grit = ( wallNoise( q * 5.3 ) - 0.5 ) * 0.7 + ( wallHash( floor( q * 11.0 ) ) - 0.5 ) * 0.3 * fine;
  float gray = dot( base, vec3( 0.2126, 0.7152, 0.0722 ) );
  float asphalt = 1.0 - smoothstep( 0.12, 0.32, gray );
  vec3 col = mix( base, vec3( gray ), 0.45 * asphalt );
  col *= mix( vec3( 1.0 ), vec3( 1.16, 1.14, 1.10 ), asphalt );
  col *= 1.0 + asphalt * ( 0.32 * ( cloud - 0.5 ) - 0.06 * mend );
  return col * ( 1.0 + 0.12 * grit * fine );
}

${ROOF_TILE_GLSL}

bool trimHere() {
  float kind = floor( vWallKind * ${NO_SURFACE.toFixed(1)} + 0.5 );
  return uFacadeReady > 0.5 && abs( kind - ${KIT_TRIM.toFixed(1)} ) < 0.5;
}

vec4 trimAlbedo() {
  return texture2D( uTrimAlbedo, vKitUv );
}

// Tangent frame from screen derivatives of any UV (three's perturbNormal2Arb), for maps without tangents.
vec3 uvNormal( vec2 xy, vec2 uv, vec3 n, vec3 viewPos, float faceDirection ) {
  vec3 q0 = dFdx( viewPos ), q1 = dFdy( viewPos );
  vec2 st0 = dFdx( uv ), st1 = dFdy( uv );
  vec3 q1perp = cross( q1, n ), q0perp = cross( n, q0 );
  vec3 t = q1perp * st0.x + q0perp * st1.x;
  vec3 b = q1perp * st0.y + q0perp * st1.y;
  float det = max( dot( t, t ), dot( b, b ) );
  float scale = det == 0.0 ? 0.0 : faceDirection * inversesqrt( det );
  return normalize( t * ( xy.x * scale ) + b * ( xy.y * scale ) + n * sqrt( max( 1.0 - dot( xy, xy ), 0.0 ) ) );
}

vec3 trimNormal( vec3 n, vec3 viewPos, float faceDirection ) {
  vec2 xy = texture2D( uTrimNormal, vKitUv ).rg * 2.0 - 1.0;
  return uvNormal( xy, vKitUv, n, viewPos, faceDirection );
}

// Slate on sloped roofs: rows follow the eave, the second coordinate runs up the slope (3 m per tile).
bool slateHere() {
  float kind = floor( vWallKind * ${NO_SURFACE.toFixed(1)} + 0.5 );
  return uFacadeReady > 0.5 && abs( kind - ${FACADE_SLATE.toFixed(1)} ) < 0.5;
}

vec2 slateUv( out bool sloped ) {
  vec3 p = vWallPos;
  // vWallNor skips the inverse transpose, so a stretched roof piece reports a tilted normal
  vec3 n = normalize( cross( dFdx( p ), dFdy( p ) ) );
  n *= sign( n.y );
  float run = length( n.xz );
  sloped = n.y > 0.2 && run > 0.08;
  vec2 d = sloped ? n.xz / run : vec2( 0.0, 1.0 );
  return vec2( dot( p.xz, vec2( -d.y, d.x ) ), p.y / max( run, 0.08 ) ) / 3.0;
}

vec2 masonryUv() {
  return vec2( abs( vWallNor.x ) > abs( vWallNor.z ) ? vWallPos.z : vWallPos.x, vWallPos.y );
}

float masonryHash( vec2 cell ) {
  uvec2 p = uvec2( ivec2( cell ) );
  uint h = ( p.x * 1597334677u ) ^ ( p.y * 3812015801u );
  h = ( h ^ ( h >> 16u ) ) * 2246822519u;
  return float( h ^ ( h >> 13u ) ) / 4294967296.0;
}

// Wrap before evaluating the low-frequency noise to preserve detail far from the origin.
float masonryWash( vec2 q ) {
  vec2 p = mod( q * 0.43, 256.0 );
  vec2 i = floor( p ), f = fract( p );
  f *= f * ( 3.0 - 2.0 * f );
  return mix( mix( masonryHash( i ), masonryHash( mod( i + vec2( 1, 0 ), 256.0 ) ), f.x ),
              mix( masonryHash( mod( i + vec2( 0, 1 ), 256.0 ) ), masonryHash( mod( i + 1.0, 256.0 ) ), f.x ), f.y );
}

vec3 wallBody( vec3 base, float kind, vec2 q, float px ) {
  float wash = masonryWash( q ) - 0.5;
  float grain = uFacadeReady > 0.5 ? texture2D( uConcreteAlbedo, q / 2.7 ).g * 4.0 - 1.0 : 0.0;
  if ( kind == ${WALL_ROUGHCAST.toFixed(1)} ) {
    float grit = ( wallNoise( mod( q * 19.0, 256.0 ) ) - 0.5 ) * ( 1.0 - smoothstep( 0.02, 0.08, px ) );
    return base * ( 1.0 + 0.18 * wash + 0.16 * grain + 0.42 * grit );
  }
  if ( kind == ${WALL_CONCRETE.toFixed(1)} ) {
    vec2 panel;
    float seam = wallCourses( q, vec2( 3.4, 1.25 ), 0.0, 0.012, px, panel );
    return base * ( 0.97 + 0.15 * wash + 0.25 * grain + 0.06 * wallHash( panel ) - 0.14 * seam );
  }
  if ( kind == ${WALL_PLASTER.toFixed(1)} ) return base * ( 1.0 + 0.10 * wash + 0.14 * grain );

  vec2 size = vec2( 0.32, 0.112 );
  vec2 course = q / size;
  course.x += 0.5 * mod( floor( course.y ), 2.0 );
  vec2 edge = ( 0.5 - abs( fract( course ) - 0.5 ) ) * size;
  float bevel = min( edge.x, edge.y );
  float aa = max( 0.001, px * 0.5 );
  float joint = 1.0 - smoothstep( 0.007 - aa, 0.007 + aa, bevel );
  float resolved = 1.0 - smoothstep( 0.025, 0.095, px );
  vec3 clay = base * ( 0.86 + 0.28 * masonryHash( floor( course ) ) );
  vec3 mortar = mix( base, vec3( 0.35, 0.29, 0.23 ), 0.56 );
  vec3 average = mix( base, mortar, 0.16 );
  return mix( average, mix( clay, mortar, joint ), resolved ) * ( 1.0 + 0.12 * wash + 0.20 * grain );
}

float urbanKind();
vec3 urbanShade( vec3 base );
float haussmannKind();
vec3 haussmannShade( vec3 base );

float nightArchitecture() {
  return smoothstep( 0.12, 0.92, uStreet );
}

vec3 nightMaterialColor( vec3 base ) {
  float luminance = dot( base, vec3( 0.2126, 0.7152, 0.0722 ) );
  return max( vec3( 0.0 ), mix( vec3( luminance ), base, 1.0 + 0.24 * nightArchitecture() ) );
}

vec3 awningCanvas( vec3 base, vec2 uv ) {
  float px = max( length( fwidth( uv ) ), 0.001 );
  float woven = ( wallNoise( uv * vec2( 190.0, 120.0 ) ) - 0.5 ) * ( 1.0 - smoothstep( 0.003, 0.015, px ) );
  float edge = min( uv.y, 1.0 - uv.y );
  float border = 1.0 - smoothstep( 0.014, 0.027, abs( edge - 0.07 ) );
  vec2 motif = abs( fract( vec2( uv.x * 5.0, uv.y ) ) - 0.5 );
  float diamond = 1.0 - smoothstep( 0.025, 0.05, abs( motif.x + motif.y * 0.8 - 0.25 ) );
  float pin = 1.0 - smoothstep( 0.034, 0.062, motif.x + motif.y );
  vec3 ink = mix( base, vec3( 0.63, 0.38, 0.15 ), max( max( 0.58 * border, 0.55 * diamond ), 0.72 * pin ) );
  return ink * ( 0.94 + 0.12 * wallNoise( uv * 7.0 ) + 0.20 * woven );
}

vec3 wallShade( vec3 base ) {
  if ( azulejoHere() ) return azulejoShade( nightMaterialColor( base ) );
  if ( tankKind() > 0.5 ) return tankShade( base );
  if ( urbanKind() > 0.5 ) return urbanShade( base );
  float haussmann = haussmannKind();
  if ( haussmann > 0.5 ) {
    bool masonry = haussmann >= ${HAUSSMANN_STONE.toFixed(1)} && haussmann <= ${HAUSSMANN_BRICK.toFixed(1)};
    return haussmannShade( masonry ? nightMaterialColor( base ) : base );
  }
  float kind = floor( vWallKind * ${NO_SURFACE.toFixed(1)} + 0.5 );
  if ( kind == ${AWNING_CANVAS.toFixed(1)} ) return awningCanvas( base, vKitUv );
  if ( kind < 0.5 || abs( kind - ${NO_SURFACE.toFixed(1)} ) < 0.5 || kind > 23.5 ) return base;
  if ( kind > 22.5 ) {
    bool sloped;
    vec2 uv = slateUv( sloped );
    if ( !slateHere() || !sloped ) return base;
    return ( base * texture2D( uSlateAlbedo, uv ).rgb * 4.0 * mix( 1.0, texture2D( uSlateNormal, uv ).b, 0.6 ) );
  }
  if ( kind > 20.5 ) {
    return trimHere() ? base * trimAlbedo().rgb * 4.0 * mix( 1.0, texture2D( uTrimNormal, vKitUv ).b, 0.6 ) : base;
  }
  vec3 n = normalize( vWallNor );
  if ( kind > 17.5 ) return n.y > 0.5 && lawnGreen( base ) ? lawnShade( base, vWallPos.xz, max( fwidth( vWallPos.x ), 0.001 ) ) : base;
  if ( kind > 16.5 ) return n.y > 0.5 ? asphaltShade( base, vWallPos.xz, max( fwidth( vWallPos.x ), 0.001 ) ) : base;
  if ( kind > 14.5 ) return tileShade( nightMaterialColor( base ) );
  if ( kind > 9.5 && kind < 10.5 ) return leafShade( base, n );
  if ( kind > 11.5 ) {
    if ( n.y < 0.5 ) return base;
    float grain = max( fwidth( vWallPos.x ), 0.001 );
    if ( kind < 12.5 ) return waterShade( base, vWallPos.xz, grain );
    return kind < 13.5 ? lawnShade( base, vWallPos.xz, grain ) : flowerShade( base, vWallPos.xz );
  }
  bool level = abs( n.y ) > 0.5;
  if ( level != ( kind > 5.5 && kind < 10.0 ) ) return base;
  if ( kind > 10.5 ) return glassShade( base, n );
  vec2 q = level ? vWallPos.xz : masonryUv();
  float px = max( max( fwidth( q.x ), fwidth( q.y ) ), 0.001 );
  if ( level ) return roofShade( base, kind, q, px );
  return wallBody( nightMaterialColor( base ), kind, q, px );
}
`;

const STYLE_PARS = /* glsl */`
bool lawnHere( vec3 col ) {
  float kind = floor( vWallKind * ${NO_SURFACE.toFixed(1)} + 0.5 );
  bool lawn = abs( kind - ${LAWN.toFixed(1)} ) < 0.5 || ( abs( kind - ${GROUND.toFixed(1)} ) < 0.5 && lawnGreen( col ) );
  return lawn && vWallNor.y > 0.5;
}

vec3 bumpNormal( float h, float k, vec3 n, vec3 viewPos, float faceDirection ) {
  vec2 dh = vec2( dFdx( h ), dFdy( h ) ) * k;
  vec3 sx = normalize( dFdx( viewPos ) );
  vec3 sy = normalize( dFdy( viewPos ) );
  vec3 r1 = cross( sy, n );
  vec3 r2 = cross( n, sx );
  float det = dot( sx, r1 ) * faceDirection;
  vec3 res = abs( det ) * n - sign( det ) * ( dh.x * r1 + dh.y * r2 );
  return dot( res, res ) > 1e-8 ? normalize( res ) : n;
}

bool masonryHere() {
  float kind = floor( vWallKind * ${NO_SURFACE.toFixed(1)} + 0.5 );
  return kind >= ${WALL_BRICK.toFixed(1)} && kind <= ${WALL_PLASTER.toFixed(1)} && abs( normalize( vWallNor ).y ) < 0.5 && uFacadeReady > 0.5;
}

bool leafHere() {
  float kind = floor( vWallKind * ${NO_SURFACE.toFixed(1)} + 0.5 );
  return abs( kind - ${LEAF.toFixed(1)} ) < 0.5;
}

vec3 leafBumpNormal( vec3 n, vec3 viewPos, float faceDirection ) {
  float fine = 1.0 - smoothstep( 0.12, 0.4, max( length( fwidth( vWallPos ) ), 0.001 ) );
  return bumpNormal( leafClumps( vWallPos ), 1.2 * fine, n, viewPos, faceDirection );
}

vec3 lawnBumpNormal( vec3 n, vec3 viewPos, float faceDirection ) {
  float px = max( max( fwidth( vWallPos.x ), fwidth( vWallPos.z ) ), 0.001 );
  float fine = 1.0 - smoothstep( 0.08, 0.24, px );
  // Keep broad, centimetre-scale relief independent of screen resolution.
  // Blade cards already have a 3D silhouette; perturb only horizontal ground.
  vec3 groundNormal = normalize( cross( dFdx( vWallPos ), dFdy( vWallPos ) ) );
  if ( abs( groundNormal.y ) < 0.8 ) return n;
  float h = lawnHeight( vWallPos.xz ) * 0.06 * fine;
  vec3 sx = dFdx( viewPos ), sy = dFdy( viewPos );
  vec3 r1 = cross( sy, n ), r2 = cross( n, sx );
  float det = dot( sx, r1 ) * faceDirection;
  if ( abs( det ) < 1e-8 ) return n;
  vec3 gradient = sign( det ) * ( dFdx( h ) * r1 + dFdy( h ) * r2 );
  return normalize( abs( det ) * n - gradient );
}
`;

export function wallSurfaceShader(material: THREE.Material, fixed: number = 0): void {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, lawnSurfaceUniforms, facadeSurfaceUniforms, { uStreet: pilotNightUniforms.uStreet, uWorldOrigin: worldOriginUniform });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX_PARS}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${VERTEX_MAIN(fixed)}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAGMENT_PARS}${STYLE_PARS}${HAUSSMANN_GLSL}${URBAN_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\ndiffuseColor.rgb = wallShade( diffuseColor.rgb );`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nif ( azulejoHere() ) roughnessFactor = 0.64;\nelse if ( tankKind() > 0.5 ) roughnessFactor = tankKind() > 36.5 ? 0.92 : 0.72;\nelse if ( urbanKind() > 0.5 ) roughnessFactor = urbanRoughness();\nelse if ( haussmannKind() > 0.5 ) roughnessFactor = haussmannRoughness();\nelse if ( trimHere() ) roughnessFactor = trimAlbedo().a;\nelse if ( slateHere() ) { bool sloped; roughnessFactor = texture2D( uSlateAlbedo, slateUv( sloped ) ).a; }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nif ( masonryHere() ) { vec2 uv = masonryUv() / 2.7; normal = uvNormal( ( texture2D( uConcreteNormal, uv ).rg * 2.0 - 1.0 ) * mix( 0.22, 0.32, nightArchitecture() ), uv, normal, - vViewPosition, faceDirection ); }\nelse if ( urbanKind() > 0.5 && ( urbanKind() < 33.5 || urbanKind() > 34.5 ) ) normal = urbanNormal( normal, - vViewPosition, faceDirection );\nelse if ( haussmannKind() > 0.5 ) normal = haussmannNormal( normal, - vViewPosition, faceDirection );\nelse if ( trimHere() ) normal = trimNormal( normal, - vViewPosition, faceDirection );\nelse if ( slateHere() ) { bool sloped; vec2 uv = slateUv( sloped ); if ( sloped ) normal = uvNormal( texture2D( uSlateNormal, uv ).rg * 2.0 - 1.0, uv, normal, - vViewPosition, faceDirection ); }\nelse if ( lawnHere( diffuseColor.rgb ) ) normal = lawnBumpNormal( normal, - vViewPosition, faceDirection );\nelse if ( leafHere() ) normal = leafBumpNormal( normal, - vViewPosition, faceDirection );`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\nreflectedLight.indirectDiffuse = urbanAmbient( reflectedLight.indirectDiffuse );\nreflectedLight.indirectSpecular = urbanAmbient( reflectedLight.indirectSpecular );`);
    if (fixed === URBAN_PAVERS) {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <map_fragment>', THREE.ShaderChunk.map_fragment.replaceAll('vMapUv', '( vWallPos.xz / 4.0 )'))
        .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replaceAll('vNormalMapUv', '( vWallPos.xz / 4.0 )'))
        .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replaceAll('vNormalMapUv', '( vWallPos.xz / 4.0 )'));
    }
  };
  material.customProgramCacheKey = () => `wall-surface-${fixed}-pilot-grass-bake-haussmann-depth-urban-curb-ambient-tanks-azulejo-glass-masonry-night-origin`;
}
