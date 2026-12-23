import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bindSceneInk } from '../../graphics/anime-light';
import { PartBin, loftSurface, makeMesh, roundCorners } from '../stylized/kit';
import type { Pt, Pt3 } from '../stylized/types';

/** Built in the car's own space at rest: x to the driver's left, y up from the road, z to the nose. */
export interface Cabin {
  readonly root: THREE.Group;
  readonly eye: THREE.Vector3;
  /** Turns around its own z, which points at the driver. */
  readonly wheel: THREE.Object3D;
  readonly speedNeedle: THREE.Object3D;
  readonly revNeedle: THREE.Object3D;
  /** Full scale of each dial, in km/h and rpm. */
  readonly speedMax: number;
  readonly revMax: number;
  readonly dials: THREE.MeshBasicMaterial;
  readonly mirror: THREE.MeshBasicMaterial;
}

/** The roof as the sun meets it: height, front edge, rear edge and half width (m). */
export type RoofPlate = readonly [number, number, number, number];

const CREASE = 0.7;
const SHADOW_CLEARANCE = 6;

export const cabinView = { value: new THREE.Matrix4() };

export function creased(geo: THREE.BufferGeometry, angle = CREASE): THREE.BufferGeometry {
  geo.deleteAttribute('uv');
  geo.deleteAttribute('normal');
  return toCreasedNormals(geo, angle);
}

/** `at(u, v)` with u and v from 0 to 1. */
export function sheet(cols: number, rows: number, at: (u: number, v: number) => Pt3): THREE.BufferGeometry {
  return loftSurface(Array.from({ length: rows + 1 }, (_, j) =>
    Array.from({ length: cols + 1 }, (_, i) => at(i / cols, j / rows))));
}

export function pipe(points: readonly Pt3[], radius: number, steps: number, sides = 8): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)), false, 'centripetal');
  return new THREE.TubeGeometry(curve, steps, radius, sides);
}

/** A flattened pipe: `width` across the run, `depth` along `out`. */
export function trimBar(points: readonly Pt3[], width: number, depth: number, out: Pt3, steps = 10, sides = 10): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)), false, 'centripetal');
  const normal = new THREE.Vector3(), across = new THREE.Vector3(), p = new THREE.Vector3(), run = new THREE.Vector3();
  return sheet(sides, steps, (u, v) => {
    curve.getPoint(v, p);
    curve.getTangent(v, run);
    normal.set(...out);
    normal.addScaledVector(run, -run.dot(normal)).normalize();
    across.crossVectors(run, normal);
    const a = u * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    p.addScaledVector(across, Math.sign(c) * Math.sqrt(Math.abs(c)) * width / 2)
      .addScaledVector(normal, Math.sign(s) * Math.sqrt(Math.abs(s)) * depth / 2);
    return p.toArray();
  });
}

/** A pad with rounded corners and edges, centred at the origin and facing +z. */
export function pad(w: number, h: number, depth: number, corner: number, bevel = 0.004): THREE.BufferGeometry {
  const x = w / 2 - bevel, y = h / 2 - bevel, small = Math.min(w, h) < 0.05;
  const outline: Pt[] = roundCorners([[-x, -y], [x, -y], [x, y], [-x, y]], corner, small ? 2 : 4);
  const shape = new THREE.Shape(outline.map(([a, b]) => new THREE.Vector2(a, b)));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: depth - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: small ? 1 : 2, curveSegments: 1,
  });
  return creased(geo.translate(0, 0, bevel - depth / 2));
}

export function knob(radius: number, depth: number, sides = 16): THREE.BufferGeometry {
  return creased(new THREE.CylinderGeometry(radius * 0.86, radius, depth, sides).rotateX(Math.PI / 2));
}

