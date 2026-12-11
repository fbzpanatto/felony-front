import * as THREE from 'three';
import { VehicleType } from '../../../models/types';
import { MergeEntry } from '../../../models/utils';
import type { CabinSpec } from './primitives';
import { VehiclePrimitives } from './primitives';

export class CabinParts extends VehiclePrimitives {
  protected quadPane(
    list: MergeEntry[],
    color: number,
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    thickness: number = 0.015
  ) {
    const v0 = new THREE.Vector3(...p0);
    const v1 = new THREE.Vector3(...p1);
    const v2 = new THREE.Vector3(...p2);
    const v3 = new THREE.Vector3(...p3);

    const e1 = new THREE.Vector3().subVectors(v1, v0);
    const e2 = new THREE.Vector3().subVectors(v3, v0);
    const normal = new THREE.Vector3().crossVectors(e1, e2).normalize();
    const offset = normal.clone().multiplyScalar(-thickness);

    const i0 = v0.clone().add(offset);
    const i1 = v1.clone().add(offset);
    const i2 = v2.clone().add(offset);
    const i3 = v3.clone().add(offset);

    const positions = new Float32Array([
      // Front face
      v0.x, v0.y, v0.z,  v1.x, v1.y, v1.z,  v2.x, v2.y, v2.z,
      v0.x, v0.y, v0.z,  v2.x, v2.y, v2.z,  v3.x, v3.y, v3.z,
      // Back face
      i3.x, i3.y, i3.z,  i2.x, i2.y, i2.z,  i1.x, i1.y, i1.z,
      i3.x, i3.y, i3.z,  i1.x, i1.y, i1.z,  i0.x, i0.y, i0.z,
      // Bottom edge
      i0.x, i0.y, i0.z,  i1.x, i1.y, i1.z,  v1.x, v1.y, v1.z,
      i0.x, i0.y, i0.z,  v1.x, v1.y, v1.z,  v0.x, v0.y, v0.z,
      // Right edge
      i1.x, i1.y, i1.z,  i2.x, i2.y, i2.z,  v2.x, v2.y, v2.z,
      i1.x, i1.y, i1.z,  v2.x, v2.y, v2.z,  v1.x, v1.y, v1.z,
      // Top edge
      i2.x, i2.y, i2.z,  i3.x, i3.y, i3.z,  v3.x, v3.y, v3.z,
      i2.x, i2.y, i2.z,  v3.x, v3.y, v3.z,  v2.x, v2.y, v2.z,
      // Left edge
      i3.x, i3.y, i3.z,  i0.x, i0.y, i0.z,  v0.x, v0.y, v0.z,
      i3.x, i3.y, i3.z,  v0.x, v0.y, v0.z,  v3.x, v3.y, v3.z,
    ]);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.computeVertexNormals();

    const m = this.allocM();
    m.identity();
    list.push({ geo, matrix: m, color });
  }

  protected addWindshield(
    g: MergeEntry[],
    color: number,
    y_bot: number,
    y_top: number,
    z_bot: number,
    z_top: number,
    w_bot: number,
    w_top: number,
    thickness: number = 0.015
  ) {
    this.quadPane(
      g, color,
      [-w_bot / 2, y_bot, z_bot],
      [+w_bot / 2, y_bot, z_bot],
      [+w_top / 2, y_top, z_top],
      [-w_top / 2, y_top, z_top],
      thickness
    );
  }

  protected addRearWindow(
    g: MergeEntry[],
    color: number,
    y_bot: number,
    y_top: number,
    z_bot: number,
    z_top: number,
    w_bot: number,
    w_top: number,
    thickness: number = 0.015
  ) {
    this.quadPane(
      g, color,
      [-w_bot / 2, y_bot, z_bot],
      [+w_bot / 2, y_bot, z_bot],
      [+w_top / 2, y_top, z_top],
      [-w_top / 2, y_top, z_top],
      thickness
    );
  }

