import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { VehicleType } from '../../../../models/types';
import { addWheelSet, makeMesh } from '../kit';
import { LoftMaterials } from '../loft/materials';
import { GLASS_COLOR, GLASS_FINISH, PAINT_FINISH } from '../finish';
import { StylizedRig, StylizedRigContext, StylizedRigModule } from '../types';
import { FIXED_COLORS, MUSCLE_COBRA_PAINT, SEDAN_PALETTE } from '../../factory/vehicle-mix';
import { proceduralWheel, RimStyle, WHEEL_MATERIALS } from './glb-wheel';
import { attachPopups, buildPopups, PopupLid, PopupOutline } from './glb-popups';
import { paintAtlas } from './glb-paint-atlas';
import { attachTextureLamps, buildTextureLamps, LampMaps, LampZones, loadLampMask, TextureLamps, Zone, zoneMask } from './glb-texture-lamps';

interface WheelFrame {
  frontZ: number;
  rearZ: number;
  x: number;
  y: number;
  r: number;
}

type LampRole = 'head' | 'tail' | 'reverse' | 'blinkL' | 'blinkR';

interface LampRect {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  front: boolean;
  lift: number;
  segs?: number;
}

interface LampRects {
  head: LampRect;
  blinkFront: LampRect;
  tail: LampRect;
  blinkRear: LampRect;
  reverse: LampRect;
}

type SirenColor = 'red' | 'blue';

export interface GlbConfig {
  url: string;
  lenses: boolean;
  rects?: LampRects;
  sirens?: Record<SirenColor, string>;
  /** Swap Tripo's flat 0.9 roughness for the shared satin paint finish (or the GLB's own roughness map). */
  paint?: boolean;
  /** Single-mesh models: lift dark texels above the beltline into their own glossy glass mesh. */
  glass?: boolean;
  /** Glass texel brightness limit (0-255, default 40) and the z range (model units, +z front) where glass may sit. */
  glassLuma?: number;
  glassZ?: readonly [number, number];
  // Glass keeps the texture (tinted) so frames and pillars painted across one low-poly pane stay visible.
  glassTexture?: boolean;
  // With glassTexture: the grey glass shading becomes GLASS_COLOR, keeping only frames, pillars and paint (Tripo shading read as dents).
  // Not for glass with a painted interior (interceptor): the cut splits seats and wheel into patches.
  glassFlatten?: boolean;
  glassFlattenLivery?: boolean;
  // Max chroma/max for a glass texel (default GLASS_MAX_SAT); raise it for tinted glass on an unsaturated paint.
  glassSat?: number;
  // Lamps light in their painted shape: white front, red rear and amber texels glow, driven by the rig's lamp state.
  textureLamps?: boolean;
  // Body colour codes that swap the whole texture for a baked livery (tools/glb-bench/bake_livery.py).
  liveries?: Readonly<Record<number, string>>;
  liveryMorph?: { color: number; target: string };
  /** Single-mesh models: multiply the texture saturation, 1 keeps it. */
  saturation?: number;
  /** Texture body colour; `variants` are body colours (hex) that hue-shift only the body pixels around it. */
  baseColor?: number;
  factoryPaint?: number;
  variants?: readonly number[];
  // Texture colour of an unsaturated paint (silver): variants tint it instead of shifting its hue.
  neutralPaint?: number;
  // Only the N largest mesh islands take the variant colour (the body shell, not the gadgets bolted on it).
  paintIslands?: number;
  // Lightness band, relative to neutralPaint, that takes the tint (default 0.6–1.35); widen it for black paint.
  tintBand?: readonly [number, number];
  // Spheres [x, y, z, r] in model units whose triangles keep their colour under a hue shift (tail lamps in the paint hue).
  keepZones?: readonly Zone[];
  // Spheres [x, y, z, r] whose texels join the paint mask outside paintIslands (spoiler feet Tripo painted in the body colour).
  paintZones?: readonly Zone[];
  // Hue distance from baseColor that the hue shift takes (default VARIANT_SPAN); narrow it when amber lamps sit close to a red paint.
  variantSpan?: number;
  // Procedural round wheels (tire + rim of this style) in place of the GLB's own; width from the GLB tire when it has one.
  rim?: RimStyle;
  rimMaterials?: THREE.Material[];
  // Rim radius over tire radius for `rim` (default RIM_RATIO); bigger reads as a larger rim on a lower-profile tire.
  rimRatio?: number;
  // textureLamps limited to these spheres per role; `reverse` makes those tail lenses light white.
  lampZones?: LampZones;
  lampMaps?: LampMaps<string>;
  rearPanelZ?: number;
  distantLamp?: 'head' | 'rearBlink';
  // Pop-up lamp lids outlined on the hood: they rise with the head lamps.
  popups?: PopupOutline;
  // Variant texture size (default VARIANT_SIZE); thin painted lines alias into dashes at 1K.
  variantSize?: number;
  // Any body colour, applied in the shader through one paint weight mask per car (no texture per colour).
  shaderPaint?: boolean;
  // Grayscale paint weight baked with a livery (white = body paint); replaces the runtime mask, which steps at lamp edges and skips islands.
  paintMap?: string;
}

interface Tire {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  center: THREE.Vector3;
  r: number;
}

interface GlbTemplate {
  scene: THREE.Object3D;
  wheels: WheelFrame;
  lamps: Record<LampRole, THREE.BufferGeometry> | null;
  tires: Tire[];
  sirens: Record<SirenColor, THREE.BufferGeometry> | null;
  texLamps: TextureLamps | null;
  popups: { body: string; lids: PopupLid[] } | null;
}

interface LampSwap {
  mesh: THREE.Mesh;
  role: LampRole;
  loft: THREE.BufferGeometry;
}

interface LiveRig {
  cfg: GlbConfig;
  root: THREE.Group;
  bodyParts: THREE.Mesh[];
  wheels: WheelFrame;
  lamps: LampSwap[];
  blinkers: { group: THREE.Group; role: LampRole }[];
  blinkerMat: THREE.Material;
  skin: THREE.Object3D | null;
  syncPopupPaint?: () => void;
  extras: THREE.Mesh[];
  bodyColor: number;
  kitWheels: { mesh: THREE.Mesh; front: boolean; side: number }[];
  sirens: { mesh: THREE.Mesh; color: SirenColor }[];
  blinkerGroups: { L?: THREE.Group; R?: THREE.Group };
}

// shortcut: lens rects measured on each Tripo export's reference views (right side, GLB units), remeasure for a new model.
const KAIDO_RECTS: LampRects = {
  head: { x0: 0.107, x1: 0.194, y0: 0.122, y1: 0.158, front: true, lift: 0.002 },
  blinkFront: { x0: 0.194, x1: 0.214, y0: 0.122, y1: 0.158, front: true, lift: 0.002 },
  tail: { x0: 0.128, x1: 0.216, y0: 0.163, y1: 0.207, front: false, lift: 0.002 },
  blinkRear: { x0: 0.185, x1: 0.216, y0: 0.163, y1: 0.207, front: false, lift: 0.004 },
  reverse: { x0: 0.128, x1: 0.15, y0: 0.163, y1: 0.207, front: false, lift: 0.004 },
};

const KAIDO_REVERSE: readonly Zone[] = [[0.105, 0.169, -0.458, 0.012], [-0.105, 0.169, -0.458, 0.012]];
const KAIDO_TAILS: readonly Zone[] = [...KAIDO_REVERSE, [0.148, 0.18, -0.448, 0.015], [-0.148, 0.18, -0.448, 0.015]];
const KAIDO_HEADS: readonly Zone[] = [[0.14, 0.143, 0.39, 0.05], [-0.14, 0.143, 0.39, 0.05]];
const kaidoBlinkers = (side: number): readonly Zone[] => [[0.155 * side, 0.1, 0.42, 0.03], [0.123 * side, 0.11, -0.47, 0.03]];

export const KAIDO_GLB: GlbConfig = {
  url: 'assets/cars/kaido/model.glb',
  lenses: false,
  textureLamps: true,
  distantLamp: 'rearBlink',
  lampZones: { head: KAIDO_HEADS, tail: KAIDO_TAILS, reverse: KAIDO_REVERSE, blinkL: kaidoBlinkers(1), blinkR: kaidoBlinkers(-1) },
  lampMaps: {
    head: 'assets/cars/kaido/head-lamp-mask.png', tail: 'assets/cars/kaido/tail-lamp-mask.png', reverse: 'assets/cars/kaido/reverse-lamp-mask.png',
    blinkL: 'assets/cars/kaido/left-lamp-mask.png', blinkR: 'assets/cars/kaido/right-lamp-mask.png',
  },
  paint: true,
  glass: true,
  glassLuma: 90,
  glassZ: [-0.37, 0.13],
  baseColor: 0xb6070c,
  liveries: { 0xc4cbd6: 'assets/cars/kaido/skyline-livery.jpg' },
  liveryMorph: { color: 0xc4cbd6, target: 'closed_hood' },
  variants: [0x1f5fe0, 0x0b8a9e, 0x7a1fa8],
  keepZones: KAIDO_TAILS,
  variantSpan: 22,
  shaderPaint: true,
  rim: 'mesh',
  rimRatio: 0.74,
};

const CHARGER_HEADS: readonly Zone[] = [0.164, 0.216, -0.164, -0.216].map(x => [x, 0.158, 0.477, 0.024] as const);
const CHARGER_TAILS: readonly Zone[] = [
  ...[0.115, 0.145, 0.175, 0.205].flatMap(x => [[x, 0.181, -0.485, 0.022], [-x, 0.181, -0.485, 0.022]] as const),
];
// The rear side marker is a red rectangular lens on orange paint, which also passes the red test: a row of small spheres keeps the glow on the lens.
const chargerRearMarker = (side: number): readonly Zone[] =>
  Array.from({ length: 9 }, (_, i) => -0.431 - i * 0.003).map(z => [(0.2497 + (z + 0.443) * 0.3) * side, 0.161, z, 0.007, 'red'] as const);
const chargerBlinkers = (side: number): readonly Zone[] => [
  [0.159 * side, 0.152, -0.484, 0.028], [0.181 * side, 0.083, 0.453, 0.026], [0.266 * side, 0.156, 0.442, 0.02], ...chargerRearMarker(side),
];
// Red tail and amber lenses sit within ~20° of the orange paint hue, so they are kept out of the variants.
export const CHARGER_GLB: GlbConfig = {
  url: 'assets/cars/charger/model.glb',
  lenses: false,
  textureLamps: true,
  lampZones: { head: CHARGER_HEADS, tail: CHARGER_TAILS, blinkL: chargerBlinkers(1), blinkR: chargerBlinkers(-1) },
  paint: true,
  glass: true,
  glassLuma: 90,
  baseColor: 0xf05204,
  paintMap: 'assets/cars/charger/paint-mask.png',
  variants: [0x1f5fbf, 0x2f9a45, 0x7a1fa8, 0xf2c200],
  keepZones: [...CHARGER_TAILS, ...chargerBlinkers(1), ...chargerBlinkers(-1)],
  variantSpan: 20,
  shaderPaint: true,
  rim: 'five',
};
const FUOCO_TAILS: readonly Zone[] = [0.104, 0.1185, 0.133, 0.1475, 0.162, 0.1765].flatMap(x => [[x, 0.16, -0.475, 0.0135], [-x, 0.16, -0.475, 0.0135]] as const);
const fuocoBlinkers = (side: number): readonly Zone[] => [[0.198 * side, 0.162, -0.469, 0.014]];
// The pink tail lenses sit ~8° from the red paint hue and the amber ones ~15°, so they are kept out of the variants.
export const FUOCO_GLB: GlbConfig = {
  url: 'assets/cars/fuoco/model.glb',
  lenses: false,
  textureLamps: true,
  lampZones: { head: [[0.145, 0.128, 0.42, 0.045], [-0.145, 0.128, 0.42, 0.045]], tail: FUOCO_TAILS, blinkL: fuocoBlinkers(1), blinkR: fuocoBlinkers(-1) },
  lampMaps: {
    head: 'assets/cars/fuoco/head-lamp-mask.png', tail: 'assets/cars/fuoco/tail-lamp-mask.png',
    blinkL: 'assets/cars/fuoco/left-lamp-mask.png', blinkR: 'assets/cars/fuoco/right-lamp-mask.png',
  },
  paint: true,
  baseColor: 0xe80810,
  variants: [0x7a1fa8, 0x1f5fbf, 0x2f9a45],
  paintMap: 'assets/cars/fuoco/paint-mask.png',
  shaderPaint: true,
  rim: 'five',
};
const mirrored = (zones: readonly Zone[]): readonly Zone[] => zones.flatMap(([x, y, z, r]): Zone[] => [[x, y, z, r], [-x, y, z, r]]);
const along = (x0: number, x1: number, step: number, at: (x: number) => readonly [number, number], r: number): readonly Zone[] =>
  Array.from({ length: Math.round((x1 - x0) / step) + 1 }, (_, i) => x0 + i * step).map((x): Zone => [x, ...at(x), r]);
