import * as THREE from 'three';
import { VehicleType } from '../../../models/types';
import { MergeEntry } from '../../../models/utils';
import { VehicleOptions } from '../../../models/vehicle';
import { CabinParts } from './cabin';

export class VanPickupProfiles extends CabinParts {
  protected buildVanBodyBezier(
    g: MergeEntry[],
    type: VehicleType,
    bodyColor: number,
    ground: number,
    L: number,
    W: number,
    H: number,
    wy: number,
    wr: number,
    ww: number,
    opt: VehicleOptions
  ) {
    const HEADLIGHT = 0xffffff;
    const TAILLIGHT = 0xff2222;
    const DARKTRIM = 0x111318;
    const CHROME = 0xc3ccdf;

    // 1. Extrude Lower Body Shell (Saia e lataria inferior até a linha de cintura Y = ground + H * 0.44)
    this.extrudeShapeProfile(
      g, bodyColor,
      (s) => {
        // Start at front bottom lip
        s.moveTo(L * 0.49, ground + H * 0.08);

        // 1. Curved front bumper contour up to grille top
        s.quadraticCurveTo(L * 0.505, ground + H * 0.18, L * 0.485, ground + H * 0.30);

        // 2. Sloped curved hood rising smoothly to windshield cowl base
        s.bezierCurveTo(
          L * 0.46, ground + H * 0.38,
          L * 0.40, ground + H * 0.43,
          L * 0.35, ground + H * 0.44
        );

        // 3. Beltline extending horizontally to rear corner
        s.lineTo(-L * 0.44, ground + H * 0.44);

        // 4. Rounded rear lower corner
        s.quadraticCurveTo(-L * 0.48, ground + H * 0.44, -L * 0.48, ground + H * 0.38);

        // 5. Rear vertical tailgate line down to bumper
        s.lineTo(-L * 0.48, ground + H * 0.10);

        // 6. Bottom rear bumper corner
        s.quadraticCurveTo(-L * 0.48, ground + H * 0.06, -L * 0.44, ground + H * 0.06);

        // 7. Floor bottom line back to front
        s.lineTo(L * 0.44, ground + H * 0.06);

        // 8. Front bottom lip corner
        s.quadraticCurveTo(L * 0.49, ground + H * 0.06, L * 0.49, ground + H * 0.08);
      },
      W * 0.94,
      0, 0, 0,
      0.03, 16
    );

    // 2. Extrude High Roof Shell & Aerodynamic Roof Crown (Teto alto sobre os vidros Y = ground + H * 0.84 a 0.96)
    this.extrudeShapeProfile(
      g, bodyColor,
      (s) => {
        // Start at cab windshield header (roof crown edge)
        s.moveTo(L * 0.16, ground + H * 0.84);

        // Aerodynamic cab crown curve rising to high roof top deck
        s.quadraticCurveTo(L * 0.08, ground + H * 0.96, -L * 0.02, ground + H * 0.96);

        // High roof top line extending to rear corner
        s.lineTo(-L * 0.44, ground + H * 0.96);

        // Rounded rear upper corner
        s.quadraticCurveTo(-L * 0.48, ground + H * 0.96, -L * 0.48, ground + H * 0.88);

        // Drop down to window header top line
        s.lineTo(-L * 0.48, ground + H * 0.84);

        // Inner underside of roof cap extending forward
        s.lineTo(-L * 0.44, ground + H * 0.84);
        s.lineTo(L * 0.16, ground + H * 0.84);
      },
      W * 0.84,
      0, 0, 0,
      0.03, 16
    );

    // 3. Front Hood Surface Plate (Cobertura aerodinâmica do capô dianteiro)
    this.extrudeShapeProfile(
      g, bodyColor,
      (s) => {
        s.moveTo(L * 0.48, ground + H * 0.30);
        s.bezierCurveTo(
          L * 0.45, ground + H * 0.38,
          L * 0.40, ground + H * 0.43,
          L * 0.35, ground + H * 0.44
        );
        s.lineTo(L * 0.35, ground + H * 0.42);
        s.lineTo(L * 0.47, ground + H * 0.28);
      },
      W * 0.90,
      0, 0, 0,
      0.02, 12
    );

    // 4. Rear Corner Body Pillars (D-Pillars & rear tailgate frame)
    for (let s = -1; s <= 1; s += 2) {
      this.rbox(
        g, bodyColor,
        s * (W * 0.42), ground + H * 0.64, -L * 0.45,
        W * 0.08, H * 0.40, L * 0.06, 0.02
      );
    }
    // Top rear transom connecting rear D-pillars
    this.rbox(g, bodyColor, 0, ground + H * 0.83, -L * 0.45, W * 0.84, 0.04, L * 0.06, 0.01);

    // 5. Lower Dark Protective Bumper & Side Cladding (Saia e Proteção Lateral)
    this.extrudeShapeProfile(
      g, DARKTRIM,
      (s) => {
        s.moveTo(L * 0.49, ground + H * 0.08);
        s.quadraticCurveTo(L * 0.505, ground + H * 0.18, L * 0.485, ground + H * 0.28);
        s.lineTo(-L * 0.47, ground + H * 0.28);
        s.lineTo(-L * 0.48, ground + H * 0.20);
        s.lineTo(-L * 0.48, ground + H * 0.10);
        s.quadraticCurveTo(-L * 0.48, ground + H * 0.05, -L * 0.44, ground + H * 0.05);
        s.lineTo(L * 0.44, ground + H * 0.05);
        s.quadraticCurveTo(L * 0.49, ground + H * 0.05, L * 0.49, ground + H * 0.08);
      },
      W * 0.98,
      0, 0, 0,
      0.02, 12
    );

    // 6. Cabin Structural Pillars (A, B, C, D Pillars & Roof Framing)
    const pillarColor = type === 'swat' ? 0x111318 : bodyColor;
    this.addCabinFrame(g, pillarColor, DARKTRIM, this.getCabinSpec(type, ground, L, W, H));

    // 7. Front Mercedes-Style Grille & Emblem
    const noseZ = L * 0.49;
    const grilleY = ground + H * 0.32;
    this.box(g, DARKTRIM, 0, grilleY, noseZ, W * 0.72, H * 0.18, 0.05); // Grille mask
    for (let gY = -0.06; gY <= 0.06; gY += 0.06) {
      this.box(g, CHROME, 0, grilleY + gY, noseZ + 0.02, W * 0.68, 0.025, 0.03); // Chrome louvers
    }
    // Mercedes Circular Star Emblem
    this.disc(g, CHROME, 0, grilleY, noseZ + 0.03, 0.08, 0.04);
    this.disc(g, DARKTRIM, 0, grilleY, noseZ + 0.035, 0.06, 0.03);
    for (let a = 0; a < 3; a++) {
      const angle = (a * Math.PI * 2) / 3 - Math.PI / 2;
      this.tiltBox(g, CHROME, Math.cos(angle) * 0.03, grilleY + Math.sin(angle) * 0.03, noseZ + 0.04, 0.015, 0.05, 0.015, 0, 0, angle);
    }
    // License Plate Holder ("Mercedes-Benz")
    this.box(g, 0xffffff, 0, ground + H * 0.15, noseZ + 0.03, W * 0.32, 0.05, 0.02);
    this.box(g, DARKTRIM, 0, ground + H * 0.15, noseZ + 0.025, W * 0.34, 0.06, 0.02);

    // 8. Headlights & Taillights
    for (let s = -1; s <= 1; s += 2) {
      // Slanted modern LED Headlights
      this.tiltBox(g, HEADLIGHT, s * (W * 0.38), grilleY + 0.02, noseZ + 0.01, 0.22, 0.12, 0.04, 0, s * 0.15, s * 0.08);
      this.box(g, 0xffa500, s * (W * 0.46), grilleY + 0.02, noseZ - 0.02, 0.04, 0.08, 0.04); // Indicator
      // Rear vertical Taillights
      this.box(g, TAILLIGHT, s * (W * 0.46), ground + H * 0.54, -L * 0.485, 0.10, H * 0.50, 0.04);
    }

    // 9. Cab Doors & Side Details (Vincos, Frisos, Porta de Correr, Maçanetas, Retrovisores)
    for (let s = -1; s <= 1; s += 2) {
      // Linha de costura da porta do motorista/passageiro (Cab Door Seams)
      this.box(g, DARKTRIM, s * (W * 0.472), ground + H * 0.26, L * 0.12, 0.01, H * 0.34, 0.02); // Rear vertical seam
      this.box(g, DARKTRIM, s * (W * 0.472), ground + H * 0.44, L * 0.23, 0.01, 0.02, L * 0.22); // Beltline seam
      
      // Maçanetas das portas dianteiras
      this.box(g, DARKTRIM, s * (W * 0.475), ground + H * 0.40, L * 0.16, 0.02, 0.04, 0.09);
      this.box(g, CHROME, s * (W * 0.477), ground + H * 0.40, L * 0.16, 0.01, 0.02, 0.06);

      // Retrovisores com haste dupla estilo Sprinter
      this.box(g, DARKTRIM, s * (W * 0.51), ground + H * 0.52, L * 0.30, 0.12, 0.03, 0.04); // Top arm
      this.box(g, DARKTRIM, s * (W * 0.51), ground + H * 0.46, L * 0.30, 0.12, 0.03, 0.04); // Bottom arm
      this.box(g, DARKTRIM, s * (W * 0.55), ground + H * 0.50, L * 0.30, 0.16, 0.22, 0.10); // Mirror housing
      this.box(g, CHROME, s * (W * 0.56), ground + H * 0.50, L * 0.30, 0.015, 0.18, 0.08);  // Glass reflector

      // Degrau de acesso à cabine
      this.box(g, 0x444444, s * (W * 0.50), ground + 0.06, L * 0.23, 0.08, 0.04, L * 0.25);
    }

    // Trilho da Porta de Correr Lateral (Sliding Door Rail)
    for (let s = -1; s <= 1; s += 2) {
      this.box(g, DARKTRIM, s * (W * 0.472), ground + H * 0.43, -L * 0.12, 0.015, 0.03, L * 0.45);
    }

    // Portas Traseiras Duplas (Dual Cargo Rear Doors)
    this.box(g, DARKTRIM, 0, ground + H * 0.44, -L * 0.485, 0.02, H * 0.70, 0.01); // Seam central
    for (let s = -1; s <= 1; s += 2) {
      // Dobradiças traseiras reforçadas
      this.box(g, DARKTRIM, s * (W * 0.43), ground + H * 0.72, -L * 0.486, 0.05, 0.04, 0.02);
      this.box(g, DARKTRIM, s * (W * 0.43), ground + H * 0.25, -L * 0.486, 0.05, 0.04, 0.02);
      // Maçaneta traseira
      if (s === 1) {
        this.box(g, DARKTRIM, s * 0.08, ground + H * 0.40, -L * 0.487, 0.03, 0.08, 0.02);
      }
    }

    // 10. Ar Condicionado / Ventilação no Teto & Antena
    this.rbox(g, 0xe0e0e0, 0, ground + H * 0.99, -L * 0.20, W * 0.48, 0.10, L * 0.35, 0.03);
    this.cylY(g, DARKTRIM, 0, ground + H * 1.01, L * 0.08, 0.01, 0.18);

    // 11. Rodas e Eixos
    const hubColor = type === 'swat' ? 0x222222 : 0xffffff;
    this.axle(g, L * 0.32, W, wy, wr, ww, hubColor);
    this.axle(g, -L * 0.30, W, wy, wr, ww, hubColor);
  }