  protected addSideWindow(
    g: MergeEntry[],
    color: number,
    side: -1 | 1,
    y_bot: number,
    y_top: number,
    z_front_bot: number,
    z_front_top: number,
    z_rear_top: number,
    z_rear_bot: number,
    w_bot: number,
    w_top: number,
    w_bot_rear?: number,
    y_bot_rear?: number,
    thickness: number = 0.015
  ) {
    const wbr = w_bot_rear ?? w_bot;
    const ybr = y_bot_rear ?? y_bot;
    if (side === -1) {
      this.quadPane(
        g, color,
        [-wbr / 2, ybr, z_rear_bot],
        [-w_bot / 2, y_bot, z_front_bot],
        [-w_top / 2, y_top, z_front_top],
        [-w_top / 2, y_top, z_rear_top],
        thickness
      );
    } else {
      this.quadPane(
        g, color,
        [+w_bot / 2, y_bot, z_front_bot],
        [+wbr / 2, ybr, z_rear_bot],
        [+w_top / 2, y_top, z_rear_top],
        [+w_top / 2, y_top, z_front_top],
        thickness
      );
    }
  }

  protected addGreenhouseGlass(
    g: MergeEntry[],
    color: number,
    y_bot: number,
    y_top: number,
    z_front_bot: number,
    z_front_top: number,
    z_rear_top: number,
    z_rear_bot: number,
    w_bot: number,
    w_top: number,
    w_bot_rear?: number,
    y_bot_rear?: number,
    thickness: number = 0.015
  ) {
    const wbr = w_bot_rear ?? w_bot;
    const ybr = y_bot_rear ?? y_bot;

    this.addWindshield(g, color, y_bot, y_top, z_front_bot, z_front_top, w_bot, w_top, thickness);
    this.addRearWindow(g, color, ybr, y_top, z_rear_bot, z_rear_top, wbr, w_top, thickness);
    this.addSideWindow(g, color, -1, y_bot, y_top, z_front_bot, z_front_top, z_rear_top, z_rear_bot, w_bot, w_top, wbr, ybr, thickness);
    this.addSideWindow(g, color, 1, y_bot, y_top, z_front_bot, z_front_top, z_rear_top, z_rear_bot, w_bot, w_top, wbr, ybr, thickness);
  }

  protected addPillarBeam(
    g: MergeEntry[],
    color: number,
    p1: [number, number, number],
    p2: [number, number, number],
    width: number = 0.045,
    thickness: number = 0.045
  ) {
    const v1 = new THREE.Vector3(...p1);
    const v2 = new THREE.Vector3(...p2);
    const dir = new THREE.Vector3().subVectors(v2, v1);
    const len = dir.length();
    if (len < 0.001) return;

    const dirNorm = dir.clone().normalize();
    const inset = thickness * 0.5;
    const v1_in = v1.clone().addScaledVector(dirNorm, inset);
    const v2_in = v2.clone().addScaledVector(dirNorm, -inset - 0.015);
    const effDir = new THREE.Vector3().subVectors(v2_in, v1_in);
    const effLen = effDir.length();
    if (effLen < 0.001) return;

    const mid = new THREE.Vector3().addVectors(v1_in, v2_in).multiplyScalar(0.5);
    const quat = new THREE.Quaternion();
    quat.setFromUnitVectors(new THREE.Vector3(0, 1, 0), effDir.normalize());

    const geo = new THREE.BoxGeometry(width, effLen, thickness);
    const m = this.allocM();
    m.compose(mid, quat, this.allocV(1, 1, 1));
    g.push({ geo, matrix: m, color });
  }