const lerp = (pts: readonly (readonly [number, number])[], x: number): number => {
  const i = Math.max(1, pts.findIndex(([px]) => px >= x));
  const [[a, va], [b, vb]] = [pts[Math.min(i, pts.length - 1) - 1], pts[Math.min(i, pts.length - 1)]];
  return va + ((vb - va) * (x - a)) / (b - a);
};
// Corvette-like C5 on white paint (paint passes the white test); the outer tail pair also blinks.
const INTERCEPTOR_TAILS: readonly Zone[] = mirrored([[0.102, 0.176, -0.471, 0.024], [0.152, 0.176, -0.451, 0.024]]);
// Hood lens interior on a 3 mm grid, filled inside its dark outline (lens and hood paint share the same white).
const INTERCEPTOR_LENS: readonly (readonly [number, number, number])[] = [[0.1035, 0.1527, 0.4295], [0.1035, 0.15, 0.4355], [0.1035, 0.1485, 0.4385], [0.1035, 0.1472, 0.4415], [0.1065, 0.1598, 0.4145], [0.1065, 0.1587, 0.4175], [0.1065, 0.1577, 0.4205], [0.1065, 0.1569, 0.4235], [0.1065, 0.156, 0.4265], [0.1065, 0.1551, 0.4295], [0.1065, 0.1541, 0.4325], [0.1065, 0.1526, 0.4355], [0.1065, 0.1513, 0.4385], [0.1065, 0.15, 0.4415], [0.1065, 0.1485, 0.4445], [0.1065, 0.1466, 0.4475], [0.1095, 0.167, 0.3995], [0.1095, 0.1659, 0.4025], [0.1095, 0.1654, 0.4055], [0.1095, 0.1646, 0.4085], [0.1095, 0.1636, 0.4115], [0.1095, 0.1625, 0.4145], [0.1095, 0.1614, 0.4175], [0.1095, 0.1601, 0.4205], [0.1095, 0.1588, 0.4235], [0.1095, 0.1574, 0.4265], [0.1095, 0.156, 0.4295], [0.1095, 0.1547, 0.4325], [0.1095, 0.1532, 0.4355], [0.1095, 0.1517, 0.4385], [0.1095, 0.1501, 0.4415], [0.1095, 0.1483, 0.4445], [0.1095, 0.1463, 0.4475], [0.1125, 0.17, 0.3935], [0.1125, 0.17, 0.3965], [0.1125, 0.1695, 0.3995], [0.1125, 0.1685, 0.4025], [0.1125, 0.1671, 0.4055], [0.1125, 0.1659, 0.4085], [0.1125, 0.1645, 0.4115], [0.1125, 0.1632, 0.4145], [0.1125, 0.1618, 0.4175], [0.1125, 0.1604, 0.4205], [0.1125, 0.1591, 0.4235], [0.1125, 0.1577, 0.4265], [0.1125, 0.1562, 0.4295], [0.1125, 0.1547, 0.4325], [0.1125, 0.1532, 0.4355], [0.1125, 0.1515, 0.4385], [0.1125, 0.1498, 0.4415], [0.1125, 0.148, 0.4445], [0.1125, 0.1458, 0.4475], [0.1155, 0.1713, 0.3905], [0.1155, 0.1722, 0.3935], [0.1155, 0.1712, 0.3965], [0.1155, 0.1698, 0.3995], [0.1155, 0.1684, 0.4025], [0.1155, 0.167, 0.4055], [0.1155, 0.1658, 0.4085], [0.1155, 0.1644, 0.4115], [0.1155, 0.163, 0.4145], [0.1155, 0.1617, 0.4175], [0.1155, 0.1603, 0.4205], [0.1155, 0.1589, 0.4235], [0.1155, 0.1575, 0.4265], [0.1155, 0.1562, 0.4295], [0.1155, 0.1546, 0.4325], [0.1155, 0.1529, 0.4355], [0.1155, 0.1512, 0.4385], [0.1155, 0.1495, 0.4415], [0.1155, 0.1476, 0.4445], [0.1185, 0.172, 0.3875], [0.1185, 0.1729, 0.3905], [0.1185, 0.1719, 0.3935], [0.1185, 0.1705, 0.3965], [0.1185, 0.1693, 0.3995], [0.1185, 0.168, 0.4025], [0.1185, 0.1668, 0.4055], [0.1185, 0.1654, 0.4085], [0.1185, 0.164, 0.4115], [0.1185, 0.1627, 0.4145], [0.1185, 0.1613, 0.4175], [0.1185, 0.1599, 0.4205], [0.1185, 0.1586, 0.4235], [0.1185, 0.1571, 0.4265], [0.1185, 0.1557, 0.4295], [0.1185, 0.1539, 0.4325], [0.1185, 0.1522, 0.4355], [0.1185, 0.1506, 0.4385], [0.1185, 0.149, 0.4415], [0.1185, 0.1468, 0.4445], [0.1215, 0.1726, 0.3845], [0.1215, 0.1732, 0.3875], [0.1215, 0.1726, 0.3905], [0.1215, 0.1714, 0.3935], [0.1215, 0.1701, 0.3965], [0.1215, 0.169, 0.3995], [0.1215, 0.1677, 0.4025], [0.1215, 0.1665, 0.4055], [0.1215, 0.1651, 0.4085], [0.1215, 0.1637, 0.4115], [0.1215, 0.1624, 0.4145], [0.1215, 0.161, 0.4175], [0.1215, 0.1596, 0.4205], [0.1215, 0.1582, 0.4235], [0.1215, 0.1568, 0.4265], [0.1215, 0.1551, 0.4295], [0.1215, 0.1535, 0.4325], [0.1215, 0.1517, 0.4355], [0.1215, 0.1501, 0.4385], [0.1215, 0.1481, 0.4415], [0.1215, 0.1456, 0.4445], [0.1245, 0.1727, 0.3845], [0.1245, 0.1735, 0.3875], [0.1245, 0.1723, 0.3905], [0.1245, 0.1711, 0.3935], [0.1245, 0.1698, 0.3965], [0.1245, 0.1687, 0.3995], [0.1245, 0.1674, 0.4025], [0.1245, 0.1661, 0.4055], [0.1245, 0.1648, 0.4085], [0.1245, 0.1634, 0.4115], [0.1245, 0.162, 0.4145], [0.1245, 0.1607, 0.4175], [0.1245, 0.1592, 0.4205], [0.1245, 0.1578, 0.4235], [0.1245, 0.1564, 0.4265], [0.1245, 0.1546, 0.4295], [0.1245, 0.153, 0.4325], [0.1245, 0.1512, 0.4355], [0.1245, 0.1495, 0.4385], [0.1245, 0.1474, 0.4415], [0.1275, 0.1733, 0.3815], [0.1275, 0.1737, 0.3845], [0.1275, 0.1732, 0.3875], [0.1275, 0.172, 0.3905], [0.1275, 0.1708, 0.3935], [0.1275, 0.1695, 0.3965], [0.1275, 0.1684, 0.3995], [0.1275, 0.1672, 0.4025], [0.1275, 0.1658, 0.4055], [0.1275, 0.1644, 0.4085], [0.1275, 0.163, 0.4115], [0.1275, 0.1617, 0.4145], [0.1275, 0.1603, 0.4175], [0.1275, 0.1589, 0.4205], [0.1275, 0.1573, 0.4235], [0.1275, 0.156, 0.4265], [0.1275, 0.1541, 0.4295], [0.1275, 0.1525, 0.4325], [0.1275, 0.1505, 0.4355], [0.1275, 0.1486, 0.4385], [0.1275, 0.1464, 0.4415], [0.1305, 0.1731, 0.3815], [0.1305, 0.1741, 0.3845], [0.1305, 0.1729, 0.3875], [0.1305, 0.1717, 0.3905], [0.1305, 0.1705, 0.3935], [0.1305, 0.1693, 0.3965], [0.1305, 0.1681, 0.3995], [0.1305, 0.1669, 0.4025], [0.1305, 0.1654, 0.4055], [0.1305, 0.1641, 0.4085], [0.1305, 0.1627, 0.4115], [0.1305, 0.1613, 0.4145], [0.1305, 0.1599, 0.4175], [0.1305, 0.1585, 0.4205], [0.1305, 0.157, 0.4235], [0.1305, 0.1554, 0.4265], [0.1305, 0.1536, 0.4295], [0.1305, 0.1519, 0.4325], [0.1305, 0.15, 0.4355], [0.1305, 0.148, 0.4385], [0.1305, 0.1456, 0.4415], [0.1335, 0.174, 0.3785], [0.1335, 0.1741, 0.3815], [0.1335, 0.1739, 0.3845], [0.1335, 0.1727, 0.3875], [0.1335, 0.1715, 0.3905], [0.1335, 0.1703, 0.3935], [0.1335, 0.169, 0.3965], [0.1335, 0.1678, 0.3995], [0.1335, 0.1665, 0.4025], [0.1335, 0.1651, 0.4055], [0.1335, 0.1637, 0.4085], [0.1335, 0.1623, 0.4115], [0.1335, 0.1609, 0.4145], [0.1335, 0.1595, 0.4175], [0.1335, 0.1581, 0.4205], [0.1335, 0.1567, 0.4235], [0.1335, 0.1549, 0.4265], [0.1335, 0.153, 0.4295], [0.1335, 0.1511, 0.4325], [0.1335, 0.1492, 0.4355], [0.1335, 0.1472, 0.4385], [0.1365, 0.1738, 0.3785], [0.1365, 0.1747, 0.3815], [0.1365, 0.1736, 0.3845], [0.1365, 0.1724, 0.3875], [0.1365, 0.1712, 0.3905], [0.1365, 0.1699, 0.3935], [0.1365, 0.1687, 0.3965], [0.1365, 0.1676, 0.3995], [0.1365, 0.1662, 0.4025], [0.1365, 0.1647, 0.4055], [0.1365, 0.1633, 0.4085], [0.1365, 0.1619, 0.4115], [0.1365, 0.1606, 0.4145], [0.1365, 0.159, 0.4175], [0.1365, 0.1576, 0.4205], [0.1365, 0.156, 0.4235], [0.1365, 0.1541, 0.4265], [0.1365, 0.1524, 0.4295], [0.1365, 0.1505, 0.4325], [0.1365, 0.1485, 0.4355], [0.1365, 0.1464, 0.4385], [0.1395, 0.1747, 0.3785], [0.1395, 0.1745, 0.3815], [0.1395, 0.1733, 0.3845], [0.1395, 0.1721, 0.3875], [0.1395, 0.1709, 0.3905], [0.1395, 0.1697, 0.3935], [0.1395, 0.1684, 0.3965], [0.1395, 0.1671, 0.3995], [0.1395, 0.1657, 0.4025], [0.1395, 0.1642, 0.4055], [0.1395, 0.1628, 0.4085], [0.1395, 0.1614, 0.4115], [0.1395, 0.16, 0.4145], [0.1395, 0.1585, 0.4175], [0.1395, 0.1572, 0.4205], [0.1395, 0.1554, 0.4235], [0.1395, 0.1535, 0.4265], [0.1395, 0.1516, 0.4295], [0.1395, 0.1496, 0.4325], [0.1395, 0.1479, 0.4355], [0.1425, 0.1742, 0.3755], [0.1425, 0.1751, 0.3785], [0.1425, 0.1742, 0.3815], [0.1425, 0.173, 0.3845], [0.1425, 0.1717, 0.3875], [0.1425, 0.1705, 0.3905], [0.1425, 0.1692, 0.3935], [0.1425, 0.1681, 0.3965], [0.1425, 0.1667, 0.3995], [0.1425, 0.1653, 0.4025], [0.1425, 0.1639, 0.4055], [0.1425, 0.1624, 0.4085], [0.1425, 0.1611, 0.4115], [0.1425, 0.1596, 0.4145], [0.1425, 0.1581, 0.4175], [0.1425, 0.1565, 0.4205], [0.1425, 0.1545, 0.4235], [0.1425, 0.1527, 0.4265], [0.1425, 0.1509, 0.4295], [0.1425, 0.149, 0.4325], [0.1425, 0.1468, 0.4355], [0.1455, 0.1746, 0.3755], [0.1455, 0.175, 0.3785], [0.1455, 0.1737, 0.3815], [0.1455, 0.1725, 0.3845], [0.1455, 0.1713, 0.3875], [0.1455, 0.17, 0.3905], [0.1455, 0.1689, 0.3935], [0.1455, 0.1677, 0.3965], [0.1455, 0.1663, 0.3995], [0.1455, 0.1648, 0.4025], [0.1455, 0.1634, 0.4055], [0.1455, 0.162, 0.4085], [0.1455, 0.1606, 0.4115], [0.1455, 0.1591, 0.4145], [0.1455, 0.1574, 0.4175], [0.1455, 0.1557, 0.4205], [0.1455, 0.1539, 0.4235], [0.1455, 0.1519, 0.4265], [0.1455, 0.1501, 0.4295], [0.1455, 0.1479, 0.4325], [0.1455, 0.1455, 0.4355], [0.1485, 0.1744, 0.3725], [0.1485, 0.1753, 0.3755], [0.1485, 0.1745, 0.3785], [0.1485, 0.1733, 0.3815], [0.1485, 0.172, 0.3845], [0.1485, 0.1708, 0.3875], [0.1485, 0.1697, 0.3905], [0.1485, 0.1685, 0.3935], [0.1485, 0.1672, 0.3965], [0.1485, 0.1658, 0.3995], [0.1485, 0.1644, 0.4025], [0.1485, 0.1629, 0.4055], [0.1485, 0.1615, 0.4085], [0.1485, 0.16, 0.4115], [0.1485, 0.1585, 0.4145], [0.1485, 0.1569, 0.4175], [0.1485, 0.1548, 0.4205], [0.1485, 0.1529, 0.4235], [0.1485, 0.1511, 0.4265], [0.1485, 0.1491, 0.4295], [0.1485, 0.1469, 0.4325], [0.1515, 0.1747, 0.3725], [0.1515, 0.1753, 0.3755], [0.1515, 0.1741, 0.3785], [0.1515, 0.1728, 0.3815], [0.1515, 0.1717, 0.3845], [0.1515, 0.1705, 0.3875], [0.1515, 0.1694, 0.3905], [0.1515, 0.1682, 0.3935], [0.1515, 0.1668, 0.3965], [0.1515, 0.1653, 0.3995], [0.1515, 0.1639, 0.4025], [0.1515, 0.1625, 0.4055], [0.1515, 0.1609, 0.4085], [0.1515, 0.1594, 0.4115], [0.1515, 0.1577, 0.4145], [0.1515, 0.156, 0.4175], [0.1515, 0.1541, 0.4205], [0.1515, 0.1524, 0.4235], [0.1515, 0.1502, 0.4265], [0.1515, 0.1481, 0.4295], [0.1515, 0.1458, 0.4325], [0.1545, 0.1748, 0.3695], [0.1545, 0.1754, 0.3725], [0.1545, 0.1748, 0.3755], [0.1545, 0.1736, 0.3785], [0.1545, 0.1724, 0.3815], [0.1545, 0.1713, 0.3845], [0.1545, 0.1702, 0.3875], [0.1545, 0.169, 0.3905], [0.1545, 0.1678, 0.3935], [0.1545, 0.1663, 0.3965], [0.1545, 0.1649, 0.3995], [0.1545, 0.1634, 0.4025], [0.1545, 0.1619, 0.4055], [0.1545, 0.1603, 0.4085], [0.1545, 0.1587, 0.4115], [0.1545, 0.1572, 0.4145], [0.1545, 0.1552, 0.4175], [0.1545, 0.1533, 0.4205], [0.1545, 0.1512, 0.4235], [0.1545, 0.1491, 0.4265], [0.1545, 0.1471, 0.4295], [0.1575, 0.1748, 0.3695], [0.1575, 0.1756, 0.3725], [0.1575, 0.1744, 0.3755], [0.1575, 0.1732, 0.3785], [0.1575, 0.1721, 0.3815], [0.1575, 0.171, 0.3845], [0.1575, 0.1699, 0.3875], [0.1575, 0.1687, 0.3905], [0.1575, 0.1673, 0.3935], [0.1575, 0.1659, 0.3965], [0.1575, 0.1644, 0.3995], [0.1575, 0.1628, 0.4025], [0.1575, 0.1612, 0.4055], [0.1575, 0.1597, 0.4085], [0.1575, 0.158, 0.4115], [0.1575, 0.1562, 0.4145], [0.1575, 0.1544, 0.4175], [0.1575, 0.1523, 0.4205], [0.1575, 0.1504, 0.4235], [0.1575, 0.1481, 0.4265], [0.1575, 0.1459, 0.4295], [0.1605, 0.1752, 0.3665], [0.1605, 0.1756, 0.3695], [0.1605, 0.1751, 0.3725], [0.1605, 0.174, 0.3755], [0.1605, 0.1729, 0.3785], [0.1605, 0.1718, 0.3815], [0.1605, 0.1706, 0.3845], [0.1605, 0.1695, 0.3875], [0.1605, 0.1683, 0.3905], [0.1605, 0.1668, 0.3935], [0.1605, 0.1653, 0.3965], [0.1605, 0.1637, 0.3995], [0.1605, 0.1622, 0.4025], [0.1605, 0.1607, 0.4055], [0.1605, 0.159, 0.4085], [0.1605, 0.1574, 0.4115], [0.1605, 0.1556, 0.4145], [0.1605, 0.1534, 0.4175], [0.1605, 0.1513, 0.4205], [0.1605, 0.1493, 0.4235], [0.1605, 0.1471, 0.4265], [0.1635, 0.1749, 0.3665], [0.1635, 0.1759, 0.3695], [0.1635, 0.1748, 0.3725], [0.1635, 0.1736, 0.3755], [0.1635, 0.1726, 0.3785], [0.1635, 0.1714, 0.3815], [0.1635, 0.1703, 0.3845], [0.1635, 0.1691, 0.3875], [0.1635, 0.1678, 0.3905], [0.1635, 0.1662, 0.3935], [0.1635, 0.1646, 0.3965], [0.1635, 0.1631, 0.3995], [0.1635, 0.1615, 0.4025], [0.1635, 0.16, 0.4055], [0.1635, 0.1583, 0.4085], [0.1635, 0.1566, 0.4115], [0.1635, 0.1545, 0.4145], [0.1635, 0.1524, 0.4175], [0.1635, 0.1502, 0.4205], [0.1635, 0.1482, 0.4235], [0.1635, 0.1459, 0.4265], [0.1665, 0.1756, 0.3635], [0.1665, 0.1757, 0.3665], [0.1665, 0.1756, 0.3695], [0.1665, 0.1744, 0.3725], [0.1665, 0.1733, 0.3755], [0.1665, 0.1721, 0.3785], [0.1665, 0.171, 0.3815], [0.1665, 0.1698, 0.3845], [0.1665, 0.1687, 0.3875], [0.1665, 0.167, 0.3905], [0.1665, 0.1654, 0.3935], [0.1665, 0.1639, 0.3965], [0.1665, 0.1622, 0.3995], [0.1665, 0.1606, 0.4025], [0.1665, 0.1592, 0.4055], [0.1665, 0.1573, 0.4085], [0.1665, 0.1552, 0.4115], [0.1665, 0.1531, 0.4145], [0.1665, 0.151, 0.4175], [0.1665, 0.1491, 0.4205], [0.1665, 0.1469, 0.4235], [0.1695, 0.175, 0.3635], [0.1695, 0.176, 0.3665], [0.1695, 0.175, 0.3695], [0.1695, 0.1739, 0.3725], [0.1695, 0.1728, 0.3755], [0.1695, 0.1716, 0.3785], [0.1695, 0.1705, 0.3815], [0.1695, 0.1692, 0.3845], [0.1695, 0.1678, 0.3875], [0.1695, 0.1661, 0.3905], [0.1695, 0.1646, 0.3935], [0.1695, 0.163, 0.3965], [0.1695, 0.1614, 0.3995], [0.1695, 0.1598, 0.4025], [0.1695, 0.1579, 0.4055], [0.1695, 0.156, 0.4085], [0.1695, 0.154, 0.4115], [0.1695, 0.1519, 0.4145], [0.1695, 0.15, 0.4175], [0.1695, 0.1478, 0.4205], [0.1695, 0.1456, 0.4235], [0.1725, 0.1756, 0.3635], [0.1725, 0.1757, 0.3665], [0.1725, 0.1745, 0.3695], [0.1725, 0.1733, 0.3725], [0.1725, 0.1723, 0.3755], [0.1725, 0.171, 0.3785], [0.1725, 0.1698, 0.3815], [0.1725, 0.1686, 0.3845], [0.1725, 0.1669, 0.3875], [0.1725, 0.1654, 0.3905], [0.1725, 0.1637, 0.3935], [0.1725, 0.1622, 0.3965], [0.1725, 0.1604, 0.3995], [0.1725, 0.1586, 0.4025], [0.1725, 0.157, 0.4055], [0.1725, 0.1548, 0.4085], [0.1725, 0.1529, 0.4115], [0.1725, 0.1508, 0.4145], [0.1725, 0.1487, 0.4175], [0.1725, 0.1466, 0.4205], [0.1755, 0.176, 0.3635], [0.1755, 0.1751, 0.3665], [0.1755, 0.174, 0.3695], [0.1755, 0.1728, 0.3725], [0.1755, 0.1716, 0.3755], [0.1755, 0.1704, 0.3785], [0.1755, 0.1691, 0.3815], [0.1755, 0.1677, 0.3845], [0.1755, 0.1661, 0.3875], [0.1755, 0.1645, 0.3905], [0.1755, 0.1629, 0.3935], [0.1755, 0.1611, 0.3965], [0.1755, 0.1594, 0.3995], [0.1755, 0.1576, 0.4025], [0.1755, 0.1556, 0.4055], [0.1755, 0.1538, 0.4085], [0.1755, 0.1517, 0.4115], [0.1755, 0.1497, 0.4145], [0.1755, 0.1476, 0.4175], [0.1755, 0.1452, 0.4205], [0.1785, 0.1757, 0.3635], [0.1785, 0.1746, 0.3665], [0.1785, 0.1734, 0.3695], [0.1785, 0.1722, 0.3725], [0.1785, 0.171, 0.3755], [0.1785, 0.1697, 0.3785], [0.1785, 0.1685, 0.3815], [0.1785, 0.1668, 0.3845], [0.1785, 0.1653, 0.3875], [0.1785, 0.1635, 0.3905], [0.1785, 0.1618, 0.3935], [0.1785, 0.1601, 0.3965], [0.1785, 0.1583, 0.3995], [0.1785, 0.1566, 0.4025], [0.1785, 0.1546, 0.4055], [0.1785, 0.1525, 0.4085], [0.1785, 0.1504, 0.4115], [0.1785, 0.1483, 0.4145], [0.1785, 0.1464, 0.4175], [0.1815, 0.1752, 0.3635], [0.1815, 0.174, 0.3665], [0.1815, 0.1728, 0.3695], [0.1815, 0.1716, 0.3725], [0.1815, 0.1704, 0.3755], [0.1815, 0.1691, 0.3785], [0.1815, 0.1676, 0.3815], [0.1815, 0.166, 0.3845], [0.1815, 0.1642, 0.3875], [0.1815, 0.1624, 0.3905], [0.1815, 0.1607, 0.3935], [0.1815, 0.1589, 0.3965], [0.1815, 0.1573, 0.3995], [0.1815, 0.1552, 0.4025], [0.1815, 0.1532, 0.4055], [0.1815, 0.151, 0.4085], [0.1815, 0.1488, 0.4115], [0.1815, 0.1469, 0.4145], [0.1845, 0.1747, 0.3635], [0.1845, 0.1735, 0.3665], [0.1845, 0.1722, 0.3695], [0.1845, 0.171, 0.3725], [0.1845, 0.1697, 0.3755], [0.1845, 0.1684, 0.3785], [0.1845, 0.1666, 0.3815], [0.1845, 0.1648, 0.3845], [0.1845, 0.1631, 0.3875], [0.1845, 0.1611, 0.3905], [0.1845, 0.1594, 0.3935], [0.1845, 0.1576, 0.3965], [0.1845, 0.1554, 0.3995], [0.1845, 0.1534, 0.4025], [0.1845, 0.1512, 0.4055], [0.1845, 0.149, 0.4085], [0.1845, 0.1472, 0.4115], [0.1875, 0.1742, 0.3635], [0.1875, 0.173, 0.3665], [0.1875, 0.1716, 0.3695], [0.1875, 0.1701, 0.3725], [0.1875, 0.1686, 0.3755], [0.1875, 0.1668, 0.3785], [0.1875, 0.165, 0.3815], [0.1875, 0.1631, 0.3845], [0.1875, 0.1614, 0.3875], [0.1875, 0.1595, 0.3905], [0.1875, 0.1576, 0.3935], [0.1875, 0.1555, 0.3965], [0.1875, 0.1535, 0.3995], [0.1905, 0.1734, 0.3635], [0.1905, 0.1721, 0.3665], [0.1905, 0.1705, 0.3695], [0.1905, 0.1687, 0.3725], [0.1905, 0.1671, 0.3755], [0.1905, 0.165, 0.3785], [0.1905, 0.1633, 0.3815], [0.1935, 0.1722, 0.3635], [0.1935, 0.1707, 0.3665]];
const INTERCEPTOR_HEADS: readonly Zone[] = mirrored(INTERCEPTOR_LENS.map(([x, y, z]): Zone => [x, y, z, 0.0035]));
const interceptorBlinkers = (side: number): readonly Zone[] =>
  along(0.181, 0.212, 0.005, x => [0.097, 0.435 - (x - 0.181) * 1.36], 0.009)
    .map(([x, y, z, r]): Zone => [x * side, y, z, r])
    .concat([[0.152 * side, 0.176, -0.451, 0.021, 'red']]);
