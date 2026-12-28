import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bindSceneInk } from '../../graphics/anime-light';
import { panelTag } from '../../graphics/pixel-coat';
import { dropDegenerate, loftSurface, makeMesh, roundCorners } from '../stylized/kit';
import type { Pt, Pt3 } from '../stylized/types';
import type { DashReadings } from '../../powertrain.service';
import { brushTile } from './cabin-paint';
import type { Mirror } from './mirror';

/** What the car is doing, for the parts of the cabin that move. */
export interface CabinFrame extends DashReadings {
  readonly dt: number;
  /** Road wheels, positive to the left (rad). */
  readonly steer: number;
  readonly kmh: number;
  readonly rpm: number;
  readonly redline: number;
  /** As the gearbox counts: -1 reverse, 0 first; undefined when the car has no gearbox to show. */
  readonly gear?: number;
  /** Push felt by loose things, to the left and to the nose (m/s²). */
  readonly side: number;
  readonly push: number;
  /** 0 by day, 1 at night. */
  readonly night: number;
}

/** Built in the car's own space at rest: x to the driver's left, y up from the road, z to the nose. */
export interface Cabin {
  readonly root: THREE.Group;
  /** The parts no mirror shows. They stay out of its picture, which would submit all of them again. */
  readonly front: THREE.Object3D;
  readonly eye: THREE.Vector3;
  readonly mirrors: readonly Mirror[];
  /** Repaints the parts that share the body colour. */
  dress(color: number): void;
  update(frame: CabinFrame): void;
}

/** The roof as the sun meets it: height, front edge, rear edge and half width (m). */
export type RoofPlate = readonly [number, number, number, number];

const CREASE = 0.7;
const SHADOW_CLEARANCE = 6;

/** Vertex step for a lit part of the cabin: the shadow lookup starts above the car, past its own hull. */
export const clearOwnShadow = (vertexShader: string): string => vertexShader.replace('#include <shadowmap_vertex>', `
  #include <shadowmap_vertex>
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    mat4 sunMap = directionalShadowMatrix[0];
    vDirectionalShadowCoord[0].z -= ${SHADOW_CLEARANCE}. * length(vec3(sunMap[0].z, sunMap[1].z, sunMap[2].z));
  #endif
`);

/** A rectangle of the painted sheet in pixels: x, y, width, height. */
export type Rect = readonly [number, number, number, number];

/** Size of the painted sheet. Its last pixels stay white for the parts that only take a colour. */
export const SHEET = [2048, 1024] as const;
const WHITE: Rect = [SHEET[0] - 6, SHEET[1] - 6, 0, 0];

/** Collects the solid parts of a cabin into one mesh that shares one painted sheet. */
export class CabinBin {
  private readonly parts: THREE.BufferGeometry[] = [];

  add(source: THREE.BufferGeometry, color: number): void {
    this.put(source, WHITE, new THREE.Color(color));
  }

  /** `source` carries u and v from 0 to 1, with v running down the picture. */
  paint(source: THREE.BufferGeometry, rect: Rect): void {
    this.put(source, rect, new THREE.Color(1, 1, 1));
  }

  build(): THREE.BufferGeometry {
    return dropDegenerate(mergeGeometries(this.parts, false));
  }

  private put(source: THREE.BufferGeometry, [x, y, w, h]: Rect, { r, g, b }: THREE.Color): void {
    const geo = source.index ? source.toNonIndexed() : source;
    const uv = geo.getAttribute('uv'), count = geo.getAttribute('position').count;
    const place = new Float32Array(count * 2), color = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      place[i * 2] = (x + (uv ? uv.getX(i) : 0) * w) / SHEET[0];
      place[i * 2 + 1] = 1 - (y + (uv ? uv.getY(i) : 0) * h) / SHEET[1];
      color.set([r, g, b], i * 3);
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(place, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(color, 3));
    this.parts.push(geo);
  }
}

export const cabinView = { value: new THREE.Matrix4() };

/** Lamps outside the car that shine in through the glass: place in the cabin with the reach in w, and colour. */
export const LAMPS = 4;
export const cabinLamps = {
  count: { value: 0 },
  at: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4()) },
  tint: { value: Array.from({ length: LAMPS }, () => new THREE.Color()) },
};