  protected addCabinFrame(
    g: MergeEntry[],
    color: number,
    darkTrim: number,
    spec: CabinSpec,
    roofThickness: number = 0.04
  ) {
    const { y_bot, y_top, z_front_bot, z_front_top, z_rear_top, z_rear_bot, w_bot, w_top } = spec;

    // 1. Roof Plate (Teto da lataria) - Coobre perfeitamente o topo das colunas
    const roofLen = z_front_top - z_rear_top;
    const roofZ = (z_front_top + z_rear_top) / 2;
    if (roofLen > 0.01) {
      this.rbox(g, color, 0, y_top + roofThickness / 2, roofZ, w_top + 0.02, roofThickness, roofLen + 0.02, 0.02);
    }

    // 2. Roof Side Frame Rails (Vigas longitudinais no topo das colunas unindo A, B e C)
    if (roofLen > 0.01) {
      for (let s = -1; s <= 1; s += 2) {
        this.addPillarBeam(
          g, color,
          [s * (w_top / 2), y_top - 0.005, z_front_top],
          [s * (w_top / 2), y_top - 0.005, z_rear_top],
          0.045, 0.045
        );
      }
    }

    // 3. A-Pillars (Colunas A dianteiras alinhadas perfeitamente ao para-brisa)
    for (let s = -1; s <= 1; s += 2) {
      this.addPillarBeam(
        g, color,
        [s * (w_bot / 2), y_bot, z_front_bot],
        [s * (w_top / 2), y_top - 0.005, z_front_top],
        0.05, 0.05
      );
    }

    // 4. C-Pillars (Colunas C traseiras encorpadas formando o painel lateral da cabine)
    if (Math.abs(z_rear_top - z_rear_bot) > 0.01 || Math.abs(y_top - y_bot) > 0.01) {
      const wbr = spec.w_bot_rear ?? w_bot;
      const ybr = spec.y_bot_rear ?? y_bot;
      for (let s = -1; s <= 1; s += 2) {
        this.addPillarBeam(
          g, color,
          [s * (wbr / 2), ybr, z_rear_bot],
          [s * (w_top / 2), y_top - 0.005, z_rear_top],
          0.10, 0.05
        );
      }
    }

    // 5. B-Pillars (Colunas B centrais escurecidas)
    const z_mid = (z_front_top + z_rear_top) / 2;
    for (let s = -1; s <= 1; s += 2) {
      this.addPillarBeam(
        g, darkTrim,
        [s * (w_bot / 2), y_bot, z_mid],
        [s * (w_top / 2), y_top - 0.005, z_mid],
        0.035, 0.035
      );
    }

    // 6. Windshield Wiper Blades 3D at cowl (Z = z_front_bot, Y = y_bot)
    const CHROME = 0xc3ccdf;
    for (let s = -1; s <= 1; s += 2) {
      this.tiltBox(
        g, darkTrim,
        s * (w_bot * 0.22), y_bot + 0.015, z_front_bot + 0.01,
        w_bot * 0.36, 0.02, 0.02,
        -0.08, 0, s * 0.05
      );
      this.disc(g, CHROME, s * (w_bot * 0.36), y_bot + 0.01, z_front_bot + 0.015, 0.03, 0.02);
    }

    // 7. Aerodynamic Side Mirrors (Retrovisores bi-color no canto da janela dianteira)
    for (let s = -1; s <= 1; s += 2) {
      const mirrorX = s * (w_bot / 2 + 0.05);
      const mirrorY = y_bot + 0.04;
      const mirrorZ = z_front_bot - 0.02;
      this.box(g, darkTrim, mirrorX, mirrorY, mirrorZ, 0.10, 0.08, 0.08);
      this.box(g, CHROME, s * (w_bot / 2 + 0.06), mirrorY, mirrorZ + 0.01, 0.015, 0.065, 0.06);
    }
  }