export const INTERCEPTOR_GLB: GlbConfig = {
  url: 'assets/cars/interceptor/model.glb',
  lenses: false,
  textureLamps: true,
  lampZones: { head: INTERCEPTOR_HEADS, tail: INTERCEPTOR_TAILS, blinkL: interceptorBlinkers(1), blinkR: interceptorBlinkers(-1) },
  lampMaps: {
    head: 'assets/cars/interceptor/head-lamp-mask.png', tail: 'assets/cars/interceptor/tail-lamp-mask.png',
    blinkL: 'assets/cars/interceptor/left-lamp-mask.png', blinkR: 'assets/cars/interceptor/right-lamp-mask.png',
  },
  paint: true,
  glass: true,
  glassLuma: 90,
  glassTexture: true,
  sirens: { red: 'siren_red', blue: 'siren_blue' },
  rim: 'five',
};

// The rear amber lens wraps the body corner: sphere centres are 7 mm cells of its texels, measured on the installed GLB.
const COUNTACH_REAR_AMBER: readonly (readonly [number, number])[] = [
  [0.1798, -0.4814], [0.18, -0.4728], [0.1845, -0.4682], [0.1846, -0.4707], [0.1855, -0.4809], [0.1925, -0.4797], [0.1925, -0.4703], [0.193, -0.468], [0.1978, -0.4708], [0.1993, -0.4781], [0.2003, -0.4664], [0.202, -0.4117], [0.2021, -0.4147], [0.2028, -0.4616], [0.2037, -0.4764], [0.2047, -0.4585], [0.2062, -0.4516], [0.2064, -0.4149], [0.2064, -0.4117], [0.2067, -0.4727], [0.2068, -0.4655], [0.2073, -0.4447], [0.2083, -0.4377], [0.2091, -0.4307], [0.2095, -0.4246], [0.2102, -0.4288], [0.2103, -0.4695], [0.2107, -0.4231], [0.2118, -0.4652], [0.2127, -0.4156], [0.2137, -0.4118], [0.214, -0.4585], [0.2156, -0.4522], [0.2164, -0.4465], [0.2178, -0.4508], [0.219, -0.4443], [0.2199, -0.4147], [0.2201, -0.4115], [0.221, -0.4376], [0.2225, -0.4314], [0.2232, -0.4244], [0.2245, -0.4297], [0.2254, -0.4237], [0.226, -0.4165], [0.2265, -0.4102], [0.2316, -0.4082], [0.2324, -0.4035],
];
const COUNTACH_NOSE_DEPTH: readonly (readonly [number, number])[] = [[0.1395, 0.459], [0.1597, 0.4535], [0.1788, 0.4489]];
const COUNTACH_TAILS = mirrored(along(0.006, 0.162, 0.012, x => [0.165, -(0.4766 - 0.17 * x * x)], 0.015));
// Yellow paint passes the amber test, so the indicator spheres stay inside the lenses (radius = half the lens height).
const countachBlinkers = (side: number): readonly Zone[] => [
  ...COUNTACH_REAR_AMBER.map(([x, z]): Zone => [x, 0.164, z, 0.008]),
  ...along(0.141, 0.177, 0.003, x => [0.087, lerp(COUNTACH_NOSE_DEPTH, x)], 0.006),
].map(([x, y, z, r]): Zone => [x * side, y, z, r]);
export const COUNTACH_GLB: GlbConfig = {
  url: 'assets/cars/countach/model.glb',
  lenses: false,
  textureLamps: true,
  distantLamp: 'rearBlink',
  lampZones: {
    head: mirrored([[0.12, 0.112, 0.447, 0.013], [0.136, 0.112, 0.44, 0.013], [0.151, 0.112, 0.435, 0.013], [0.166, 0.112, 0.429, 0.013]]),
    tail: COUNTACH_TAILS,
    blinkL: countachBlinkers(1),
    blinkR: countachBlinkers(-1),
  },
  lampMaps: {
    head: 'assets/cars/countach/head-lamp-mask.png', tail: 'assets/cars/countach/tail-lamp-mask.png',
    blinkL: 'assets/cars/countach/left-lamp-mask.png', blinkR: 'assets/cars/countach/right-lamp-mask.png',
  },
  paint: true,
  baseColor: 0xf8c701,
  variants: [0xc02a2a, 0x1f5fbf, 0x2f9a45],
  paintMap: 'assets/cars/countach/paint-mask.png',
  shaderPaint: true,
  rim: 'five',
};
const EARL_LIVERY = 'assets/cars/shogun/earl-livery.jpg';
export const SHOGUN_GLB: GlbConfig = { url: 'assets/cars/shogun/model.glb', rim: 'ten', rimRatio: 0.74, lenses: false, paint: true, glass: true, glassLuma: 90, saturation: 0.75,
  baseColor: 0x0634b4, liveries: { 0x0634b4: EARL_LIVERY }, variants: [0x0b8a9e, 0x4a2bb8, 0x7a1fa8] };