export function creased(geo: THREE.BufferGeometry, angle = CREASE): THREE.BufferGeometry {
  geo.deleteAttribute('normal');
  return toCreasedNormals(geo, angle);
}

/** `at(u, v)` with u and v from 0 to 1. */
export function sheet(cols: number, rows: number, at: (u: number, v: number) => Pt3): THREE.BufferGeometry {
  const geo = loftSurface(Array.from({ length: rows + 1 }, (_, j) =>
    Array.from({ length: cols + 1 }, (_, i) => at(i / cols, j / rows))));
  const uv = Array.from({ length: (rows + 1) * (cols + 1) }, (_, k) => [k % (cols + 1) / cols, Math.floor(k / (cols + 1)) / rows]);
  return geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv.flat(), 2));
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

/** Drops the faces turned away from +z, on parts that lean on another one or face the driver. */
export function openBack(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const geo = source.index ? source.toNonIndexed() : source, pos = geo.getAttribute('position');
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), index: number[] = [];
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1).sub(a);
    c.fromBufferAttribute(pos, i + 2).sub(a);
    if (b.cross(c).normalize().z > -0.5) index.push(i, i + 1, i + 2);
  }
  return geo.setIndex(index).toNonIndexed();
}

/** Triangles that meet share their corners, so each corner is worked out once. The one from Three takes a tenth of a second here. */
export function shareCorners(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const attributes = Object.entries(geo.attributes) as [string, THREE.BufferAttribute][];
  const count = attributes[0][1].count, width = attributes.reduce((sum, [, { itemSize }]) => sum + itemSize, 0);
  const keys = new Int32Array(count * width), index = new Uint32Array(count), kept: number[] = [];
  let column = 0;
  for (const [, { array, itemSize }] of attributes) {
    for (let i = 0; i < count; i++) for (let k = 0; k < itemSize; k++) keys[i * width + column + k] = Math.round(array[i * itemSize + k] * 1e5);
    column += itemSize;
  }
  const slots = new Int32Array(2 ** Math.ceil(Math.log2(count * 2))).fill(-1), mask = slots.length - 1;
  const same = (a: number, b: number): boolean => {
    for (let k = 0; k < width; k++) if (keys[a * width + k] !== keys[b * width + k]) return false;
    return true;
  };
  for (let i = 0; i < count; i++) {
    let hash = 0;
    for (let k = 0; k < width; k++) hash = Math.imul(hash ^ keys[i * width + k], 0x9e3779b1) ^ hash >>> 15;
    let slot = hash & mask;
    while (slots[slot] >= 0 && !same(kept[slots[slot]], i)) slot = slot + 1 & mask;
    if (slots[slot] < 0) slots[slot] = kept.push(i) - 1;
    index[i] = slots[slot];
  }
  const shared = new THREE.BufferGeometry();
  for (const [name, { array, itemSize }] of attributes) {
    const values = new Float32Array(kept.length * itemSize);
    kept.forEach((from, to) => { for (let k = 0; k < itemSize; k++) values[to * itemSize + k] = array[from * itemSize + k]; });
    shared.setAttribute(name, new THREE.BufferAttribute(values, itemSize));
  }
  return shared.setIndex(new THREE.BufferAttribute(kept.length > 65535 ? index : new Uint16Array(index), 1));
}

/** A pad with rounded corners and edges, centred at the origin and facing +z. Its back is open. */
export function pad(w: number, h: number, depth: number, corner: number, bevel = 0.004): THREE.BufferGeometry {
  const x = w / 2 - bevel, y = h / 2 - bevel, small = Math.min(w, h) < 0.05;
  const outline: Pt[] = roundCorners([[-x, -y], [x, -y], [x, y], [-x, y]], corner, small ? 2 : 4);
  const shape = new THREE.Shape(outline.map(([a, b]) => new THREE.Vector2(a, b)));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: depth - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: small ? 1 : 2, curveSegments: 1,
  });
  return openBack(creased(geo.translate(0, 0, bevel - depth / 2)));
}

