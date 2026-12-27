import * as THREE from 'three';
import { loftSurface } from '../stylized/kit';
import type { Pt3 } from '../stylized/types';
import { creased } from './cabin-kit';

/** A glass that shows the world behind the car. `camera` hangs in the cabin and looks back through it. */
export interface Mirror {
  readonly glass: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  readonly camera: THREE.PerspectiveCamera;
  /** Door mirrors look along the closed body; the one inside looks through the cabin. */
  readonly outside: boolean;
}

export interface MirrorSpec {
  readonly wide: number;
  readonly tall: number;
  readonly corner: number;
  /** Middle of the glass, facing the driver. */
  readonly place: THREE.Matrix4;
  /** Where the driver's look goes after the glass. The angle of the glass itself is free, as in a car the driver has adjusted. */
  readonly aim: Pt3;
  /** Width of the view (degrees). A flat glass this small shows about 20; a curved one shows more. */
  readonly view: number;
  /** Nothing nearer than this to the glass is drawn (m). */
  readonly clear?: number;
  /** Drops the eye behind the glass, for a car whose wing would cover the traffic (m). */
  readonly drop?: number;
  readonly outside?: boolean;
}

/** Layer that hides the car's own glass from the driver. */
export const GLASS_LAYER = 1;

const vertexShader = 'varying vec2 spot; void main() { spot = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
const fragmentShader = `
  uniform sampler2D view; uniform bool painted; uniform vec3 size; varying vec2 spot;
  void main() {
    vec2 q = abs(spot) - size.xy + size.z;
    float edge = size.z - length(max(q, 0.)) - min(max(q.x, q.y), 0.);
    if (edge < 0.) discard;
    vec3 seen = texture2D(view, .5 + spot * vec2(-.5, .5) / size.xy).rgb * vec3(.92, .96, .98);
    // The rim shades the glass, most of all from above, and the ground edge of the glass catches the sky.
    seen *= mix(.38, 1., smoothstep(0., .011, min(edge, size.y - spot.y - .003)));
    seen = mix(seen, vec3(.62, .74, .86) * (.12 + dot(seen, vec3(.7))), .8 * (1. - smoothstep(.0009, .0021, edge)));
    // A negative alpha tells the anime pass that this picture is finished.
    gl_FragColor = vec4(seen, painted ? -1. : 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export function mirror({ wide, tall, corner, place, aim, view, clear = 0.05, drop = 0, outside = false }: MirrorSpec): Mirror {
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(wide, tall), new THREE.ShaderMaterial({
    vertexShader, fragmentShader,
    uniforms: { view: { value: null }, painted: { value: false }, size: { value: new THREE.Vector3(wide / 2, tall / 2, corner) } },
  }));
  glass.name = 'mirror';
  glass.applyMatrix4(place);

  // The eye stands as far beyond the glass as the view needs, so the glass is the window it looks through.
  const half = Math.tan(THREE.MathUtils.degToRad(view / 2)), depth = wide / 2 / half;
  const camera = new THREE.PerspectiveCamera(THREE.MathUtils.radToDeg(2 * Math.atan(half * tall / wide)), wide / tall, depth + clear);
  const way = new THREE.Vector3(...aim).normalize();
  camera.position.copy(glass.position).addScaledVector(way, -depth).y -= drop;
  // A camera looks down its own -z, which already points to the tail.
  camera.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(), way, camera.up));
  if (outside) camera.layers.enable(GLASS_LAYER);
  return { glass, camera, outside };
}

/** The rim a glass sits in: it stands `deep` metres proud of the housing, turns over a rounded lip and goes down to the glass. */
export function mirrorRim(wide: number, tall: number, corner: number, rim: number, deep: number, foot = 0.012): THREE.BufferGeometry {
  const STEPS = 6, lip = Math.min(rim * 0.4, 0.004);
  const outline = (grow: number, z: number): Pt3[] => {
    const r = corner + grow, x = wide / 2 - corner, y = tall / 2 - corner;
    const ring = [[1, 1], [-1, 1], [-1, -1], [1, -1]].flatMap(([sx, sy], k) => Array.from({ length: STEPS + 1 }, (_, i): Pt3 => {
      const a = (k + i / STEPS) * Math.PI / 2;
      return [sx * x + r * Math.cos(a), sy * y + r * Math.sin(a), z];
    }));
    return [...ring, ring[0]];
  };
  return creased(loftSurface([[0, 0], [0, deep - lip], [lip, deep], [rim - lip, deep], [rim, deep - lip], [rim, -foot]].map(([grow, z]) => outline(grow, z))), 0.6);
}