// Light grey lenses read as white paint to the lamp test: a lens-sized sphere grid keeps the glow off the white nose
// and off the light recess wall just outside the lens (x > 0.197), which lit as a separate sliver.
const MUSCLE_HEAD_COLS: readonly (readonly [number, number])[] = [[0.137, 0.461], [0.146, 0.46], [0.155, 0.457], [0.164, 0.455], [0.173, 0.452], [0.182, 0.449], [0.188, 0.447]];
const MUSCLE_HEADS: readonly Zone[] = MUSCLE_HEAD_COLS.flatMap(([x, z]) => [0.151, 0.16, 0.169].flatMap((y): Zone[] => [[x, y, z, 0.009], [-x, y, z, 0.009]]));
// Zoned tails: centroid sampling dropped whole lens-edge triangles, which showed as black specks in the lit lens.
const MUSCLE_TAIL_COLS: readonly (readonly [number, number])[] = [[0.112, -0.464], [0.13, -0.46], [0.148, -0.455], [0.165, -0.445], [0.178, -0.434]];
const MUSCLE_TAILS: readonly Zone[] = MUSCLE_TAIL_COLS.flatMap(([x, z]): Zone[] => [[x, 0.195, z, 0.02], [-x, 0.195, z, 0.02]]);
// The spoiler legs are their own island, outside paintIslands, but Tripo painted their feet in the white body colour.
const MUSCLE_SPOILER_FEET: readonly Zone[] = [0.105, 0.122].flatMap(x => [-0.37, -0.385, -0.4, -0.415, -0.43, -0.445].flatMap((z): Zone[] => [[x, 0.245, z, 0.022], [-x, 0.245, z, 0.022]]));
// Same for the mirror bases: light grey Tripo paint under the dark mirror heads.
const MUSCLE_MIRROR_BASES: readonly Zone[] = [[0.2, 0.225, 0.079, 0.04], [-0.2, 0.225, 0.079, 0.04]];
export const MUSCLE_GLB: GlbConfig = {
  url: 'assets/cars/muscle/model.glb',
  liveries: { [MUSCLE_COBRA_PAINT]: 'assets/cars/muscle/cobra-livery.png' },
  lenses: false,
  textureLamps: true,
  lampZones: { head: MUSCLE_HEADS, tail: MUSCLE_TAILS },
  lampMaps: {
    head: 'assets/cars/muscle/head-lamp-mask.png', tail: 'assets/cars/muscle/tail-lamp-mask.png',
    blinkL: 'assets/cars/muscle/left-lamp-mask.png', blinkR: 'assets/cars/muscle/right-lamp-mask.png',
  },
  paint: true,
  glass: true,
  glassLuma: 90,
  glassZ: [-0.33, 0.22],
  glassTexture: true,
  glassFlatten: true,
  baseColor: 0xd1d1d1,
  neutralPaint: 0xd1d1d1,
  paintIslands: 1,
  variants: [0xc02a2a, 0x1f5fbf, 0x1a1d22, 0xd9661f, 0x2f6b45, 0xe2b52a],
  keepZones: MUSCLE_HEADS,
  paintZones: [...MUSCLE_SPOILER_FEET, ...MUSCLE_MIRROR_BASES],
  variantSize: 2048,
  paintMap: 'assets/cars/muscle/paint-mask.png',
  shaderPaint: true,
  rim: 'five',
};
// White body: one big head sphere lit the paint around the lens as a round blob; a row of lens-height spheres follows the grey lens only.
const ESCORT_HEAD_ROW: readonly (readonly [number, number])[] = [[0.105, 0.474], [0.12, 0.47], [0.135, 0.465], [0.15, 0.46], [0.165, 0.454], [0.18, 0.447], [0.195, 0.438]];
const ESCORT_HEADS: readonly Zone[] = ESCORT_HEAD_ROW.flatMap(([x, z]): Zone[] => [[x, 0.188, z, 0.017], [-x, 0.188, z, 0.017]]);
const escortRim = new THREE.MeshStandardMaterial().copy(WHEEL_MATERIALS[1]);
escortRim.color.setHex(0xf4f4f0);
export const ESCORT_GLB: GlbConfig = { url: 'assets/cars/escort/model.glb', lenses: false, textureLamps: true, rim: 'five',
  rimMaterials: [WHEEL_MATERIALS[0], escortRim, WHEEL_MATERIALS[2]],
  lampZones: { head: ESCORT_HEADS, tail: [[0.178, 0.207, -0.46, 0.07], [-0.174, 0.208, -0.463, 0.07]] },
  lampMaps: { head: 'assets/cars/escort/head-lamp-mask.png', tail: 'assets/cars/escort/tail-lamp-mask.png' },
  paint: true, glass: true, glassTexture: true, glassLuma: 90, glassZ: [-0.36, 0.2],
  baseColor: 0xd8dadd, neutralPaint: 0xe5e8eb, paintIslands: 1, keepZones: ESCORT_HEADS, variants: [0xc02a2a, 0x1f5fbf, 0x1a1d22, 0x2f6b45], shaderPaint: true,
  paintMap: 'assets/cars/escort/paint-mask.png' };
export const TAXI_GLB: GlbConfig = { url: 'assets/cars/taxi/model.glb', lenses: false, paint: true, glass: true, glassLuma: 90 };
export const DMC_GLB: GlbConfig = { url: 'assets/cars/dmc/model.glb', lenses: false, paint: true, glass: true, glassTexture: true, glassLuma: 90, glassZ: [-0.2, 0.25],
  textureLamps: true,
  rearPanelZ: -0.455,
  lampMaps: {
    head: 'assets/cars/dmc/head-lamp-mask.png',
    tail: 'assets/cars/dmc/tail-lamp-mask.png',
    reverse: 'assets/cars/dmc/reverse-lamp-mask.png',
    blinkL: 'assets/cars/dmc/left-lamp-mask.png',
    blinkR: 'assets/cars/dmc/right-lamp-mask.png',
  },
  baseColor: 0xc2c7cc, neutralPaint: 0x92837f, paintIslands: 1, shaderPaint: true,
  paintMap: 'assets/cars/dmc/paint-mask.png',
  variants: [0xc02a2a, 0x1f5fbf, 0x2f7a45, 0x1a1d22] };
const BAVARIAN_LIVERY = 'assets/cars/bavarian/livery.jpg';

export const BAVARIAN_GLB: GlbConfig = { url: 'assets/cars/bavarian/model.glb', lenses: false, textureLamps: true, rim: 'five', paint: true, glass: true, glassLuma: 200, glassSat: 0.55, glassZ: [-0.372, 0.4],
  distantLamp: 'head',
  lampMaps: {
    head: 'assets/cars/bavarian/head-lamp-mask.png', tail: 'assets/cars/bavarian/tail-lamp-mask.png',
    blinkL: 'assets/cars/bavarian/left-lamp-mask.png', blinkR: 'assets/cars/bavarian/right-lamp-mask.png',
  },
  paintMap: 'assets/cars/bavarian/paint-mask.png',
  baseColor: 0x246caa, liveries: { 0xcccccc: BAVARIAN_LIVERY, 0xb8bcc4: BAVARIAN_LIVERY }, variants: [0xc02a2a, 0x1a1d22, 0xf2c200], shaderPaint: true };
export const SEDAN_GLB: GlbConfig = {
  url: 'assets/cars/sedan/model.glb',
  lenses: false,
  textureLamps: true,
  rim: 'thinStar',
  rimRatio: 0.79,
  lampMaps: {
    head: 'assets/cars/sedan/head-lamp-mask.png',
    tail: 'assets/cars/sedan/tail-lamp-mask.png',
    blinkL: 'assets/cars/sedan/left-lamp-mask.png',
    blinkR: 'assets/cars/sedan/right-lamp-mask.png',
    reverse: 'assets/cars/sedan/reverse-lamp-mask.png',
  },
  paint: true,
  glass: true,
  baseColor: 0x1e59bc,
  factoryPaint: SEDAN_PALETTE[0],
  shaderPaint: true,
  paintMap: 'assets/cars/sedan/paint-mask.png',
  variants: SEDAN_PALETTE,
};

const roninBlinkers = (side: number): readonly Zone[] => [
  [side * 0.13, 0.188, -0.451, 0.019, 'red'],
  [side * 0.177, 0.139, 0.411, 0.022, 'white'],
];

export const RONIN_GLB: GlbConfig = {
  url: 'assets/cars/ronin/model.glb',
  lenses: false,
  textureLamps: true,
  lampZones: {
    head: [[0.15, 0.139, 0.438, 0.056], [-0.15, 0.139, 0.438, 0.056]],
    tail: [[0.105, 0.19, -0.46, 0.052], [-0.105, 0.19, -0.46, 0.052]],
    reverse: [[0.08, 0.19, -0.469, 0.014], [-0.08, 0.19, -0.469, 0.014]],
    blinkL: roninBlinkers(1), blinkR: roninBlinkers(-1),
  },
  paint: true,
  glass: true,
  glassTexture: true,
  glassFlatten: true,
  glassLuma: 90,
  glassZ: [-0.35, 0.17],
  baseColor: 0xfa6106,
  variants: [0xd52029, 0x1f5fbf, 0x2f9a45],
  shaderPaint: true,
  variantSpan: 12,
  rim: 'five',
  rimRatio: 0.70,
};

export const KANSAINX_GLB: GlbConfig = {
  url: 'assets/cars/kansainx/model.glb',
  lenses: false,
  textureLamps: true,
  lampMaps: {
    head: 'assets/cars/kansainx/head-lamp-mask.png',
    tail: 'assets/cars/kansainx/tail-lamp-mask.png',
    blinkL: 'assets/cars/kansainx/left-lamp-mask.png',
    blinkR: 'assets/cars/kansainx/right-lamp-mask.png',
    reverse: 'assets/cars/kansainx/reverse-lamp-mask.png',
  },
  paint: true,
  baseColor: 0xe6e6e8,
  neutralPaint: 0xe6e6e8,
  shaderPaint: true,
  paintMap: 'assets/cars/kansainx/paint-mask.png',
  variants: [0x1b3f8f, 0xe07a1f, 0x2f7a45],
  rim: 'five',
  rimRatio: 0.71,
};

// Light grey paint passes the white lamp test: the head glow and the tint guard follow a grid of lens spheres.
const HATCH_HEAD_GRID: readonly (readonly [number, number, number])[] = [[0.132, 0.16, 0.463], [0.144, 0.16, 0.459], [0.156, 0.16, 0.454], [0.168, 0.16, 0.449], [0.18, 0.16, 0.441], [0.192, 0.16, 0.434], [0.132, 0.171, 0.461], [0.144, 0.171, 0.457], [0.156, 0.171, 0.452], [0.168, 0.171, 0.447], [0.18, 0.171, 0.439], [0.192, 0.171, 0.432], [0.204, 0.171, 0.422], [0.216, 0.171, 0.413], [0.144, 0.182, 0.455], [0.156, 0.182, 0.45], [0.168, 0.182, 0.445], [0.18, 0.182, 0.437], [0.192, 0.182, 0.429], [0.204, 0.182, 0.42], [0.216, 0.182, 0.41]];
const HATCH_HEADS: readonly Zone[] = HATCH_HEAD_GRID.flatMap(([x, y, z]): Zone[] => [[x, y, z, 0.0095], [-x, y, z, 0.0095]]);
export const HATCH_GLB: GlbConfig = {
  url: 'assets/cars/hatch/model.glb',
  lenses: false,
  textureLamps: true,
  lampZones: { head: HATCH_HEADS },
  paint: true,
  baseColor: 0xcbcbce,
  neutralPaint: 0xcbcbce,
  paintIslands: 1,
  variants: [0xc02a2a, 0x1f5fbf, 0x1a1d22, 0x2f7a45],
  keepZones: HATCH_HEADS,
  variantSize: 2048,
  paintMap: 'assets/cars/hatch/paint-mask.png',
  lampMaps: {
    head: 'assets/cars/hatch/head-lamp-mask.png', tail: 'assets/cars/hatch/tail-lamp-mask.png',
    blinkL: 'assets/cars/hatch/left-lamp-mask.png', blinkR: 'assets/cars/hatch/right-lamp-mask.png',
  },
  shaderPaint: true,
  rim: 'five',
};

export const PICKUP_GLB: GlbConfig = {
  url: 'assets/cars/pickup/model.glb',
  lenses: false,
  textureLamps: true,
  lampMaps: {
    head: 'assets/cars/pickup/head-lamp-mask.png', tail: 'assets/cars/pickup/tail-lamp-mask.png',
    blinkL: 'assets/cars/pickup/left-lamp-mask.png', blinkR: 'assets/cars/pickup/right-lamp-mask.png',
  },
  paint: true,
  glass: true,
  glassLuma: 90,
  glassZ: [-0.18, 0.2],
  baseColor: 0x1f57db,
  paintMap: 'assets/cars/pickup/paint-mask.png',
  variants: [0xc02a2a, 0x1a1d22, 0xe07a1f, 0x2f9a45],
  shaderPaint: true,
  rim: 'three',
  rimRatio: 0.76,
};

const apexBlinkers = (side: number): readonly Zone[] => [
  [0.188 * side, 0.116, 0.467, 0.05],
  [0.2 * side, 0.185, -0.465, 0.022, 'red'],
];

export const APEX_GLB: GlbConfig = {
  url: 'assets/cars/apex/model.glb',
  liveries: { 0xc2382f: 'assets/cars/apex/livery.jpg' },
  glassFlattenLivery: true,
  rim: 'five',
  rimRatio: 0.74,
  lenses: false,
  textureLamps: true,
  lampZones: {
    head: [],
    reverse: [[0.155, 0.185, -0.474, 0.02], [-0.155, 0.185, -0.474, 0.02]],
    blinkL: apexBlinkers(1), blinkR: apexBlinkers(-1),
  },
  popups: [[0.142, 0.35], [0.219, 0.348], [0.226, 0.406], [0.142, 0.432]],
  paint: true,
  glass: true,
  glassTexture: true,
  glassFlatten: true,
  glassLuma: 115,
  glassZ: [-0.33, 0.16],
  shaderPaint: true,
  neutralPaint: 0xc9c9d0,
  paintIslands: 1,
  baseColor: 0xc4cbd6,
  variants: [0xd32f2f, 0x1f5fbf, 0xf2c200, 0x2f7a45],
};

// Bumper lamps: a row of lens-height spheres, so the white paint around the grey lens never lights.
const TOFU_HEADS: readonly Zone[] = [0.114, 0.12, 0.126, 0.132, 0.138, 0.144, 0.15].flatMap((x): Zone[] => [[x, 0.076, 0.468, 0.008], [-x, 0.076, 0.468, 0.008]]);
export const TOFU_GLB: GlbConfig = {
  url: 'assets/cars/tofu86/model.glb',
  lenses: false,
  textureLamps: true,
  distantLamp: 'head',
  lampZones: { head: TOFU_HEADS },
  lampMaps: {
    head: 'assets/cars/tofu86/head-lamp-mask.png', tail: 'assets/cars/tofu86/tail-lamp-mask.png',
    blinkL: 'assets/cars/tofu86/left-lamp-mask.png', blinkR: 'assets/cars/tofu86/right-lamp-mask.png',
  },
  paint: true,
  glass: true,
  glassLuma: 90,
  glassTexture: true,
  baseColor: 0xf2f4f7,
  neutralPaint: 0xccc7c1,
  paintIslands: 1,
  variantSize: 2048,
  variants: [0xc02a2a, 0x1f5fbf, 0x1a1d22],
  keepZones: [...TOFU_HEADS, [0.132, 0.074, 0.46, 0.03], [-0.132, 0.074, 0.46, 0.03]],
  rim: 'eight',
  shaderPaint: true,
  popups: [[0.086, 0.4025], [0.1565, 0.39], [0.1545, 0.4525], [0.0865, 0.4675]],
};

export const ESPRIT_GLB: GlbConfig = {
  url: 'assets/cars/esprit/model.glb',
  rim: 'five',
  rimRatio: 0.72,
  lenses: false,
  glass: true,
  textureLamps: true,
  lampMaps: {
    head: 'assets/cars/esprit/head-lamp-mask.png',
    tail: 'assets/cars/esprit/tail-lamp-mask.png',
    reverse: 'assets/cars/esprit/reverse-lamp-mask.png',
    blinkL: 'assets/cars/esprit/left-lamp-mask.png',
    blinkR: 'assets/cars/esprit/right-lamp-mask.png',
  },
  paint: true,
  baseColor: 0x1537ab,
  paintMap: 'assets/cars/esprit/paint-mask.png',
  variants: FIXED_COLORS.esprit,
  shaderPaint: true,
};

const HIDDEN_LAMP = new THREE.BufferGeometry();
const templates = new Map<string, Promise<GlbTemplate>>();
const lampCache = new Map<string, THREE.BufferGeometry>();