  protected buildPickupS10Bezier(
    g: MergeEntry[],
    type: VehicleType,
    color: number,
    ground: number,
    L: number,
    W: number,
    H: number,
    wy: number,
    wr: number,
    ww: number,
    opt: VehicleOptions
  ) {
    const HEADLIGHT = 0xffffff;
    const TAILLIGHT = 0xff2222;
    const AMBER = 0xffa500;
    const DARKTRIM = 0x111318;
    const CHROME = 0xc3ccdf;
    const CHEVY_GOLD = 0xdda012;

    // 1. Lower Body & Hood Shell using Bézier Curves (Saia, capô inclinado e fender frontal)
    this.extrudeShapeProfile(
      g, color,
      (s) => {
        // Front lip bumper base
        s.moveTo(L * 0.49, ground + H * 0.08);

        // Curved front bumper contour up to nose grille
        s.quadraticCurveTo(L * 0.505, ground + H * 0.18, L * 0.485, ground + H * 0.28);

        // Sloped curved hood rising smoothly to windshield cowl base
        s.bezierCurveTo(
          L * 0.46, ground + H * 0.35,
          L * 0.36, ground + H * 0.39,
          L * 0.24, ground + H * 0.40
        );

        // Beltline over cabin door up to rear cab bulkhead
        s.lineTo(-L * 0.10, ground + H * 0.40);

        // Truck bed side wall line extending to rear tailgate corner
        s.lineTo(-L * 0.48, ground + H * 0.40);

        // Rounded rear tailgate lower corner
        s.quadraticCurveTo(-L * 0.51, ground + H * 0.40, -L * 0.51, ground + H * 0.35);

        // Rear vertical tailgate line down to rear bumper
        s.lineTo(-L * 0.51, ground + H * 0.10);

        // Bottom rear bumper corner
        s.quadraticCurveTo(-L * 0.51, ground + H * 0.06, -L * 0.46, ground + H * 0.06);

        // Floor bottom line back to front
        s.lineTo(L * 0.44, ground + H * 0.06);

        // Front bottom lip corner
        s.quadraticCurveTo(L * 0.49, ground + H * 0.06, L * 0.49, ground + H * 0.08);
      },
      W * 0.94,
      0, 0, 0,
      0.03, 16
    );

    // 2. Cab Roof Cap (Teto da Cabine S10 com curvação Bézier)
    this.extrudeShapeProfile(
      g, color,
      (s) => {
        // Start at windshield header
        s.moveTo(L * 0.10, ground + H * 0.72);
        // Roof crown curve
        s.quadraticCurveTo(L * 0.02, ground + H * 0.76, -L * 0.06, ground + H * 0.76);
        // Roof top line back to rear cab header
        s.lineTo(-L * 0.10, ground + H * 0.74);
        s.lineTo(-L * 0.10, ground + H * 0.70);
        s.lineTo(L * 0.10, ground + H * 0.70);
      },
      W * 0.76,
      0, 0, 0,
      0.02, 12
    );

    // 3. Iconic 1998 Chevrolet S10 Front Facia (Grade Split-Bar com Gravata Dourada Chevy)
    const noseZ = L * 0.49;
    const grilleY = ground + H * 0.28;
    
    // Grille dark background mask
    this.box(g, DARKTRIM, 0, grilleY, noseZ, W * 0.86, H * 0.18, 0.05);

    // Iconic Chevy Horizontal Chrome Crossbar (Barra dividida clássica da S10 '98)
    this.box(g, CHROME, 0, grilleY, noseZ + 0.02, W * 0.88, 0.035, 0.03);

    // Chevrolet Bowtie Emblem (Gravata Dourada Chevrolet no centro da barra cromada)
    this.box(g, CHEVY_GOLD, 0, grilleY, noseZ + 0.04, 0.10, 0.045, 0.02);
    this.box(g, CHROME, 0, grilleY, noseZ + 0.038, 0.12, 0.055, 0.015);

    // Headlights (Faróis retangulares bipartidos S10 '98)
    for (let s = -1; s <= 1; s += 2) {
      // Upper Main Headlight Lens (Farol Principal Superior)
      this.box(g, HEADLIGHT, s * (W * 0.32), grilleY + 0.05, noseZ + 0.01, 0.24, 0.06, 0.04);
      // Lower Park / Amber Turn Signal Bar (Pisca/Lanternas Inferior)
      this.box(g, AMBER, s * (W * 0.32), grilleY - 0.05, noseZ + 0.01, 0.24, 0.05, 0.04);
    }

    // 4. Front Bumper with Dark Lower Valance & Round Fog Lamps (Para-choque S10 '98)
    const bumperY = ground + H * 0.12;
    this.box(g, color, 0, bumperY + 0.04, noseZ, W * 0.94, 0.08, 0.08); // Upper painted bumper strip
    this.box(g, DARKTRIM, 0, bumperY - 0.02, noseZ + 0.01, W * 0.96, 0.08, 0.09); // Dark lower valance / air dam
    // Round Fog Lamps in lower valance
    for (let s = -1; s <= 1; s += 2) {
      this.disc(g, HEADLIGHT, s * (W * 0.28), bumperY - 0.02, noseZ + 0.06, 0.04, 0.03);
    }

    // 5. Profundidade 3D da Caçamba (Hollow Bed Cavity com Assoalho Frisado Escuro)
    const bedZ = -L * 0.29;
    const bedL = L * 0.38;
    const bedW = W * 0.82;
    const bedFloorY = ground + H * 0.12;

    // Assoalho escurecido da caçamba com protetor bedliner e frisos
    this.box(g, 0x1a1d24, 0, bedFloorY, bedZ, bedW, 0.06, bedL * 0.95);
    for (let i = -3; i <= 3; i++) {
      this.box(g, 0x111318, i * (bedW * 0.12), bedFloorY + 0.035, bedZ, 0.035, 0.02, bedL * 0.90);
    }

    // Paredes Laterais da Caçamba (Left & Right bed side walls)
    for (let s = -1; s <= 1; s += 2) {
      this.box(g, color, s * (W * 0.44), ground + H * 0.26, bedZ, 0.08, H * 0.28, bedL);
      // Protetor superior da borda da caçamba (Bed rail cap escuro)
      this.box(g, DARKTRIM, s * (W * 0.44), ground + H * 0.40, bedZ, 0.10, 0.025, bedL * 1.02);
    }

    // Parede Frontal da Caçamba (Bulkhead atrás da cabine)
    this.box(g, color, 0, ground + H * 0.26, -L * 0.10, W * 0.86, H * 0.28, 0.06);

    // Tampa Traseira da Caçamba (S10 Tailgate) e Maçaneta Embutida
    const rearZ = -L * 0.49;
    this.box(g, color, 0, ground + H * 0.26, rearZ, W * 0.88, H * 0.28, 0.08);
    this.box(g, DARKTRIM, 0, ground + H * 0.40, rearZ, W * 0.90, 0.025, 0.09); // Protetor de borda da tampa
    this.box(g, DARKTRIM, 0, ground + H * 0.28, rearZ - 0.045, 0.18, 0.06, 0.02); // Recesso/Maçaneta central
    this.box(g, CHEVY_GOLD, 0, ground + H * 0.34, rearZ - 0.043, 0.08, 0.035, 0.015); // Emblema Chevrolet na tampa

    // Para-choque Traseiro com Degrau Central (Step Bumper)
    this.box(g, CHROME, 0, ground + H * 0.10, rearZ - 0.01, W * 0.92, 0.10, 0.12);
    this.box(g, DARKTRIM, 0, ground + H * 0.10, rearZ - 0.02, W * 0.40, 0.11, 0.13); // Degrau central escuro com nicho de placa

    // Lanternas Traseiras Bicolores (Vermelho / Âmbar estilo S10)
    for (let s = -1; s <= 1; s += 2) {
      this.box(g, TAILLIGHT, s * (W * 0.44), ground + H * 0.30, rearZ - 0.04, 0.07, 0.12, 0.03); // Freio/Lanterna
      this.box(g, AMBER, s * (W * 0.44), ground + H * 0.18, rearZ - 0.04, 0.07, 0.08, 0.03);     // Pisca
    }

    // 6. Cabine & Colunas Estruturais
    this.addCabinFrame(g, color, DARKTRIM, this.getCabinSpec(type, ground, L, W, H));

    // Retrovisores no canto da janela dianteira (S10 Teardrop Mirrors)
    for (let s = -1; s <= 1; s += 2) {
      this.box(g, DARKTRIM, s * (W * 0.48), ground + H * 0.44, L * 0.20, 0.12, 0.12, 0.10);
      this.box(g, CHROME, s * (W * 0.49), ground + H * 0.44, L * 0.20, 0.015, 0.10, 0.08);
      // Maçanetas das portas da cabine
      this.box(g, DARKTRIM, s * (W * 0.465), ground + H * 0.38, L * 0.05, 0.02, 0.035, 0.08);
      this.box(g, CHROME, s * (W * 0.467), ground + H * 0.38, L * 0.05, 0.01, 0.018, 0.05);
    }

    // Abas/Frisos de Roda (Wheel Arch Flares)
    for (let s = -1; s <= 1; s += 2) {
      this.wheelArchFlare(g, color, s * (W * 0.47), wy, L * 0.28, wr * 1.08, 0.06);
      this.wheelArchFlare(g, color, s * (W * 0.47), wy, -L * 0.28, wr * 1.08, 0.06);
    }

    // 7. Rodas e Eixos
    const v = opt?.cargo ?? opt?.variant ?? 0;
    if (v % 3 === 0) {
      this.box(g, 0x6b4a2a, 0.15, bedFloorY + 0.16, bedZ - 0.04, 0.45, 0.25, 0.60); // Caixa de madeira na caçamba
    } else if (v % 3 === 1) {
      this.box(g, 0x3d4756, -0.15, bedFloorY + 0.14, bedZ + 0.05, 0.45, 0.20, 0.50); // Baú de ferramentas metálico
    }

    this.axle(g, L * 0.28, W * 0.96, wy, wr, ww, 0xffffff);
    this.axle(g, -L * 0.28, W * 0.96, wy, wr, ww, 0xffffff);
  }
}
