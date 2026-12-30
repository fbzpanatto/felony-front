import * as T from 'three';
import { clamp } from '../../models/utils';
import type { Vehicle } from '../../models/vehicle';
import { wheelShow } from '../../models/wheel-turn';
import { renderOrigin } from './render-origin';
import { RIM_RATIO, WHEEL_MATERIALS } from '../vehicles/stylized/kaido/glb-wheel';

const DISCS = 4;
/** Turning speed where the spokes start to smear and where they are gone, rad/s. */
const SMEAR = [30, 170] as const;
const HUB = .2, EDGE = .93;
const PLAIN = new T.Color(0xaeb4bb);

interface Face { readonly x: number; readonly rim: number; readonly spokes: number }

const faces = new WeakMap<T.BufferGeometry, Face>();

/** Outer face of the spokes, measured on the wheel itself, since every rim has its own depth. */
function faceOf(geometry: T.BufferGeometry): Face | undefined {
  let face = faces.get(geometry);
  if (face) return face;
  const at = geometry.getAttribute('position') as T.BufferAttribute | undefined, rim: number = geometry.userData['rim'] ?? RIM_RATIO;
  // A model still on its way has empty wheels.
  if (!at) return undefined;
  let x = 0;
  for (let i = 0; i < at.count; i++) {
    if (Math.hypot(at.getY(i), at.getZ(i)) < .87 * rim) x = Math.max(x, Math.abs(at.getX(i)));
  }
  faces.set(geometry, face = { x: x + .015, rim, spokes: geometry.userData['spokes'] ?? 5 });
  return face;
}

type Car = Pick<Vehicle, 'wheels' | 'frontWheelPivots' | 'wheelTurn' | 'mesh'>;

/** Smears the spokes of the driven car into a disc as they turn faster, so the wheel that spins more also looks faster. */
export class WheelBlur {
  private readonly turn = new T.InstancedBufferAttribute(new Float32Array(DISCS * 3), 3).setUsage(T.DynamicDrawUsage);
  private readonly place = new T.Matrix4();
  private readonly size = new T.Vector3();
  readonly mesh: T.InstancedMesh<T.RingGeometry, T.MeshStandardMaterial>;

  constructor() {
    const geometry = new T.RingGeometry(HUB, EDGE, 48, 1), material = WHEEL_MATERIALS[1].clone();
    geometry.setAttribute('turn', this.turn);
    // Writes depth, or the ink of the hidden spokes is drawn over the smear.
    Object.assign(material, {
      name: 'Raios borrados', transparent: true, side: T.FrontSide,
      blending: T.CustomBlending, blendSrc: T.SrcAlphaFactor, blendDst: T.OneMinusSrcAlphaFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor,
    });
    material.onBeforeCompile = shader => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 turn;\nvarying vec3 vTurn;\nvarying vec2 vSpot;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTurn = turn;\nvSpot = position.xy;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vTurn;\nvarying vec2 vSpot;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          float smear = vTurn.x, r = length(vSpot), around = atan(vSpot.y, vSpot.x);
          if (smear < .06) discard;
          // The disc turns with the wheel: undoing its angle leaves the glint where the light is.
          float still = around + vTurn.y;
          float spokes = .5 + .5 * cos((around - 1.5708) * vTurn.z);
          float cover = mix(.72, .4, smoothstep(${HUB}, ${EDGE}, r));
          cover *= mix(.45 + 1.1 * spokes, 1., smoothstep(.25, .85, smear));
          float ring = .5 + .5 * sin(r * 58. + 2.6 * sin(r * 19.));
          // One soft band of light: two of them read as spokes that stand still.
          float glint = pow(abs(cos(still - .9)), 5.);
          float lap = fract(around / 6.2832 + .37 * floor(r * 9.));
          float streak = smoothstep(.1, .75, lap) * smoothstep(1., .9, lap) * smoothstep(.55, .95, sin(r * 56.5)) * smoothstep(.55, 1., smear);
          diffuseColor.rgb *= cover * (.7 + .34 * ring) + .2 * glint * (.5 + .5 * ring) * smear + .62 * streak;
          diffuseColor.a = smoothstep(.06, .7, smear) * smoothstep(${EDGE}, ${EDGE - .05}, r);`);
    };
    this.mesh = new T.InstancedMesh(geometry, material, DISCS);
    this.mesh.name = 'Raios borrados';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.visible = false;
  }

  /** Call once the car has its place for this frame. */
  update(scene: T.Object3D, car: Car | null): void {
    this.mesh.visible = false;
    if (!car?.mesh.visible || !wheelShow.on || wheelShow.blur <= 0) return;
    let count = 0, most = 0;
    for (const wheel of car.wheels) {
      const face = faceOf(wheel.geometry);
      if (!face) continue;
      const front = car.frontWheelPivots.some(pivot => pivot === wheel.parent), rate = Math.abs(front ? car.wheelTurn.front : car.wheelTurn.rear);
      const smear = clamp(wheelShow.blur * T.MathUtils.smoothstep(rate, ...SMEAR), 0, 1), { x, rim, spokes } = face;
      most = Math.max(most, smear);
      wheel.updateWorldMatrix(true, false);
      const across = front ? wheel.parent!.position.x : wheel.position.x;
      // A motorcycle wheel sits in the middle and shows both faces.
      for (const side of Math.abs(across) < .12 ? [-1, 1] : [Math.sign(across)]) {
        if (count >= DISCS) break;
        this.place.makeRotationY(side * Math.PI / 2).scale(this.size.set(rim, rim, 1)).setPosition(side * x, 0, 0);
        this.mesh.setMatrixAt(count, this.place.premultiply(wheel.matrixWorld));
        this.turn.setXYZ(count++, smear, side * wheel.rotation.x, spokes);
      }
    }
    if (most < .06) return;
    const { material } = car.wheels[0];
    this.mesh.material.color.copy(Array.isArray(material) ? (material[1] as T.MeshStandardMaterial).color : PLAIN);
    this.mesh.count = count;
    this.mesh.instanceMatrix.needsUpdate = this.turn.needsUpdate = true;
    if (this.mesh.parent !== scene) scene.add(this.mesh);
    // The wheels already stand where the shifted scene put them.
    this.mesh.position.set(renderOrigin.x, 0, renderOrigin.z);
    this.mesh.visible = true;
  }
}