export function islandsOf(geo: THREE.BufferGeometry): Int32Array {
  const pos = geo.getAttribute('position');
  const index = geo.getIndex();
  if (!index) throw new Error('glb: expected indexed geometry');
  const weld = new Map<string, number>();
  const rep = new Int32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const key = `${pos.getX(i).toFixed(5)},${pos.getY(i).toFixed(5)},${pos.getZ(i).toFixed(5)}`;
    const first = weld.get(key);
    if (first === undefined) weld.set(key, i);
    rep[i] = first ?? i;
  }
  const parent = Int32Array.from({ length: pos.count }, (_, i) => i);
  const find = (v: number): number => {
    while (parent[v] !== v) {
      parent[v] = parent[parent[v]];
      v = parent[v];
    }
    return v;
  };
  for (let t = 0; t < index.count; t += 3) {
    const a = find(rep[index.getX(t)]);
    for (let k = 1; k < 3; k++) {
      const c = find(rep[index.getX(t + k)]);
      if (c !== a) parent[c] = a;
    }
  }
  const triIsland = new Int32Array(index.count / 3);
  for (let t = 0; t < triIsland.length; t++) triIsland[t] = find(rep[index.getX(t * 3)]);
  return triIsland;
}

// shortcut: assumes Tripo's layout (+Z front, Y up, wheels as loose islands touching the ground), redo the probe for other sources.
function cutWheels(geo: THREE.BufferGeometry): WheelFrame {
  const pos = geo.getAttribute('position');
  const index = geo.getIndex()!;
  const triIsland = islandsOf(geo);
  const boxes = new Map<number, THREE.Box3>();
  const v = new THREE.Vector3();
  for (let t = 0; t < triIsland.length; t++) {
    let box = boxes.get(triIsland[t]);
    if (!box) boxes.set(triIsland[t], box = new THREE.Box3());
    for (let k = 0; k < 3; k++) box.expandByPoint(v.fromBufferAttribute(pos, index.getX(t * 3 + k)));
  }
  geo.computeBoundingBox();
  const all = geo.boundingBox!;
  const size = all.getSize(new THREE.Vector3());
  const tires = [...boxes.values()]
    .filter(b => b.min.y - all.min.y < size.y * 0.02 && Math.min(Math.abs(b.min.x), Math.abs(b.max.x)) > size.x * 0.25 && b.getSize(v).z < size.z * 0.3)
    .map(b => b.clone().expandByScalar(size.z * 0.01));
  if (tires.length !== 4) throw new Error(`glb: expected 4 tires, found ${tires.length}`);

  const keep: number[] = [];
  for (let t = 0; t < triIsland.length; t++) {
    const box = boxes.get(triIsland[t])!;
    if (tires.some(w => w.containsBox(box))) continue;
    keep.push(index.getX(t * 3), index.getX(t * 3 + 1), index.getX(t * 3 + 2));
  }
  geo.setIndex(keep);

  return frameOf(tires.map(b => b.getCenter(new THREE.Vector3())), tires.map(b => b.getSize(v).y / 2 - size.z * 0.01));
}

function bakeTexture(mat: THREE.MeshStandardMaterial, saturation: number): ImageData | null {
  const src = mat.map?.image as CanvasImageSource & { width: number; height: number } | undefined;
  if (!mat.map || !src) return null;
  const size = Math.min(src.width, 2048);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.filter = `saturate(${saturation})`;
  ctx.drawImage(src, 0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.colorSpace = mat.map.colorSpace;
  tex.anisotropy = mat.map.anisotropy;
  mat.map = tex;
  mat.needsUpdate = true;
  return ctx.getImageData(0, 0, size, size);
}

const GLASS_LUMA = 40;
const GLASS_MAX_SAT = 0.25;
const GLASS_TEXTURE_TINT = 0xd0dbe6;
const GLASS_FRAME_MIN = 24;
const GLASS_FRAME_RATIO = 0.7;
const GLASS_FLAT_MAX = 160;
const GLASS_BELT = 0.5;
const GLASS_SMOOTH = 4;
const GLASS_NORMAL_CREASE = 0.8;
const GLASS_MIN_UP = -0.2;
const GLASS_PILLAR_SIDE = 0.6;
const GLASS_PILLAR_UP = 0.35;
const GLASS_PAINT_SAT = 0.6;
const GLASS_MIN_PANE = 0.05;

function y3(pos: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, index: THREE.BufferAttribute, t: number): number {
  return (pos.getY(index.getX(t * 3)) + pos.getY(index.getX(t * 3 + 1)) + pos.getY(index.getX(t * 3 + 2))) / 3;
}

// Tripo panes are lumpy: the sun glint on glossy glass lit some facets beige and left others dark (bavarian rear window,
// 2026-11-22; averaged vertex normals still bent too much). Each pane gets one flat normal: triangles join a pane while
// their face normal stays within GLASS_NORMAL_CREASE of the pane's running mean, so windshield and side windows stay apart.
function paneGroups(flat: THREE.BufferGeometry): { pane: Int32Array; faces: THREE.Vector3[]; sums: Map<number, THREE.Vector3> } {
  const pos = flat.getAttribute('position');
  const triCount = pos.count / 3;
  const faces = Array.from({ length: triCount }, (_, t) => {
    const [a, b, c] = [0, 1, 2].map(k => new THREE.Vector3().fromBufferAttribute(pos, t * 3 + k));
    return new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
  });
  const key = (i: number): string => `${pos.getX(i).toFixed(4)},${pos.getY(i).toFixed(4)},${pos.getZ(i).toFixed(4)}`;
  const byEdge = new Map<string, number[]>();
  for (let t = 0; t < triCount; t++) {
    for (let k = 0; k < 3; k++) {
      const e = [key(t * 3 + k), key(t * 3 + (k + 1) % 3)].sort().join('|');
      byEdge.set(e, [...(byEdge.get(e) ?? []), t]);
    }
  }
  const neighbours: number[][] = Array.from({ length: triCount }, () => []);
  for (const tris of byEdge.values()) for (const a of tris) for (const b of tris) if (a !== b) neighbours[a].push(b);
  const pane = new Int32Array(triCount).fill(-1);
  const sums = new Map<number, THREE.Vector3>();
  for (let seed = 0; seed < triCount; seed++) {
    if (pane[seed] >= 0) continue;
    const sum = faces[seed].clone();
    const members = [seed];
    pane[seed] = seed;
    for (let q = 0; q < members.length; q++) {
      for (const n of neighbours[members[q]]) {
        if (pane[n] >= 0 || faces[n].clone().normalize().dot(sum.clone().normalize()) < GLASS_NORMAL_CREASE) continue;
        pane[n] = seed;
        members.push(n);
        sum.add(faces[n]);
      }
    }
    sums.set(seed, sum);
  }
  return { pane, faces, sums };
}

function flattenPanes(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const flat = geo.toNonIndexed();
  const { pane, sums } = paneGroups(flat);
  const normals = new Float32Array(flat.getAttribute('position').count * 3);
  pane.forEach((p, t) => {
    const n = sums.get(p)!.clone().normalize();
    for (let k = 0; k < 3; k++) normals.set([n.x, n.y, n.z], (t * 3 + k) * 3);
  });
  flat.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  return flat;
}

// Textured glass keeps the black frames and pillars and the paint painted across a pane, but Tripo's grey glass shading
// (lighter bands that read as dents, warm tints) becomes GLASS_COLOR, so the panes match the flat-glass cars.
// Panes differ in grey (muscle side glass ~76, windshield ~35, B pillar ~37), so "frame" is relative to the pane's median.
function flattenGlassTexels(glass: THREE.BufferGeometry, map: THREE.Texture, pixels: ImageData): void {
  const size = pixels.width;
  const data = pixels.data;
  const uv = glass.getAttribute('uv');
  const index = glass.getIndex()!;
  const triCount = index.count / 3;
  const centre = (t: number): number => {
    const ids = [index.getX(t * 3), index.getX(t * 3 + 1), index.getX(t * 3 + 2)];
    const u = (uv.getX(ids[0]) + uv.getX(ids[1]) + uv.getX(ids[2])) / 3;
    const v = (uv.getY(ids[0]) + uv.getY(ids[1]) + uv.getY(ids[2])) / 3;
    const px = (Math.min(size - 1, Math.floor(v * size)) * size + Math.min(size - 1, Math.floor(u * size))) * 4;
    return Math.max(data[px], data[px + 1], data[px + 2]);
  };
  const { pane } = paneGroups(glass.toNonIndexed());
  const members = new Map<number, number[]>();
  for (let t = 0; t < triCount; t++) members.set(pane[t], [...(members.get(pane[t]) ?? []), centre(t)]);
  const frameCut = new Map([...members].map(([p, values]) => [p, Math.max(GLASS_FRAME_MIN, Math.round(values.sort((m, n) => m - n)[values.length >> 1] * GLASS_FRAME_RATIO))]));
  const ctx = uvCanvas(size);
  for (let t = 0; t < triCount; t++) {
    const cut = frameCut.get(pane[t])!;
    ctx.fillStyle = ctx.strokeStyle = `rgb(${cut},${cut},${cut})`;
    drawTriangle(ctx, uv, index, t, size);
  }
  const mask = ctx.getImageData(0, 0, size, size).data;
  const [r, g, b] = srgb(GLASS_COLOR).map(c => Math.round(c * 255));
  for (let i = 0; i < data.length; i += 4) {
    if (!mask[i + 3]) continue;
    const max = Math.max(data[i], data[i + 1], data[i + 2]);
    if (max <= mask[i] || max >= GLASS_FLAT_MAX || max - Math.min(data[i], data[i + 1], data[i + 2]) > max * GLASS_MAX_SAT + 6) continue;
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
  }
  (map.image as HTMLCanvasElement).getContext('2d')!.putImageData(pixels, 0, 0);
  map.needsUpdate = true;
}

function paneMaterial(src: THREE.MeshStandardMaterial, cfg: GlbConfig): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    ...GLASS_FINISH,
    side: src.side,
    map: cfg.glassTexture ? src.map : null,
    color: cfg.glassFlatten ? 0xffffff : cfg.glassTexture ? GLASS_TEXTURE_TINT : GLASS_COLOR,
  });
}

function splitGlass(mesh: THREE.Mesh, pixels: ImageData, cfg: GlbConfig): void {
  const luma = cfg.glassLuma ?? GLASS_LUMA;
  const geo = mesh.geometry as THREE.BufferGeometry;
  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');
  const index = geo.getIndex()!;
  geo.computeBoundingBox();
  const { min, max } = geo.boundingBox!;
  const beltY = min.y + (max.y - min.y) * GLASS_BELT;
  const triCount = index.count / 3;
  const texel = (u: number, v: number): number => {
    const x = Math.min(pixels.width - 1, Math.max(0, Math.floor(u * pixels.width)));
    const y = Math.min(pixels.height - 1, Math.max(0, Math.floor(v * pixels.height)));
    return (y * pixels.width + x) * 4;
  };
  const isDark = (u: number, v: number): boolean => {
    const px = texel(u, v);
    const max = Math.max(pixels.data[px], pixels.data[px + 1], pixels.data[px + 2]);
    // Tripo glass is a neutral grey; a dark but saturated texel is paint in shadow.
    return max < luma && max - Math.min(pixels.data[px], pixels.data[px + 1], pixels.data[px + 2]) < max * (cfg.glassSat ?? GLASS_MAX_SAT) + 6;
  };
  const isPaint = (u: number, v: number): boolean => {
    const px = texel(u, v);
    const max = Math.max(pixels.data[px], pixels.data[px + 1], pixels.data[px + 2]);
    return max - Math.min(pixels.data[px], pixels.data[px + 1], pixels.data[px + 2]) > max * GLASS_PAINT_SAT;
  };
  const rep = new Map<string, number>();
  const vertexKey = (i: number): number => {
    const key = `${pos.getX(i).toFixed(5)},${pos.getY(i).toFixed(5)},${pos.getZ(i).toFixed(5)}`;
    let id = rep.get(key);
    if (id === undefined) rep.set(key, id = rep.size);
    return id;
  };
  const isGlass = new Uint8Array(triCount);
  const paint = new Uint8Array(triCount);
  const edges = new Map<string, number[]>();
  for (let t = 0; t < triCount; t++) {
    const ids = [index.getX(t * 3), index.getX(t * 3 + 1), index.getX(t * 3 + 2)];
    const y = (pos.getY(ids[0]) + pos.getY(ids[1]) + pos.getY(ids[2])) / 3;
    const cu = (uv.getX(ids[0]) + uv.getX(ids[1]) + uv.getX(ids[2])) / 3;
    const cv = (uv.getY(ids[0]) + uv.getY(ids[1]) + uv.getY(ids[2])) / 3;
    const z = (pos.getZ(ids[0]) + pos.getZ(ids[1]) + pos.getZ(ids[2])) / 3;
    const inZ = !cfg.glassZ || (z >= cfg.glassZ[0] && z <= cfg.glassZ[1]);
    // Textured glass draws its own frame, so an edge triangle only half on the pane stays body (no glossy slivers on the roof).
    const edgeHit = !cfg.glassTexture && ids.some(i => isDark((uv.getX(i) + cu) / 2, (uv.getY(i) + cv) / 2));
    isGlass[t] = y > beltY && inZ && (isDark(cu, cv) || edgeHit) ? 1 : 0;
    paint[t] = isPaint(cu, cv) ? 1 : 0;
    const keys = ids.map(vertexKey);
    for (let k = 0; k < 3; k++) {
      const e = [keys[k], keys[(k + 1) % 3]].sort((m, n) => m - n).join('-');
      const list = edges.get(e);
      if (list) list.push(t);
      else edges.set(e, [t]);
    }
  }
  const neighbours: number[][] = Array.from({ length: triCount }, () => []);
  for (const tris of edges.values()) {
    for (const a of tris) for (const b of tris) if (a !== b) neighbours[a].push(b);
  }
  for (let pass = 0; pass < GLASS_SMOOTH; pass++) {
    const next = isGlass.slice();
    for (let t = 0; t < triCount; t++) {
      const n = neighbours[t].reduce((sum, o) => sum + isGlass[o], 0);
      // Filling never takes paint: on bavarian it pulled blue roof-rail triangles into the glass as a spike.
      if (!isGlass[t] && !paint[t] && n >= 2 && y3(pos, index, t) > beltY) next[t] = 1;
      else if (isGlass[t] && n === 0) next[t] = 0;
    }
    isGlass.set(next);
  }
  // A window faces sideways or up. Upright faces looking fore or aft are pillar edges, and down-facing ones are folds under
  // the roof rail: on bavarian such a fold at the rear side window's top corner read as a loose spike at the roof.
  const nrm = geo.getAttribute('normal');
  const n = new THREE.Vector3(), v = new THREE.Vector3();
  for (let t = 0; t < triCount; t++) {
    if (!isGlass[t]) continue;
    n.set(0, 0, 0);
    for (let k = 0; k < 3; k++) n.add(v.fromBufferAttribute(nrm, index.getX(t * 3 + k)));
    n.normalize();
    if (n.y < GLASS_MIN_UP || (Math.abs(n.x) < GLASS_PILLAR_SIDE && n.y < GLASS_PILLAR_UP)) isGlass[t] = 0;
  }
  // Slivers bent off a window plane are rail and frame folds, not panes (bavarian: a 3-triangle spike at the roof rail).
  const candidates: number[] = [];
  for (let t = 0; t < triCount; t++) if (isGlass[t]) candidates.push(t);
  const probe = geo.clone();
  probe.setIndex(candidates.flatMap(t => [index.getX(t * 3), index.getX(t * 3 + 1), index.getX(t * 3 + 2)]));
  const { pane, sums } = paneGroups(probe.toNonIndexed());
  const biggest = Math.max(...[...sums.values()].map(s => s.length()));
  pane.forEach((p, i) => {
    if (sums.get(p)!.length() < biggest * GLASS_MIN_PANE) isGlass[candidates[i]] = 0;
  });
  const body: number[] = [];
  const glass: number[] = [];
  for (let t = 0; t < triCount; t++) (isGlass[t] ? glass : body).push(index.getX(t * 3), index.getX(t * 3 + 1), index.getX(t * 3 + 2));
  if (!glass.length) return;
  geo.setIndex(body);
  const glassGeo = geo.clone();
  glassGeo.setIndex(glass);
  const paneGeo = flattenPanes(glassGeo);
  const src = mesh.material as THREE.MeshStandardMaterial;
  const mat = paneMaterial(src, cfg);
  if (cfg.glassTexture && cfg.glassFlatten) flattenGlassTexels(glassGeo, src.map!, pixels);
  if (cfg.glassFlattenLivery) {
    for (const url of new Set(Object.values(cfg.liveries ?? {}))) {
      const tex = liveryTextures.get(url);
      if (!tex) continue;
      const ctx = uvCanvas(pixels.width);
      ctx.drawImage(tex.image as CanvasImageSource, 0, 0, pixels.width, pixels.height);
      tex.image = ctx.canvas;
      flattenGlassTexels(glassGeo, tex, ctx.getImageData(0, 0, pixels.width, pixels.height));
    }
  }
  const part = new THREE.Mesh(paneGeo, mat);
  part.name = 'glb_glass';
  part.castShadow = part.receiveShadow = true;
  part.matrix.copy(mesh.matrix);
  part.matrixAutoUpdate = false;
  mesh.parent!.add(part);
}