/** Turns a part built facing +z towards the driver; `yaw` swings it to the left seat, `tilt` leans it back. */
export function facing(at: Pt3, yaw = 0, tilt = 0): THREE.Matrix4 {
  return new THREE.Matrix4().makeTranslation(...at)
    .multiply(new THREE.Matrix4().makeRotationY(Math.PI - yaw))
    .multiply(new THREE.Matrix4().makeRotationX(-tilt));
}

/** Painted depth: colours sink into shade towards the foot wells. */
export function paintDepth(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = geo.getAttribute('position'), nor = geo.getAttribute('normal'), color = geo.getAttribute('color');
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const well = THREE.MathUtils.lerp(0.42, 1, THREE.MathUtils.smoothstep(y, 0.38, 0.88));
    const shade = well * (0.86 + 0.14 * Math.abs(nor.getY(i)));
    color.setXYZ(i, color.getX(i) * shade, color.getY(i) * shade, color.getZ(i) * shade);
  }
  return geo;
}

/**
 * Sun comes in through the glass only: each fragment looks back at the sun and stays in shade behind the roof plate.
 * The shadow lookup starts above the car, so its own hull does not darken the cabin while trees and buildings still do.
 */
export function cabinMaterial([height, front, rear, half]: RoofPlate): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.2 });
  material.name = 'cabin';
  material.onBeforeCompile = shader => {
    shader.uniforms['cabinView'] = cabinView;
    shader.vertexShader = shader.vertexShader.replace('#include <shadowmap_vertex>', `
      #include <shadowmap_vertex>
      #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
        mat4 sunMap = directionalShadowMatrix[0];
        vDirectionalShadowCoord[0].z -= ${SHADOW_CLEARANCE}. * length(vec3(sunMap[0].z, sunMap[1].z, sunMap[2].z));
      #endif
    `);
    shader.fragmentShader = 'uniform mat4 cabinView;\n' + shader.fragmentShader.replace('#include <lights_fragment_end>', `
      #if NUM_DIR_LIGHTS > 0
        vec3 seat = (cabinView * vec4(-vViewPosition, 1.)).xyz;
        vec3 toSun = mat3(cabinView) * directionalLights[0].direction;
        float reach = (${height.toFixed(3)} - seat.y) / max(toSun.y, .02);
        vec2 exit = seat.xz + toSun.xz * reach;
        float roof = smoothstep(${(rear - 0.02).toFixed(3)}, ${(rear + 0.02).toFixed(3)}, exit.y)
          * (1. - smoothstep(${(front - 0.02).toFixed(3)}, ${(front + 0.02).toFixed(3)}, exit.y))
          * (1. - smoothstep(${(half - 0.02).toFixed(3)}, ${(half + 0.02).toFixed(3)}, abs(exit.x)));
        float open = 1. - roof;
        reflectedLight.directDiffuse *= open;
        reflectedLight.directSpecular *= open;
      #endif
      #include <lights_fragment_end>
    `);
    bindSceneInk(shader);
  };
  material.customProgramCacheKey = () => ['cabin', height, front, rear, half].join(':');
  return material;
}

/** The car's own parts, the opened deck and the cabin are drawn in this order before the world, which then skips the pixels they cover. */
export const CABIN_ORDER = -1;
export const SHELL_ORDER = CABIN_ORDER - 2;

/**
 * Imported bodies are closed by a flat deck at belt height. This plane sits on it and pushes the depth back to the far
 * plane, so the cabin drawn afterwards shows through while the shared body geometry stays untouched.
 */
export function openDeck(y: number, half: number, front: number, rear: number): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'void main() { gl_FragColor = vec4(0.); gl_FragDepth = 1.; }',
    colorWrite: false, side: THREE.DoubleSide, depthFunc: THREE.AlwaysDepth,
  });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, front - rear).rotateX(-Math.PI / 2).translate(0, y, (front + rear) / 2), material);
  plane.renderOrder = CABIN_ORDER - 1;
  return plane;
}

export function solid(bin: PartBin, material: THREE.Material): THREE.Mesh {
  return makeMesh(paintDepth(bin.build()), material, false, true);
}