export function knob(radius: number, depth: number, sides = 16): THREE.BufferGeometry {
  return openBack(creased(new THREE.CylinderGeometry(radius * 0.86, radius, depth, sides).rotateX(Math.PI / 2)));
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
    const well = THREE.MathUtils.lerp(0.62, 1, THREE.MathUtils.smoothstep(y, 0.38, 0.88));
    const shade = well * (0.86 + 0.14 * Math.abs(nor.getY(i)));
    color.setXYZ(i, color.getX(i) * shade, color.getY(i) * shade, color.getZ(i) * shade);
  }
  return geo;
}

/**
 * Light comes in through the glass only: each fragment looks back at the sun and at the lamps outside, past the roof,
 * the pillars and the belt line, so the patches slide over the dash as the car turns and as the lamps go by.
 * The shadow lookup starts above the car, so its own hull does not darken the cabin while trees and buildings still do.
 * Brush strokes ride on each part, tight bends catch a painted light, and the alpha tag asks the anime pass for car ink.
 */
export function cabinMaterial([height, front, rear, half]: RoofPlate, sheetMap: THREE.Texture): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({
    map: sheetMap, vertexColors: true, side: THREE.DoubleSide,
    stencilWrite: true, stencilRef: CABIN_MARK, stencilZPass: THREE.ReplaceStencilOp,
  });
  material.name = 'cabin';
  const limit = (at: number): string => `${(at - 0.02).toFixed(3)}, ${(at + 0.02).toFixed(3)}`;
  material.onBeforeCompile = shader => {
    shader.uniforms['cabinView'] = cabinView;
    shader.uniforms['brushMap'] = { value: brushTile() };
    shader.uniforms['lampCount'] = cabinLamps.count;
    shader.uniforms['lampAt'] = cabinLamps.at;
    shader.uniforms['lampTint'] = cabinLamps.tint;
    shader.vertexShader = 'varying vec3 vSpot;\n' + clearOwnShadow(shader.vertexShader)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vSpot = transformed;');
    shader.fragmentShader = `
      uniform mat4 cabinView; uniform sampler2D brushMap; varying vec3 vSpot;
      uniform int lampCount; uniform vec4 lampAt[${LAMPS}]; uniform vec3 lampTint[${LAMPS}];
      // Share of the light that finds a window on its way in along \`ray\`.
      float throughGlass(vec3 from, vec3 ray, float ragged) {
        vec3 wall = (sign(ray) * vec3(.74, 0., 1.17) + vec3(0., 0., -.31) - from) / (ray + vec3(1e-5));
        float over = ray.y > .001 ? (${height.toFixed(3)} - from.y) / ray.y : 1e3;
        float side = max(wall.x, 0.), end = max(wall.z, 0.);
        float reach = min(over, min(side, end));
        vec3 way = from + ray * reach + ragged;
        float roof = step(over, reach) * smoothstep(${limit(rear)}, way.z) * (1. - smoothstep(${limit(front)}, way.z)) * (1. - smoothstep(${limit(half)}, abs(way.x)));
        float belt = smoothstep(.945, .985, way.y);
        float post = step(side, reach) * (1. - smoothstep(.05, .075, abs(way.z + .66)));
        // Windscreen pillar on the side the light comes from, then the mirror.
        float s = ray.x < 0. ? -1. : 1.;
        vec3 foot = vec3(.715, .96, .6) - vec3(from.x * s, from.yz), beam = vec3(ray.x * s, ray.yz), across = cross(beam, vec3(-.27, .545, -.795));
        float pillar = (1. - smoothstep(.034, .05, abs(dot(foot, across)) / length(across))) * step(0., dot(cross(foot, vec3(-.27, .545, -.795)), across));
        vec3 glass = vec3(0., 1.272, .12) - from;
        float away = max(0., dot(glass, ray));
        vec3 miss = (glass - ray * away) * vec3(1., 2.6, 2.6);
        float mirror = 1. - smoothstep(.11, .14, length(miss));
        return (1. - roof) * belt * (1. - post) * (1. - pillar) * (1. - mirror);
      }
    ` + shader.fragmentShader
      .replace('#include <color_fragment>', `
      #include <color_fragment>
      vec2 dab = vec2(vSpot.x + vSpot.z * .7, vSpot.y + vSpot.z * .35 - vSpot.x * .2);
      float brush = texture2D(brushMap, dab * 1.7).r + .6 * texture2D(brushMap, dab * 5.3 + .37).r - .8;
      diffuseColor.rgb *= 1. + .8 * brush;
    `)
      .replace('#include <lights_fragment_end>', `
      vec3 seat = (cabinView * vec4(-vViewPosition, 1.)).xyz;
      #if NUM_DIR_LIGHTS > 0
        // Not the sun: the approved cabin was tuned against this fixed direction.
        float faced = dot(geometryNormal, normalize((viewMatrix * vec4(70., 60., 60., 0.)).xyz));
        if (faced > 0.) {
          // A high sun would only light the sills, so it is lowered until its patches reach the dash.
          vec3 toSun = mat3(cabinView) * directionalLights[0].direction;
          toSun.y = min(toSun.y, .75 * length(toSun.xz) + .12);
          reflectedLight.directDiffuse = reflectedLight.directDiffuse * 2.4 * throughGlass(seat, normalize(toSun), brush * .1);
        }
      #endif
      #include <lights_fragment_end>
      // Daylight bounced off the road and the seats, and a painted pool of sky under the windscreen.
      float up = dot(normal, (viewMatrix * vec4(0., 1., 0., 0.)).xyz);
      float pool = smoothstep(.36, .44, seat.z + brush * .5) * smoothstep(.55, .8, up);
      reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(.25, .245, .235) * (.8 + .3 * up + 1.1 * pool) * (1. - .93 * inkNight);
      for (int i = 0; i < ${LAMPS}; i++) {
        if (i >= lampCount) break;
        vec3 away = lampAt[i].xyz - seat;
        float gap = length(away);
        vec3 ray = away / gap;
        float facing = .06 + .94 * max(0., dot(normal, ray * mat3(cabinView)));
        reflectedLight.indirectDiffuse += diffuseColor.rgb * lampTint[i] * facing * throughGlass(seat, ray, brush * .06) * max(0., 1. - gap / lampAt[i].w);
      }
    `)
      .replace('#include <opaque_fragment>', `
      vec3 stepX = dFdx(vViewPosition), stepY = dFdy(vViewPosition);
      float bend = -(dot(dFdx(normal), stepX) + dot(dFdy(normal), stepY)) / max(1e-9, dot(stepX, stepX) + dot(stepY, stepY));
      float lip = smoothstep(60., 170., bend) * (.35 + .65 * max(0., up));
      outgoingLight += lip * (outgoingLight * 1.5 + vec3(.03, .045, .07) * (1. - .8 * inkNight));
      #include <opaque_fragment>
      if (inkActive) gl_FragColor.a = ${panelTag}.;
    `);
    bindSceneInk(shader);
  };
  material.customProgramCacheKey = () => ['cabin', height, front, rear, half].join(':');
  return material;
}