const VARIANT_SIZE = 1024;
const VARIANT_SPAN = 38;
const variantMaterials = new Map<string, THREE.MeshStandardMaterial>();

function hueOf(hex: number): number {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl, THREE.SRGBColorSpace);
  return hsl.h * 360;
}

function recolorPixels(data: Uint8ClampedArray, size: number, baseHue: number, delta: number, keep: Uint8ClampedArray | null, span: number): void {
  const weights = hueWeights(data, baseHue, span, keep);
  for (let i = 0; i < data.length; i += 4) {
    if (keep?.[i + 3]) continue;
    const r = data[i] / 255;
    const g = data[i + 1] / 255;
    const b = data[i + 2] / 255;
    const max = Math.max(r, g, b);
    const d = max - Math.min(r, g, b);
    if (d < 3 / 255) continue;
    let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
    const off = Math.abs(((h - baseHue + 540) % 360) - 180);
    if (off > span) continue;
    if (max < 0.08 || d / max < 0.3) {
      const p = i >> 2;
      const x = p % size;
      const touchesPaint = (x > 0 && weights[p - 1] > 192) || (x + 1 < size && weights[p + 1] > 192)
        || weights[p - size] > 192 || weights[p + size] > 192;
      if (!touchesPaint) continue;
    }
    const nh = ((h + delta) % 360 + 360) % 360 / 60;
    const x = d * (1 - Math.abs((nh % 2) - 1));
    const m = max - d;
    const k = Math.floor(nh) % 6;
    const [rr, gg, bb] = [[d, x, 0], [x, d, 0], [0, d, x], [0, x, d], [x, 0, d], [d, 0, x]][k];
    data[i] = (rr + m) * 255;
    data[i + 1] = (gg + m) * 255;
    data[i + 2] = (bb + m) * 255;
  }
}

function srgb(hex: number): [number, number, number] {
  return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
}

// shortcut: neutral texels within a lightness band around the silver paint take the variant colour scaled by their own lightness; light gadgets in the same band are tinted too.
const TINTED = 1;
const HELD = 2;
const ramp = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

function tintPixels(data: Uint8ClampedArray, size: number, paint: number, hex: number, mask: Uint8ClampedArray | null, band: readonly [number, number], tinted: Uint8Array, keep: Uint8ClampedArray | null): void {
  const ref = srgb(paint);
  const refLum = (ref[0] + ref[1] + ref[2]) / 3;
  const target = srgb(hex);
  const edge = new Float32Array(size * size);
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] / 255;
    const g = data[i + 1] / 255;
    const b = data[i + 2] / 255;
    const max = Math.max(r, g, b);
    if ((mask && !mask[i + 3]) || keep?.[i + 3]) continue;
    const chroma = max - Math.min(r, g, b);
    // Absolute chroma too: a near-black navy has a high chroma/max ratio but is still neutral paint.
    if (max < 0.03 || (chroma > 0.06 && chroma / max > 0.15)) continue;
    const k = (r + g + b) / 3 / refLum;
    if (k >= band[0] * 0.3 && k < band[0]) edge[i >> 2] = k;
    // Painted dark lines and trim stay out of the gutter growth too, or it eats them into dashes (tofu86 lid outlines).
    if (k < band[0] * 0.6) tinted[i >> 2] = HELD;
    // Ramped band edges: a hard cut left anti-aliased line texels grey inside the new colour, read as dashed seams and dents.
    const w = Math.min(ramp((k - band[0] * 0.6) / (band[0] * 0.4)), 1 - ramp((k - band[1]) / (band[1] * 0.15)));
    if (w <= 0) continue;
    data[i] += (Math.min(255, target[0] * k * 255) - data[i]) * w;
    data[i + 1] += (Math.min(255, target[1] * k * 255) - data[i + 1]) * w;
    data[i + 2] += (Math.min(255, target[2] * k * 255) - data[i + 2]) * w;
    if (w > 0.5) tinted[i >> 2] = TINTED;
  }
  // Anti-aliased texels between paint and a dark line are paint × coverage (k): left half tinted they read as light specks on a dark variant (muscle pillars).
  for (let p = 0; p < edge.length; p++) {
    const k = edge[p];
    if (!k || tinted[p] === TINTED) continue;
    const x = p % size;
    const near = (x > 0 && tinted[p - 1] === TINTED) || (x < size - 1 && tinted[p + 1] === TINTED)
      || (p >= size && tinted[p - size] === TINTED) || (p + size < edge.length && tinted[p + size] === TINTED);
    if (!near) continue;
    for (let c = 0; c < 3; c++) data[p * 4 + c] = Math.min(255, target[c] * k * 255);
  }
}

// Texels no other part touches (gutters, shell edge pixels) take the average of tinted neighbours, so filtering at seams pulls the new colour, not the old paint.
const GUTTER_GROW = 6;

function growIntoGutters(data: Uint8ClampedArray, tinted: Uint8Array, protect: Uint8ClampedArray, size: number, keep: Uint8ClampedArray | null): void {
  for (let pass = 0; pass < GUTTER_GROW; pass++) {
    const grown: number[] = [];
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const p = y * size + x;
        if (tinted[p] || protect[p * 4 + 3] > 0 || keep?.[p * 4 + 3]) continue;
        let n = 0, r = 0, g = 0, b = 0;
        for (const q of [x > 0 ? p - 1 : -1, x < size - 1 ? p + 1 : -1, y > 0 ? p - size : -1, y < size - 1 ? p + size : -1]) {
          if (q < 0 || tinted[q] !== TINTED) continue;
          n++;
          r += data[q * 4];
          g += data[q * 4 + 1];
          b += data[q * 4 + 2];
        }
        if (!n) continue;
        data[p * 4] = r / n;
        data[p * 4 + 1] = g / n;
        data[p * 4 + 2] = b / n;
        grown.push(p);
      }
    }
    for (const p of grown) tinted[p] = TINTED;
  }
}

function uvCanvas(size: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = ctx.strokeStyle = '#fff';
  return ctx;
}