  protected getCabinSpec(type: VehicleType, ground: number, L: number, W: number, H: number): CabinSpec {
    switch (type) {
      case 'bavarian': {
        const bG = ground - 0.08;
        return {
          y_bot: bG + H * 0.52, y_top: bG + H * 0.82,
          z_front_bot: L * 0.22, z_front_top: L * 0.10,
          z_rear_top: -L * 0.30, z_rear_bot: -L * 0.40,
          w_bot: W * 0.78, w_top: W * 0.68
        };
      }
      case 'kansainx': {
        return {
          y_bot: ground + H * 0.50, y_top: ground + H * 0.78,
          z_front_bot: L * 0.30, z_front_top: L * 0.20,
          z_rear_top: -L * 0.12, z_rear_bot: -L * 0.25,
          w_bot: W * 0.72, w_top: W * 0.60
        };
      }
      case 'apex': {
        return {
          y_bot: ground + H * 0.46, y_top: ground + H * 0.78,
          z_front_bot: L * 0.24, z_front_top: L * 0.08,
          z_rear_top: -L * 0.28, z_rear_bot: -L * 0.38,
          w_bot: W * 0.76, w_top: W * 0.64
        };
      }
      case 'kanjo':
      case 'hatch': {
        return {
          y_bot: ground + H * 0.40, y_top: ground + H * 0.74,
          z_front_bot: L * 0.22, z_front_top: L * 0.10,
          z_rear_top: -L * 0.36, z_rear_bot: -L * 0.40,
          w_bot: W * 0.82, w_top: W * 0.74
        };
      }
      case 'fuoco':
      case 'ronin': {
        return {
          y_bot: ground + H * 0.37, y_top: ground + H * 0.71,
          z_front_bot: L * 0.15, z_front_top: L * 0.03,
          z_rear_top: -L * 0.17, z_rear_bot: -L * 0.32,
          w_bot: W * 0.78, w_top: W * 0.68
        };
      }
      case 'sedan': {
        return {
          y_bot: ground + H * 0.445, y_top: ground + H * 0.88,
          z_front_bot: L * 0.175, z_front_top: L * 0.038,
          z_rear_top: -L * 0.22, z_rear_bot: -L * 0.375,
          w_bot: W * 0.72, w_top: W * 0.67,
          w_bot_rear: W * 0.71, y_bot_rear: ground + H * 0.445
        };
      }
      case 'shogun':
      case 'taxi': {
        return {
          y_bot: ground + H * 0.34, y_top: ground + H * 0.66,
          z_front_bot: L * 0.18, z_front_top: L * 0.04,
          z_rear_top: -L * 0.22, z_rear_bot: -L * 0.36,
          w_bot: W * 0.78, w_top: W * 0.66
        };
      }
      case 'charger69':
      case 'muscle': {
        return {
          y_bot: ground + H * 0.35, y_top: ground + H * 0.62,
          z_front_bot: L * 0.16, z_front_top: L * 0.02,
          z_rear_top: -L * 0.28, z_rear_bot: -L * 0.40,
          w_bot: W * 0.78, w_top: W * 0.68
        };
      }
      case 'tofu86':
      case 'kaido': {
        return {
          y_bot: ground + H * 0.38, y_top: ground + H * 0.74,
          z_front_bot: L * 0.24, z_front_top: L * 0.10,
          z_rear_top: -L * 0.26, z_rear_bot: -L * 0.38,
          w_bot: W * 0.78, w_top: W * 0.66
        };
      }
      case 'countach':
      case 'dmc':
      case 'esprit': {
        return {
          y_bot: ground + H * 0.38, y_top: ground + H * 0.62,
          z_front_bot: L * 0.20, z_front_top: L * 0.04,
          z_rear_top: -L * 0.16, z_rear_bot: -L * 0.28,
          w_bot: W * 0.76, w_top: W * 0.62
        };
      }
      case 'pickup': {
        return {
          y_bot: ground + H * 0.38, y_top: ground + H * 0.70,
          z_front_bot: L * 0.22, z_front_top: L * 0.10,
          z_rear_top: -L * 0.08, z_rear_bot: -L * 0.08,
          w_bot: W * 0.80, w_top: W * 0.72
        };
      }
      case 'interceptor': {
        return {
          y_bot: ground + H * 0.40, y_top: ground + H * 0.72,
          z_front_bot: L * 0.20, z_front_top: L * 0.06,
          z_rear_top: -L * 0.30, z_rear_bot: -L * 0.38,
          w_bot: W * 0.80, w_top: W * 0.70
        };
      }
      case 'van':
      case 'swat':
      case 'truck': {
        const truckL = Math.max(L, 11.50);
        const truckH = Math.max(H, 3.60);
        return {
          y_bot: ground + truckH * 0.44, y_top: ground + truckH * 0.85,
          z_front_bot: truckL * 0.49, z_front_top: truckL * 0.38,
          z_rear_top: truckL * 0.25, z_rear_bot: truckL * 0.25,
          w_bot: W * 0.84, w_top: W * 0.80
        };
      }
      case 'bus': {
        const bg = 0.58 + 0.16;
        return {
          y_bot: bg + H * 0.36, y_top: bg + H * 0.72,
          z_front_bot: L * 0.46, z_front_top: L * 0.44,
          z_rear_top: -L * 0.44, z_rear_bot: -L * 0.46,
          w_bot: W * 0.90, w_top: W * 0.86
        };
      }
      default: {
        return {
          y_bot: ground + H * 0.38, y_top: ground + H * 0.72,
          z_front_bot: L * 0.20, z_front_top: L * 0.06,
          z_rear_top: -L * 0.20, z_rear_bot: -L * 0.36,
          w_bot: W * 0.80, w_top: W * 0.70
        };
      }
    }
  }

  protected wheelArchFlare(
    list: MergeEntry[],
    color: number,
    x: number,
    y: number,
    z: number,
    radius: number,
    width: number = 0.06
  ) {
    const geo = new THREE.TorusGeometry(radius, 0.04, 8, 16, Math.PI);
    geo.rotateY(Math.PI / 2);
    const m = this.allocM();
    m.compose(this.allocV(x, y, z), this.allocQ(this._axisY, 0), this.allocV(width, 1, 1));
    list.push({ geo, matrix: m, color });
  }
}