/** The cabin is drawn first and marks its pixels, then the car's own parts and the world skip what it covers. */
export const CABIN_ORDER = -2;
export const SHELL_ORDER = CABIN_ORDER + 1;
const CABIN_MARK = 1;

/**
 * Keeps a part of the imported body off the pixels of the cabin: its paint is the dearest in the picture, and a flat deck
 * at belt height would hide the floor and the seats. The material changes every frame, so it is set for each draw only.
 * Returns the way back.
 */
export function drawAroundCabin(part: THREE.Mesh): () => void {
  const { renderOrder, onBeforeRender, onAfterRender } = part;
  let write = false, ref = 0, func: THREE.StencilFunc = THREE.AlwaysStencilFunc;
  part.renderOrder = SHELL_ORDER;
  part.onBeforeRender = (...args) => {
    onBeforeRender.apply(part, args);
    const material = args[4];
    ({ stencilWrite: write, stencilRef: ref, stencilFunc: func } = material);
    material.stencilWrite = true;
    material.stencilRef = CABIN_MARK;
    material.stencilFunc = THREE.NotEqualStencilFunc;
  };
  part.onAfterRender = (...args) => {
    const material = args[4];
    material.stencilWrite = write;
    material.stencilRef = ref;
    material.stencilFunc = func;
    onAfterRender.apply(part, args);
  };
  return () => Object.assign(part, { renderOrder, onBeforeRender, onAfterRender });
}

export function solid(bin: CabinBin, material: THREE.Material): THREE.Mesh {
  return makeMesh(shareCorners(paintDepth(bin.build())), material, false, true);
}