function drawTriangle(ctx: CanvasRenderingContext2D, uv: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, index: THREE.BufferAttribute, t: number, size: number): void {
  ctx.beginPath();
  for (let k = 0; k < 3; k++) {
    const i = index.getX(t * 3 + k);
    ctx.lineTo(uv.getX(i) * size, uv.getY(i) * size);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

// Islands come from the index saved before splitGlass: cutting the windows out splits the body shell in two.
// `paint` holds the largest `islands`; `protect` every other triangle (all of them without islands), which the tint never grows into.
function uvMasks(body: THREE.BufferGeometry, cfg: GlbConfig, size: number): { paint: Uint8ClampedArray | null; protect: Uint8ClampedArray } {
  const islands = cfg.paintIslands ?? 0;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', body.getAttribute('position'));
  geo.setAttribute('uv', body.getAttribute('uv'));
  geo.setIndex((body.userData['paintIndex'] as THREE.BufferAttribute | undefined) ?? body.getIndex());
  const uv = geo.getAttribute('uv');
  const index = geo.getIndex()!;
  const others = uvCanvas(size);
  others.lineWidth = 0.5;
  if (!islands) {
    for (let t = 0; t < index.count / 3; t++) drawTriangle(others, uv, index, t, size);
    return { paint: null, protect: others.getImageData(0, 0, size, size).data };
  }
  const triIsland = islandsOf(geo);
  const counts = new Map<number, number>();
  for (const id of triIsland) counts.set(id, (counts.get(id) ?? 0) + 1);
  const keep = new Set([...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, islands).map(([id]) => id));
  const ctx = uvCanvas(size);
  ctx.lineWidth = 2;
  for (let t = 0; t < triIsland.length; t++) drawTriangle(keep.has(triIsland[t]) ? ctx : others, uv, index, t, size);
  const paint = ctx.getImageData(0, 0, size, size).data;
  const protect = others.getImageData(0, 0, size, size).data;
  const zones = cfg.paintZones ? zoneMask(geo, cfg.paintZones, size) : null;
  for (let i = 3; zones && i < zones.length; i += 4) {
    if (!zones[i]) continue;
    paint[i] = 255;
    protect[i] = 0;
  }
  return { paint, protect };
}

export function variantMaterial(src: THREE.MeshStandardMaterial, cfg: GlbConfig, hex: number, geo?: THREE.BufferGeometry): THREE.MeshStandardMaterial {
  const key = `${src.uuid}:${hex}`;
  let mat = variantMaterials.get(key);
  if (mat) return mat;
  const size = cfg.variantSize ?? VARIANT_SIZE;
  const image = src.map!.image as CanvasImageSource;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0, size, size);
  const pixels = ctx.getImageData(0, 0, size, size);
  const baseHue = hueOf(cfg.baseColor!);
  if (cfg.neutralPaint !== undefined) {
    const masks = geo ? uvMasks(geo, cfg, size) : null;
    const tinted = new Uint8Array(size * size);
    const keep = geo && cfg.keepZones ? zoneMask(geo, cfg.keepZones, size) : null;
    tintPixels(pixels.data, size, cfg.neutralPaint, hex, masks?.paint ?? null, cfg.tintBand ?? [0.6, 1.35], tinted, keep);
    if (masks) growIntoGutters(pixels.data, tinted, masks.protect, size, keep);
  } else recolorPixels(pixels.data, size, baseHue, hueOf(hex) - baseHue, geo && cfg.keepZones ? zoneMask(geo, cfg.keepZones, size) : null, cfg.variantSpan ?? VARIANT_SPAN);
  ctx.putImageData(pixels, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.colorSpace = src.map!.colorSpace;
  tex.anisotropy = src.map!.anisotropy;
  mat = src.clone();
  mat.map = tex;
  variantMaterials.set(key, mat);
  return mat;
}

const liveryMaterials = new Map<string, THREE.MeshStandardMaterial>();
const liveryTextures = new Map<string, THREE.Texture>();

async function loadLivery(url: string): Promise<void> {
  if (liveryTextures.has(url)) return;
  try {
    liveryTextures.set(url, await new THREE.TextureLoader().loadAsync(url));
  } catch (error) {
    console.warn('GLB livery could not load', url, error);
  }
}

function liveryMaterial(src: THREE.MeshStandardMaterial, url: string): THREE.MeshStandardMaterial {
  const tex = liveryTextures.get(url);
  if (!tex) return src;
  const key = `${src.uuid}:${url}`;
  let mat = liveryMaterials.get(key);
  if (mat) return mat;
  tex.flipY = false;
  tex.colorSpace = src.map!.colorSpace;
  tex.anisotropy = src.map!.anisotropy;
  mat = src.clone();
  mat.map = tex;
  if ((url === BAVARIAN_LIVERY || url === EARL_LIVERY) && mat instanceof THREE.MeshPhysicalMaterial) {
    mat.clearcoatRoughness = Math.max(mat.clearcoatRoughness, 0.38);
  }
  liveryMaterials.set(key, mat);
  return mat;
}

const paintMasks = new Map<string, THREE.Texture>();
const paintMaps = new Map<string, Promise<THREE.Texture>>();
const loadedPaintMaps = new Map<string, THREE.Texture>();

function loadPaintMap(url: string): Promise<THREE.Texture> {
  let p = paintMaps.get(url);
  if (!p) {
    p = new THREE.TextureLoader().loadAsync(url).then(tex => {
      tex.flipY = false;
      tex.colorSpace = THREE.NoColorSpace;
      loadedPaintMaps.set(url, tex);
      return tex;
    });
    paintMaps.set(url, p);
  }
  return p;
}

// Runs the tint pipeline toward black: out = in × (1 − w), so the weight is 1 − out / in, edge and gutter rules included.
export function paintMask(src: THREE.MeshStandardMaterial, cfg: GlbConfig, geo?: THREE.BufferGeometry): THREE.Texture {
  const baked = cfg.paintMap ? loadedPaintMaps.get(cfg.paintMap) : undefined;
  if (baked) {
    paintMasks.set(src.map!.uuid, baked);
    return baked;
  }
  let tex = paintMasks.get(src.map!.uuid);
  if (tex) return tex;
  const size = cfg.variantSize ?? VARIANT_SIZE;
  const ctx = uvCanvas(size);
  ctx.drawImage(src.map!.image as CanvasImageSource, 0, 0, size, size);
  const data = ctx.getImageData(0, 0, size, size).data;
  const keep = geo && cfg.keepZones ? zoneMask(geo, cfg.keepZones, size) : null;
  const w = cfg.neutralPaint === undefined ? hueWeights(data, hueOf(cfg.baseColor!), cfg.variantSpan ?? VARIANT_SPAN, keep) : neutralWeights(data, size, cfg, geo!, keep);
  tex = new THREE.DataTexture(w, size, size, THREE.RedFormat, THREE.UnsignedByteType);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  paintMasks.set(src.map!.uuid, tex);
  return tex;
}

function neutralWeights(data: Uint8ClampedArray, size: number, cfg: GlbConfig, geo: THREE.BufferGeometry, keep: Uint8ClampedArray | null): Uint8Array {
  const before = data.slice();
  const masks = uvMasks(geo, cfg, size);
  const tinted = new Uint8Array(size * size);
  tintPixels(data, size, cfg.neutralPaint!, 0x000000, masks.paint, cfg.tintBand ?? [0.6, 1.35], tinted, keep);
  growIntoGutters(data, tinted, masks.protect, size, keep);
  const w = new Uint8Array(size * size);
  for (let p = 0; p < w.length; p++) {
    const i = p * 4;
    const lumIn = before[i] + before[i + 1] + before[i + 2];
    const lumOut = data[i] + data[i + 1] + data[i + 2];
    w[p] = lumIn > 6 ? Math.round(255 * Math.max(0, 1 - lumOut / lumIn)) : tinted[p] === TINTED ? 255 : 0;
  }
  growIntoDark(w, before, size, cfg, keep);
  return w;
}

const DARK_GROW = 4;

// A mask that drops to 0 at the dark trim lets filtering leak the old white paint as specks; painted dark texels stay dark, so the weight runs into them.
function growIntoDark(w: Uint8Array, src: Uint8ClampedArray, size: number, cfg: GlbConfig, keep: Uint8ClampedArray | null): void {
  const ref = new THREE.Color(cfg.neutralPaint!);
  const dark = (ref.r + ref.g + ref.b) * 255 * (cfg.tintBand ?? [0.6, 1.35])[0];
  const open = new Uint8Array(w.length);
  for (let p = 0; p < w.length; p++) {
    const i = p * 4;
    const max = Math.max(src[i], src[i + 1], src[i + 2]);
    if (keep?.[i + 3] || src[i] + src[i + 1] + src[i + 2] >= dark || max - Math.min(src[i], src[i + 1], src[i + 2]) > 30) continue;
    open[p] = 1;
  }
  for (let pass = 0; pass < DARK_GROW; pass++) {
    const next = w.slice();
    for (let p = 0; p < w.length; p++) {
      if (!open[p] || w[p] === 255) continue;
      const x = p % size;
      next[p] = Math.max(w[p], x > 0 ? w[p - 1] : 0, x < size - 1 ? w[p + 1] : 0, p >= size ? w[p - size] : 0, p + size < w.length ? w[p + size] : 0);
    }
    w.set(next);
  }
}

// Saturated paint: the recolorPixels hue test, with ramped edges so anti-aliased lamp and trim borders blend instead of stepping.
function hueWeights(data: Uint8ClampedArray, baseHue: number, span: number, keep: Uint8ClampedArray | null): Uint8Array {
  const w = new Uint8Array(data.length / 4);
  for (let i = 0; i < data.length; i += 4) {
    if (keep?.[i + 3]) continue;
    const r = data[i] / 255;
    const g = data[i + 1] / 255;
    const b = data[i + 2] / 255;
    const max = Math.max(r, g, b);
    const d = max - Math.min(r, g, b);
    if (max < 0.08 || !d) continue;
    let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
    const off = Math.abs(((h - baseHue + 540) % 360) - 180);
    w[i >> 2] = Math.round(255 * ramp((d / max - 0.2) / 0.1) * (1 - ramp((off - span * 0.75) / (span * 0.25))));
  }
  return w;
}

const paintMaterials = new Map<string, THREE.MeshStandardMaterial>();

export function paintMaterial(src: THREE.MeshStandardMaterial, mask: THREE.Texture, cfg: GlbConfig, hex: number): THREE.MeshStandardMaterial {
  const key = `${src.uuid}:${hex}`;
  let mat = paintMaterials.get(key);
  if (mat) return mat;
  const ref = new THREE.Color(cfg.neutralPaint ?? cfg.baseColor!);
  const uniforms = { paintAtlas: { value: paintAtlas(src.map!, mask) }, paintColor: { value: new THREE.Color(hex) }, paintRef: { value: (ref.r + ref.g + ref.b) / 3 } };
  mat = src.clone();
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D paintAtlas;\nuniform vec3 paintColor;\nuniform float paintRef;')
      .replace('#include <map_fragment>', `vec4 paintSample = texture2D(paintAtlas, vMapUv);
  diffuseColor.rgb *= min(paintSample.rgb + paintColor * paintSample.a / paintRef, vec3(1.0));`);
  };
  mat.customProgramCacheKey = () => 'glbPaint';
  paintMaterials.set(key, mat);
  return mat;
}

const srcMaterials = new WeakMap<THREE.Mesh, THREE.Material | THREE.Material[]>();
const repainters = new WeakMap<THREE.Object3D, (hex: number) => void>();

export function registerRepaint(root: THREE.Object3D, repaint: (hex: number) => void): void {
  repainters.set(root, repaint);
}

// Workshop repaint of a vehicle already on the street; false when its rig cannot repaint live (procedural cars).
export function repaintRig(root: THREE.Object3D, hex: number): boolean {
  const repaint = repainters.get(root);
  repaint?.(hex);
  return !!repaint;
}

function applySkinPaint(skin: THREE.Object3D, cfg: GlbConfig, hex: number): void {
  if (cfg.liveryMorph) {
    const body = skin.getObjectByName('body');
    if (body instanceof THREE.Mesh && body.morphTargetInfluences) {
      const index = body.morphTargetDictionary?.[cfg.liveryMorph.target];
      if (index !== undefined) body.morphTargetInfluences[index] = Number(hex === cfg.liveryMorph.color);
    }
  }
  const paint = cfg.liveries?.[hex] || cfg.variants?.includes(hex) ? hex : cfg.factoryPaint;
  if (paint !== undefined && (cfg.liveries?.[paint] || paint !== cfg.baseColor)) recolorSkin(skin, cfg, paint);
}

function restoreSkin(skin: THREE.Object3D): void {
  skin.traverse(o => {
    const src = o instanceof THREE.Mesh ? srcMaterials.get(o) : undefined;
    if (src) (o as THREE.Mesh).material = src;
  });
}

function recolorSkin(skin: THREE.Object3D, cfg: GlbConfig, hex: number): void {
  const livery = cfg.liveries?.[hex];
  const meshes: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[] = [];
  skin.traverse(o => {
    if (o instanceof THREE.Mesh && o.name !== 'glb_popup_lid' && o.material instanceof THREE.MeshStandardMaterial && o.material.map) meshes.push(o);
  });
  for (const o of meshes) if (!srcMaterials.has(o)) srcMaterials.set(o, o.material);
  if (cfg.shaderPaint && !livery) {
    for (const o of meshes.filter(m => m.name !== 'glb_glass')) o.material = paintMaterial(o.material, paintMask(o.material, cfg, o.geometry), cfg, hex);
    // Glass panes share the body map, so the body's mask fits them; they are non-indexed and can't build their own.
    for (const o of meshes.filter(m => m.name === 'glb_glass')) {
      const mask = paintMasks.get(o.material.map!.uuid);
      if (mask) o.material = paintMaterial(o.material, mask, cfg, hex);
    }
    return;
  }
  const bodyMaps = new Map<THREE.Texture, THREE.Texture>();
  for (const o of meshes.filter(m => m.name !== 'glb_glass')) {
    const src = o.material;
    o.material = livery ? liveryMaterial(src, livery) : variantMaterial(src, cfg, hex, o.geometry);
    if (o.material.map) bodyMaps.set(src.map!, o.material.map);
  }
  // glassTexture panes reuse the body's recoloured map: tinted on their own they skip the gutter growth and their frame rims show old-paint specks.
  for (const o of meshes.filter(m => m.name === 'glb_glass')) {
    const map = bodyMaps.get(o.material.map!);
    o.material = map ? glassMaterial(o.material, map) : livery ? liveryMaterial(o.material, livery) : variantMaterial(o.material, cfg, hex);
  }
}

const glassMaterials = new Map<string, THREE.MeshStandardMaterial>();

function glassMaterial(src: THREE.MeshStandardMaterial, map: THREE.Texture): THREE.MeshStandardMaterial {
  const key = `${src.uuid}:${map.uuid}`;
  let mat = glassMaterials.get(key);
  if (!mat) {
    mat = src.clone();
    mat.map = map;
    glassMaterials.set(key, mat);
  }
  return mat;
}

function frameOf(centers: THREE.Vector3[], radii: number[]): WheelFrame {
  const avg = (xs: number[]): number => xs.reduce((s, x) => s + x, 0) / xs.length;
  return {
    frontZ: avg(centers.filter(c => c.z > 0).map(c => c.z)),
    rearZ: avg(centers.filter(c => c.z < 0).map(c => c.z)),
    x: avg(centers.map(c => Math.abs(c.x))),
    y: avg(centers.map(c => c.y)),
    r: avg(radii),
  };
}

// Multi-part Tripo exports keep each tire as its own mesh: lift them out whole so they can ride the kit's spinning wheels.
function splitTires(scene: THREE.Object3D, meshes: THREE.Mesh[]): { wheels: WheelFrame; tires: Tire[] } {
  const all = new THREE.Box3().setFromObject(scene, meshes.some(m => !!m.morphTargetInfluences?.length));
  const size = all.getSize(new THREE.Vector3());
  const v = new THREE.Vector3();
  const namedTires = meshes.filter(m => /^tire_(front|rear)_(left|right)$/.test(m.name));
  const found = namedTires.length === 4 ? namedTires : meshes.filter(m => {
    const b = new THREE.Box3().setFromObject(m);
    return b.min.y - all.min.y < size.y * 0.02 && Math.min(Math.abs(b.min.x), Math.abs(b.max.x)) > size.x * 0.25 && b.getSize(v).z < size.z * 0.3;
  });
  if (found.length !== 4) throw new Error(`glb: expected 4 tire meshes, found ${found.length}`);
  const tires = found.map(m => {
    const b = new THREE.Box3().setFromObject(m);
    m.removeFromParent();
    return { geometry: m.geometry.clone().applyMatrix4(m.matrixWorld), material: m.material as THREE.Material, center: b.getCenter(new THREE.Vector3()), r: b.getSize(v).y / 2 };
  });
  return { wheels: frameOf(tires.map(t => t.center), tires.map(t => t.r)), tires };
}

// With segs the lens is a grid whose vertices follow the body surface; without it, a flat quad at the centre hit.
function lensQuad(body: THREE.Object3D, rect: LampRect, side: number): THREE.BufferGeometry {
  const cx = side * (rect.x0 + rect.x1) / 2;
  const cy = (rect.y0 + rect.y1) / 2;
  const dir = rect.front ? -1 : 1;
  const ray = new THREE.Raycaster();
  const surfaceZ = (x: number, y: number): number | undefined => {
    ray.set(new THREE.Vector3(x, y, -dir * 5), new THREE.Vector3(0, 0, dir));
    return ray.intersectObject(body, true)[0]?.point.z;
  };
  const centerZ = surfaceZ(cx, cy);
  if (centerZ === undefined) throw new Error('glb: lamp ray missed the body');
  const segs = rect.segs ?? 1;
  const quad = new THREE.PlaneGeometry(rect.x1 - rect.x0, rect.y1 - rect.y0, segs, segs > 1 ? 2 : 1);
  if (!rect.front) quad.rotateY(Math.PI);
  quad.translate(cx, cy, 0);
  const pos = quad.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const z = rect.segs ? surfaceZ(pos.getX(i), pos.getY(i)) ?? centerZ : centerZ;
    pos.setZ(i, z - dir * rect.lift);
  }
  quad.computeBoundingSphere();
  return quad;
}

function lampSet(body: THREE.Object3D, rects: LampRects): Record<LampRole, THREE.BufferGeometry> {
  const both = (rect: LampRect): THREE.BufferGeometry => mergeGeometries([lensQuad(body, rect, 1), lensQuad(body, rect, -1)])!;
  const side = (s: number): THREE.BufferGeometry => mergeGeometries([lensQuad(body, rects.blinkFront, s), lensQuad(body, rects.blinkRear, s)])!;
  return { head: both(rects.head), tail: both(rects.tail), reverse: both(rects.reverse), blinkL: side(1), blinkR: side(-1) };
}

function sirenSet(scene: THREE.Object3D, names: Record<SirenColor, string>): Record<SirenColor, THREE.BufferGeometry> {
  const lens = (name: string): THREE.BufferGeometry => {
    const part = scene.getObjectByName(name);
    if (!(part instanceof THREE.Mesh)) throw new Error(`glb: siren part ${name} not found`);
    const geo = (part.geometry as THREE.BufferGeometry).clone().applyMatrix4(part.matrixWorld);
    geo.computeBoundingBox();
    const c = geo.boundingBox!.getCenter(new THREE.Vector3());
    return geo.translate(-c.x, -c.y, -c.z).scale(1.04, 1.04, 1.04).translate(c.x, c.y, c.z);
  };
  return { red: lens(names.red), blue: lens(names.blue) };
}

export function loadTemplate(cfg: GlbConfig): Promise<GlbTemplate> {
  let template = templates.get(cfg.url);
  if (template) return template;
  const lampMasks = Promise.all(Object.entries(cfg.lampMaps ?? {}).map(async ([role, url]) => [role, await loadLampMask(url)] as const));
  const liveries = Promise.all(Array.from(new Set(Object.values(cfg.liveries ?? {})), loadLivery));
  template = Promise.all([new GLTFLoader().loadAsync(cfg.url), cfg.paintMap ? loadPaintMap(cfg.paintMap) : null, lampMasks, liveries]).then(([gltf, , entries]) => {
    const masks: LampMaps<THREE.DataTexture> = Object.fromEntries(entries);
    const meshes: THREE.Mesh[] = [];
    gltf.scene.traverse(o => {
      if (o instanceof THREE.Mesh) meshes.push(o);
    });
    if (!meshes.length) throw new Error('glb: no mesh');
    if (cfg === TAXI_GLB && meshes.length === 1) meshes[0].name = 'body';
    for (const m of meshes) m.castShadow = m.receiveShadow = true;
    if (cfg.paint) {
      for (const m of meshes) {
        if (!(m.material instanceof THREE.MeshStandardMaterial)) continue;
        Object.assign(m.material, PAINT_FINISH);
        // The GLB's roughness map already holds the per-surface values; the factor would scale them.
        if (m.material.roughnessMap) m.material.roughness = 1;
        if (m.material.metalnessMap) m.material.metalness = 1;
      }
    }
    gltf.scene.updateMatrixWorld(true);
    const authoredGlass = cfg.glass && gltf.scene.getObjectByName('glb_glass');
    if (authoredGlass instanceof THREE.Mesh && authoredGlass.material instanceof THREE.MeshStandardMaterial) {
      authoredGlass.material = paneMaterial(authoredGlass.material, cfg);
    }
    const { wheels, tires } = meshes.length === 1 ? { wheels: cutWheels(meshes[0].geometry), tires: [] } : splitTires(gltf.scene, meshes);
    const body = meshes.length === 1 ? meshes[0] : gltf.scene;
    const lamps = cfg.lenses ? lampSet(body, cfg.rects ?? KAIDO_RECTS) : null;
    const shell = meshes.filter(m => m.parent && m.name !== 'glb_glass');
    let texLamps: TextureLamps | null = null;
    for (const m of shell) {
      if (!(m.material instanceof THREE.MeshStandardMaterial) || (cfg.saturation === undefined && !cfg.glass && !cfg.textureLamps)) continue;
      const pixels = bakeTexture(m.material, cfg.saturation ?? 1);
      m.geometry.userData['paintIndex'] = m.geometry.getIndex()?.clone();
      if (cfg.textureLamps && pixels && !texLamps) texLamps = buildTextureLamps(m.geometry, pixels, cfg.lampZones, masks, cfg.rearPanelZ);
      if (cfg.glass && !authoredGlass && pixels && (!cfg.sirens || m.name === 'body')) splitGlass(m, pixels, cfg);
    }
    const hood = shell.find(m => m.name === 'body') ?? shell[0];
    const popups = cfg.popups ? { body: hood.name, lids: buildPopups(hood, cfg.popups) } : null;
    return { scene: gltf.scene, wheels, tires, lamps, sirens: cfg.sirens ? sirenSet(gltf.scene, cfg.sirens) : null, texLamps, popups };
  });
  templates.set(cfg.url, template);
  return template;
}

export async function preloadGlb(cfg: GlbConfig): Promise<void> {
  await loadTemplate(cfg);
}

function rootSpace(root: THREE.Object3D, o: THREE.Object3D): THREE.Matrix4 {
  root.updateMatrixWorld(true);
  return root.matrixWorld.clone().invert().multiply(o.matrixWorld);
}

function placed(id: string, src: THREE.BufferGeometry, skin: THREE.Object3D, local: THREE.Matrix4): THREE.BufferGeometry {
  skin.updateMatrix();
  const m = local.clone().invert().multiply(skin.matrix);
  const key = `${id}:${m.elements.map(e => e.toFixed(4)).join(',')}`;
  let geo = lampCache.get(key);
  if (!geo) lampCache.set(key, geo = src.clone().applyMatrix4(m));
  return geo;
}

function lampGeometry(t: GlbTemplate, role: LampRole, skin: THREE.Object3D, local: THREE.Matrix4): THREE.BufferGeometry {
  return placed(`${t.scene.uuid}:${role}`, t.lamps![role], skin, local);
}

function solve(m: number[][], v: number[]): number[] {
  const n = v.length;
  const a = m.map((row, i) => [...row, v[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    [a[c], a[p]] = [a[p], a[c]];
    if (!a[c][c]) return new Array<number>(n).fill(0);
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = a[r][c] / a[c][c];
      for (let k = c; k <= n; k++) a[r][k] -= f * a[c][k];
    }
  }
  return a.map((row, i) => row[n] / row[i]);
}

const harmonics = (t: number): number[] => [1, Math.cos(t), Math.sin(t), Math.cos(2 * t), Math.sin(2 * t)];

// Tripo tires are slightly oval, lumpy and tilted, which reads as a wobble once they spin: shear the axle back onto X, fit the outer outline with low harmonics and map it onto a circle of radius r, then snap each ring of vertices to one radius.
export function roundTire(geo: THREE.BufferGeometry, r: number): THREE.BufferGeometry {
  const pos = geo.getAttribute('position');
  const n = pos.count;
  const ys = Array.from({ length: n }, (_, i) => pos.getY(i));
  const zs = Array.from({ length: n }, (_, i) => pos.getZ(i));
  const xs = Array.from({ length: n }, (_, i) => pos.getX(i));
  const mx = xs.reduce((s, v) => s + v, 0) / n;
  const slope = (outer: boolean): number[] => {
    const cut = outer ? mx + (Math.max(...xs) - mx) * 0.6 : mx - (mx - Math.min(...xs)) * 0.6;
    const idx = xs.map((_, i) => i).filter(i => (outer ? xs[i] > cut : xs[i] < cut));
    const avg = (v: number[]): number => idx.reduce((s, i) => s + v[i], 0) / idx.length;
    const ax = avg(xs), ay = avg(ys), az = avg(zs);
    let syy = 0, syz = 0, szz = 0, sxy = 0, sxz = 0;
    for (const i of idx) {
      const x = xs[i] - ax, y = ys[i] - ay, z = zs[i] - az;
      syy += y * y; syz += y * z; szz += z * z; sxy += x * y; sxz += x * z;
    }
    return solve([[syy, syz], [syz, szz]], [sxy, sxz]);
  };
  const [ao, bo] = slope(true);
  const [ai, bi] = slope(false);
  const a = (ao + ai) / 2, b = (bo + bi) / 2;
  const radius = (i: number): number => Math.hypot(ys[i], zs[i]);
  const rMax = Math.max(...ys.map((_, i) => radius(i)));
  const ata = Array.from({ length: 5 }, () => new Array<number>(5).fill(0));
  const atb = new Array<number>(5).fill(0);
  for (let i = 0; i < n; i++) {
    const ri = radius(i);
    if (ri < rMax * 0.85) continue;
    const h = harmonics(Math.atan2(zs[i], ys[i]));
    for (let p = 0; p < 5; p++) {
      atb[p] += h[p] * ri;
      for (let q = 0; q < 5; q++) ata[p][q] += h[p] * h[q];
    }
  }
  const c = solve(ata, atb);
  const rs = ys.map((y, i) => {
    const t = Math.atan2(zs[i], y);
    const env = harmonics(t).reduce((s, h, k) => s + h * c[k], 0);
    return env > 0 ? radius(i) * r / env : radius(i);
  });
  const order = rs.map((_, i) => i).sort((p, q) => rs[p] - rs[q]);
  const snapped = rs.slice();
  for (let start = 0; start < n;) {
    let end = start + 1;
    while (end < n && rs[order[end]] - rs[order[end - 1]] < r * 0.006 && rs[order[end]] - rs[order[start]] < r * 0.04) end++;
    const ring = order.slice(start, end);
    const mean = ring.reduce((s, i) => s + rs[i], 0) / ring.length;
    for (const i of ring) snapped[i] = mean;
    start = end;
  }
  for (let i = 0; i < n; i++) {
    const ri = radius(i);
    const s = ri > 1e-9 ? snapped[i] / ri : 1;
    pos.setXYZ(i, xs[i] - a * ys[i] - b * zs[i], ys[i] * s, zs[i] * s);
  }
  pos.needsUpdate = true;
  geo.computeBoundingSphere();
  return geo;
}

// The GLB tire, centred and normalised to unit radius, so the kit wheel's own scale (w, r, r) and spin still apply.
function tireGeometry(t: GlbTemplate, tire: Tire, skin: THREE.Object3D, wheel: THREE.Mesh): THREE.BufferGeometry {
  const sx = skin.scale.x / wheel.scale.x;
  const key = `${t.scene.uuid}:tire${t.tires.indexOf(tire)}:${sx.toFixed(4)}`;
  let geo = lampCache.get(key);
  if (!geo) {
    const c = tire.center;
    lampCache.set(key, geo = roundTire(tire.geometry.clone().translate(-c.x, -c.y, -c.z), tire.r).scale(sx, 1 / tire.r, 1 / tire.r));
  }
  return geo;
}

function dressProceduralWheels(rig: LiveRig, t: GlbTemplate, style: RimStyle): void {
  for (const { mesh, front, side } of rig.kitWheels) {
    const tire = t.tires.find(tr => Math.sign(tr.center.x) === side && tr.center.z > 0 === front);
    const glbWidth = tire && (tire.geometry.boundingBox ?? (tire.geometry.computeBoundingBox(), tire.geometry.boundingBox!));
    const width = glbWidth ? ((glbWidth.max.x - glbWidth.min.x) * rig.skin!.scale.x) / mesh.scale.x : 1;
    mesh.geometry = proceduralWheel(style, side, width, rig.cfg.rimRatio);
    mesh.material = rig.cfg.rimMaterials ?? WHEEL_MATERIALS;
  }
}

function dressWheels(rig: LiveRig, t: GlbTemplate): void {
  if (rig.cfg.rim) return dressProceduralWheels(rig, t, rig.cfg.rim);
  if (!t.tires.length) return;
  for (const { mesh, front, side } of rig.kitWheels) {
    const tire = t.tires.find(tr => Math.sign(tr.center.x) === side && tr.center.z > 0 === front);
    if (!tire) continue;
    mesh.geometry = tireGeometry(t, tire, rig.skin!, mesh);
    mesh.material = tire.material;
  }
}

function dressSirens(rig: LiveRig, t: GlbTemplate): void {
  if (!t.sirens) return;
  for (const { mesh, color } of rig.sirens) mesh.geometry = placed(`${t.scene.uuid}:siren-${color}`, t.sirens[color], rig.skin!, rootSpace(rig.root, mesh));
}

function dress(rig: LiveRig, t: GlbTemplate): void {
  dressWheels(rig, t);
  dressSirens(rig, t);
  if (t.texLamps) {
    const lamp = (role: LampRole): THREE.Mesh | undefined => rig.lamps.find(l => l.role === role)?.mesh;
    attachTextureLamps(rig.root, rig.skin!, t.texLamps, { head: lamp('head'), tail: lamp('tail'), reverse: lamp('reverse'), blinkL: rig.blinkerGroups.L, blinkR: rig.blinkerGroups.R }, rig.cfg.distantLamp);
  }
  const hood = t.popups && rig.skin!.getObjectByName(t.popups.body);
  const head = rig.lamps.find(l => l.role === 'head')?.mesh;
  if (t.popups && hood instanceof THREE.Mesh && head) rig.syncPopupPaint = attachPopups(hood, t.popups.lids, head, rig.cfg.distantLamp === 'head');
  if (!t.lamps) {
    for (const lamp of rig.lamps) lamp.mesh.userData['glbLamp'] = HIDDEN_LAMP;
    return;
  }
  const skin = rig.skin!;
  for (const lamp of rig.lamps) lamp.mesh.userData['glbLamp'] = lampGeometry(t, lamp.role, skin, rootSpace(rig.root, lamp.mesh));
  for (const b of rig.blinkers) {
    const extra = new THREE.Mesh(lampGeometry(t, b.role, skin, rootSpace(rig.root, b.group)), rig.blinkerMat);
    b.group.add(extra);
    rig.extras.push(extra);
  }
}

function rigWheels(rig: StylizedRig, ctx: StylizedRigContext): WheelFrame {
  const p = new THREE.Vector3();
  const pts = rig.refs.wheels.map(w => w.getWorldPosition(p).clone());
  const isFront = rig.refs.wheels.map(w => rig.refs.frontWheelPivots.includes(w.parent as THREE.Group));
  const avg = (xs: number[]): number => xs.reduce((s, x) => s + x, 0) / xs.length;
  return {
    frontZ: avg(pts.filter((_, i) => isFront[i]).map(q => q.z)),
    rearZ: avg(pts.filter((_, i) => !isFront[i]).map(q => q.z)),
    x: avg(pts.map(q => Math.abs(q.x))),
    y: avg(pts.map(q => q.y)),
    r: avg(ctx.slots.map(s => s.r)),
  };
}

function fitArches(skin: THREE.Object3D, from: WheelFrame, to: WheelFrame): void {
  const sz = (to.frontZ - to.rearZ) / (from.frontZ - from.rearZ);
  const sy = to.r / from.r;
  skin.scale.set(to.x / from.x, sy, sz);
  skin.position.set(0, to.y - from.y * sy, to.frontZ - from.frontZ * sz);
}

function apply(rig: LiveRig): void {
  for (const m of rig.bodyParts) m.visible = false;
  for (const lamp of rig.lamps) {
    const glb = lamp.mesh.userData['glbLamp'] as THREE.BufferGeometry | undefined;
    lamp.mesh.geometry = glb ?? lamp.loft;
  }
  if (rig.skin) return;
  void loadTemplate(rig.cfg).then(t => {
    if (rig.skin) return;
    rig.skin = t.scene.clone();
    applySkinPaint(rig.skin, rig.cfg, rig.bodyColor);
    fitArches(rig.skin, t.wheels, rig.wheels);
    rig.root.add(rig.skin);
    dress(rig, t);
    apply(rig);
  });
}

function blinkerRole(root: THREE.Group, group: THREE.Group): LampRole {
  const box = new THREE.Box3().setFromObject(group, true);
  const x = box.getCenter(new THREE.Vector3()).applyMatrix4(root.matrixWorld.clone().invert()).x;
  return x > 0 ? 'blinkL' : 'blinkR';
}

// Wheels stay from the loft rig (they spin and steer); the GLB only replaces the body, its own wheels cut out at load.
export function glbRigModule(base: StylizedRigModule, cfg: GlbConfig): StylizedRigModule {
  return {
    ...base,
    ready: () => preloadGlb(cfg),
    build(ctx: StylizedRigContext): StylizedRig {
      const rig = base.build(ctx);
      rig.root.updateMatrixWorld(true);
      const { headLamp, tailLamp, reverseLamp, blinkerL, blinkerR } = rig.refs;
      const lamps: LampSwap[] = [{ mesh: headLamp, role: 'head', loft: headLamp.geometry }, { mesh: tailLamp, role: 'tail', loft: tailLamp.geometry }];
      if (reverseLamp instanceof THREE.Mesh) lamps.push({ mesh: reverseLamp, role: 'reverse', loft: reverseLamp.geometry });
      const blinkers = [blinkerL, blinkerR].filter((g): g is THREE.Group => !!g).map(group => ({ group, role: blinkerRole(rig.root, group) }));
      const sirens = cfg.sirens ? [{ mesh: rig.refs.sirenR, color: 'red' as const }, { mesh: rig.refs.sirenB, color: 'blue' as const }].filter((s): s is { mesh: THREE.Mesh; color: SirenColor } => !!s.mesh) : [];
      const keep = new Set<THREE.Object3D>([...lamps.map(l => l.mesh), ...sirens.map(s => s.mesh)]);
      for (const w of rig.refs.wheels) w.traverse(o => keep.add(o));
      const bodyParts: THREE.Mesh[] = [];
      rig.root.traverse(o => {
        if (o instanceof THREE.Mesh && !keep.has(o)) bodyParts.push(o);
      });
      const entry: LiveRig = { cfg, root: rig.root, bodyParts, wheels: rigWheels(rig, ctx), lamps, blinkers, blinkerMat: ctx.lamps.blinker, skin: null, extras: [], bodyColor: ctx.bodyColor,
        kitWheels: rig.refs.wheels.map(mesh => ({ mesh, front: rig.refs.frontWheelPivots.includes(mesh.parent as THREE.Group), side: Math.sign(rootSpace(rig.root, mesh).elements[12]) })),
        sirens,
        blinkerGroups: { L: blinkerL, R: blinkerR },
      };
      apply(entry);
      registerRepaint(rig.root, hex => {
        entry.bodyColor = hex;
        if (!entry.skin) return;
        restoreSkin(entry.skin);
        applySkinPaint(entry.skin, cfg, hex);
        entry.syncPopupPaint?.();
      });
      return rig;
    },
  };
}

// Only the spinning wheels come from the kit; everything else on the car is the GLB.
export function wheelsOnlyModule(types: readonly VehicleType[], materials: LoftMaterials, tuck: number): StylizedRigModule {
  return {
    types,
    hideOriginalBlinkers: true,
    build(ctx: StylizedRigContext): StylizedRig {
      const shared = materials.shared();
      const root = new THREE.Group();
      const hidden = (mat: THREE.Material): THREE.Mesh => makeMesh(new THREE.BufferGeometry(), mat, false, false);
      const bodyMesh = hidden(materials.body(ctx.bodyColor));
      const headLamp = hidden(ctx.lamps.head);
      const tailLamp = hidden(ctx.lamps.tail);
      const reverseLamp = hidden(shared.reverse);
      root.add(bodyMesh, headLamp, tailLamp, reverseLamp);
      const { wheels, frontWheelPivots } = addWheelSet(root, ctx.slots, materials.wheel(), [shared.tire, shared.wheel], tuck);
      return { root, bodyMesh, refs: { wheels, frontWheelPivots, headLamp, tailLamp, reverseLamp }, baseColor: ctx.bodyColor };
    },
    disposeAssets: () => materials.dispose(),
  };
}
