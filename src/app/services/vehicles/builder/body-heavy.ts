import { VehicleType } from '../../../models/types';
import { TRUCK_LIVERY_COLORS } from '../../../models/vehicle-liveries';
import { BodyCtx } from './body-context';
import { BodyUtilityVehicles } from './body-utility';

export class BodyHeavyVehicles extends BodyUtilityVehicles {
  protected buildHeavyBody(type: VehicleType, c: BodyCtx): boolean {
    const { g, S, L, W, H, trim, wr, ww, wy, ground, CHROME, DARKTRIM, color, opt } = c;
    switch (type) {
      case 'truck': { // Scania R-Series Highline Semi-Tractor Truck ("Cavalo Mecânico Scania R500 6x2/6x4")
        const HEADLIGHT = 0xffffff;
        const TAILLIGHT = 0xff2222;
        const AMBER = 0xffa500;
        const CHROME = 0xc3ccdf;
        const DARKTRIM = 0x111318;
        const STEEL_RAIL = 0x1c212a;
        const ALUMINUM = 0xa4b0be;
        const GRILL_DARK = 0x181c24;
        const REFLECTOR_RED = 0xd41c1c;
        const REFLECTOR_WHITE = 0xf4f6ff;
        const REEFER_WHITE = 0xedf0f5;
        const HOSE_RED = 0xcc2222;
        const HOSE_BLUE = 0x2255cc;
        const HOSE_YELLOW = 0xddaa00;

        const cabFrontZ = L * 0.49;
        const cabRearZ = L * 0.24;
        const cabW = W * 0.88;
        const cabY = ground + H * 0.44;

        const liveryId = (opt.liveryId ?? 0) % 10;
        const truckColor = (opt.liveryId !== undefined) ? TRUCK_LIVERY_COLORS[liveryId] : color;
        const trailerColor = truckColor;

        // =========================================================================
        // 1. CABINE AERODINÂMICA SCANIA HIGHLINE (TRACTOR CABIN)
        // =========================================================================
        this.buildTruckCabBezier(g, type, truckColor, ground, L, W, H, wy, wr, ww, opt);

        // Viseira solar Top Visor aerodinâmica e estrutura da cabine
        const visorZ = cabFrontZ - 0.28;
        const visorY = ground + H * 0.84;
        this.tiltBox(g, DARKTRIM, 0, visorY, visorZ, cabW * 0.98, 0.06, 0.22, -0.25, 0, 0);
        this.addCabinFrame(g, truckColor, DARKTRIM, this.getCabinSpec(type, ground, L, W, H));

        // Luzes de posição / marcadores na viseira solar (4 LEDs âmbar)
        for (const s of [-0.38, -0.15, 0.15, 0.38]) {
          this.box(g, 0xffdd66, s * cabW, visorY - 0.01, visorZ + 0.10, 0.08, 0.03, 0.02);
        }

        // Buzinas marítimas duplas a ar comprimido cromadas no teto (Air Horns)
        for (const s of [-1, 1]) {
          const hornX = s * (cabW * 0.28);
          const hornY = ground + H * 0.96;
          const hornZ = cabRearZ + 0.65;
          this.disc(g, CHROME, hornX, hornY, hornZ, 0.05, 0.38);
          this.disc(g, CHROME, hornX, hornY, hornZ + 0.19, 0.08, 0.04);
        }

        // Braços de limpador de para-brisa em preto fosco (Wiper blades)
        for (const s of [-0.20, 0.20]) {
          this.tiltBox(g, DARKTRIM, s * cabW, ground + H * 0.49, cabFrontZ - 0.02, 0.025, 0.32, 0.02, 0.35, 0, s * 0.15);
        }

        // =========================================================================
        // 2. PORTAS, RETROVISORES E ESCADAS DE ACESSO
        // =========================================================================
        for (let s = -1; s <= 1; s += 2) {
          const doorX = s * (cabW * 0.50);

          // Contorno e moldura rebaixada da porta
          this.box(g, DARKTRIM, doorX + s * 0.005, cabY - 0.08, (cabFrontZ + cabRearZ) / 2 - 0.12, 0.015, H * 0.52, (cabFrontZ - cabRearZ) * 0.68);
          // Maçaneta aerodinâmica da porta
          this.box(g, DARKTRIM, doorX + s * 0.015, cabY - 0.12, cabRearZ + 0.32, 0.025, 0.05, 0.12);
          this.box(g, CHROME, doorX + s * 0.018, cabY - 0.12, cabRearZ + 0.32, 0.012, 0.02, 0.08);

          // Escada de acesso à cabine com 3 degraus de alumínio antiderrapantes integrados ao para-lama
          const stepZ = L * 0.34 + 0.10;
          this.box(g, DARKTRIM, doorX - s * 0.01, ground + 0.16, stepZ, 0.08, 0.32, 0.26);
          for (let st = 0.05; st <= 0.27; st += 0.10) {
            this.box(g, ALUMINUM, doorX + s * 0.01, ground + st, stepZ, 0.04, 0.02, 0.22);
            this.box(g, DARKTRIM, doorX + s * 0.015, ground + st, stepZ, 0.01, 0.015, 0.18);
          }

          // Para-lamas dianteiros envolventes (Wheel Arch Flares)
          this.arch(g, DARKTRIM, s * (cabW * 0.48), wy, L * 0.34, wr * 1.15, 0.10);

          // Retrovisores de haste dupla estilo Scania com espelho principal e auxiliar
          const mirrorY = cabY + H * 0.18;
          const mirrorZ = cabFrontZ - 0.35;
          const mirrorX = s * (cabW * 0.54);
          this.box(g, DARKTRIM, mirrorX, mirrorY + 0.15, mirrorZ, 0.14, 0.03, 0.06);
          this.box(g, DARKTRIM, mirrorX, mirrorY - 0.15, mirrorZ, 0.14, 0.03, 0.06);
          this.box(g, DARKTRIM, mirrorX + s * 0.08, mirrorY, mirrorZ, 0.08, 0.48, 0.14);
          this.box(g, CHROME, mirrorX + s * 0.085, mirrorY + 0.08, mirrorZ - 0.04, 0.06, 0.28, 0.015);
          this.box(g, CHROME, mirrorX + s * 0.085, mirrorY - 0.14, mirrorZ - 0.04, 0.06, 0.12, 0.015);
        }

        // =========================================================================
        // 3. GRADE FRONTAL SCANIA V-GRILLE & PARA-CHOQUE AERODINÂMICO
        // =========================================================================
        const noseZ = cabFrontZ + 0.02;
        const grilleY = cabY - H * 0.14;
        const grilleW = cabW * 0.78;

        this.box(g, 0x0a0c10, 0, grilleY, noseZ + 0.01, grilleW, H * 0.42, 0.03);

        // Grade Superior: Emblema Cromado SCANIA e Frisos Horizontais
        this.box(g, GRILL_DARK, 0, cabY + 0.04, noseZ + 0.02, grilleW * 0.95, 0.14, 0.03);
        this.box(g, CHROME, 0, cabY + 0.04, noseZ + 0.038, grilleW * 0.52, 0.045, 0.02);
        this.box(g, 0xffffff, 0, cabY + 0.04, noseZ + 0.048, grilleW * 0.46, 0.025, 0.01);

        // Grade Inferior: Frisos aerodinâmicos horizontais e degraus de limpeza
        for (let gY = -0.16; gY <= 0.08; gY += 0.08) {
          this.box(g, GRILL_DARK, 0, grilleY + gY, noseZ + 0.025, grilleW * 0.90, 0.04, 0.03);
          this.box(g, CHROME, 0, grilleY + gY, noseZ + 0.04, grilleW * 0.86, 0.012, 0.015);
        }

        // Para-choque dianteiro aerodinâmico integrado
        const bumperY = ground + H * 0.14;
        const bumperZ = noseZ + 0.04;
        this.box(g, truckColor, 0, bumperY, bumperZ, cabW * 0.98, H * 0.24, 0.16);
        this.box(g, DARKTRIM, 0, ground + 0.04, bumperZ + 0.02, cabW * 0.94, 0.08, 0.12);
        this.box(g, DARKTRIM, 0, ground + 0.10, bumperZ + 0.09, 0.48, 0.16, 0.02);
        this.box(g, REFLECTOR_WHITE, 0, ground + 0.10, bumperZ + 0.102, 0.44, 0.13, 0.01);

        // Conjuntos ópticos modernos dos Faróis Dianteiros LED (Dual LED Clusters)
        for (let s = -1; s <= 1; s += 2) {
          const headX = s * (cabW * 0.36);
          this.box(g, DARKTRIM, headX, bumperY + 0.04, bumperZ + 0.07, 0.28, 0.16, 0.04);
          this.box(g, CHROME, headX, bumperY + 0.04, bumperZ + 0.085, 0.25, 0.13, 0.02);
          this.box(g, HEADLIGHT, headX - s * 0.05, bumperY + 0.04, bumperZ + 0.096, 0.10, 0.10, 0.02);
          this.box(g, HEADLIGHT, headX + s * 0.05, bumperY + 0.04, bumperZ + 0.096, 0.08, 0.08, 0.02);
          this.box(g, 0xf0f8ff, headX, bumperY + 0.10, bumperZ + 0.096, 0.22, 0.02, 0.015);
          this.box(g, AMBER, headX + s * 0.11, bumperY + 0.04, bumperZ + 0.096, 0.04, 0.12, 0.02);
          this.disc(g, CHROME, headX, ground + 0.08, bumperZ + 0.085, 0.06, 0.02);
          this.disc(g, HEADLIGHT, headX, ground + 0.08, bumperZ + 0.095, 0.045, 0.01);
        }

        // =========================================================================
        // 4. CHASSI DO CAVALO MECÂNICO, PASSADIÇO, TANQUES E QUINTA RODA
        // =========================================================================
        const frameStartZ = cabFrontZ - 0.30;
        const frameEndZ = -L * 0.47;
        const frameLen = frameStartZ - frameEndZ;
        const frameMidZ = (frameStartZ + frameEndZ) / 2;
        const frameY = ground + H * 0.10;
        for (let s = -1; s <= 1; s += 2) {
          this.box(g, STEEL_RAIL, s * (W * 0.16), frameY, frameMidZ, 0.12, 0.18, frameLen);
        }
        for (let tz = frameStartZ - 0.5; tz >= frameEndZ + 0.5; tz -= 1.10) {
          this.box(g, STEEL_RAIL, 0, frameY, tz, W * 0.32, 0.10, 0.08);
        }

        // Passadiço de Alumínio Xadrez (Catwalk) atrás da cabine com textura antiderrapante
        const catwalkZ = cabRearZ - 0.45;
        this.box(g, ALUMINUM, 0, ground + H * 0.21, catwalkZ, cabW * 0.82, 0.025, 0.90);
        for (let cz = catwalkZ - 0.35; cz <= catwalkZ + 0.35; cz += 0.14) {
          this.box(g, CHROME, 0, ground + H * 0.225, cz, cabW * 0.80, 0.01, 0.02);
        }

        // Escapamento vertical cromado clássico atrás da cabine no lado direito
        const exhaustX = cabW * 0.38;
        const exhaustZ = cabRearZ + 0.08;
        const exhaustH = H * 0.85;
        this.cylY(g, DARKTRIM, exhaustX, ground + H * 0.35, exhaustZ, 0.12, H * 0.50);
        this.cylY(g, CHROME, exhaustX, ground + H * 0.60, exhaustZ, 0.07, exhaustH);
        this.tiltBox(g, CHROME, exhaustX, ground + H * 0.98, exhaustZ - 0.04, 0.07, 0.12, 0.07, -0.45, 0, 0);

        // Pórtico de conexões pneumáticas e elétricas com mangueiras espirais (Suzi Coils)
        const towerZ = cabRearZ + 0.04;
        this.box(g, DARKTRIM, -cabW * 0.10, ground + H * 0.38, towerZ, 0.36, 0.32, 0.04);
        this.cylY(g, HOSE_RED, -cabW * 0.15, ground + H * 0.40, towerZ - 0.08, 0.02, 0.28);
        this.cylY(g, HOSE_BLUE, -cabW * 0.05, ground + H * 0.40, towerZ - 0.08, 0.02, 0.28);
        this.cylY(g, HOSE_YELLOW, -cabW * 0.10, ground + H * 0.40, towerZ - 0.10, 0.02, 0.28);

        // Tanques de Combustível Cilíndricos em Alumínio Polido com cintas pretas
        const tankZ = 0.85;
        const tankLen = 1.35;
        const tankR = 0.28;
        const tankY = ground + 0.26;
        for (let s = -1; s <= 1; s += 2) {
          const tankX = s * (W * 0.39);
          this.disc(g, CHROME, tankX, tankY, tankZ, tankR, tankLen);
          this.disc(g, DARKTRIM, tankX, tankY, tankZ - 0.45, tankR + 0.012, 0.04);
          this.disc(g, DARKTRIM, tankX, tankY, tankZ + 0.45, tankR + 0.012, 0.04);
          this.box(g, ALUMINUM, tankX, tankY + tankR + 0.02, tankZ, 0.12, 0.02, tankLen * 0.85);
          this.box(g, CHROME, tankX + s * 0.02, tankY + tankR * 0.7, tankZ + 0.35, 0.06, 0.06, 0.06);
        }
        this.box(g, DARKTRIM, W * 0.38, ground + 0.22, 0.05, 0.24, 0.28, 0.32);
        this.disc(g, 0x1e60d0, W * 0.38, ground + 0.38, 0.05, 0.04, 0.04);
        this.disc(g, 0x2e3542, -W * 0.38, ground + 0.22, 0.05, 0.12, 0.55);

        // Quinta Roda (5th Wheel Coupling Plate) articulada sobre o chassi
        const fifthZ = -0.95;
        const fifthY = ground + H * 0.18;
        this.box(g, STEEL_RAIL, 0, fifthY, fifthZ, W * 0.36, 0.04, 0.55);
        this.tiltBox(g, DARKTRIM, 0, fifthY + 0.05, fifthZ, W * 0.38, 0.06, 0.42, 0.08, 0, 0);
        this.box(g, 0x050608, 0, fifthY + 0.08, fifthZ - 0.04, W * 0.12, 0.03, 0.24);
        this.box(g, CHROME, -W * 0.22, fifthY + 0.05, fifthZ, 0.03, 0.03, 0.30);

        // Para-lamas envolventes termoplásticos traseiros duplos sobre os eixos 6x2/6x4
        for (let s = -1; s <= 1; s += 2) {
          const fenderX = s * (W * 0.44);
          this.arch(g, DARKTRIM, fenderX, wy, -L * 0.16, wr * 1.15, 0.16);
          this.arch(g, DARKTRIM, fenderX, wy, -L * 0.36, wr * 1.15, 0.16);
          this.box(g, DARKTRIM, fenderX, wy - wr * 0.35, -L * 0.16 - wr * 1.10, 0.36, 0.30, 0.02);
          this.box(g, DARKTRIM, fenderX, wy - wr * 0.35, -L * 0.36 - wr * 1.10, 0.36, 0.30, 0.02);
        }

        // =========================================================================
        // 5. CARRETA / SEMI-TRAILER (Acoplada e Alinhada 1:1 com Decalques de Livery)
        // =========================================================================
        const cargoLen = 8.07;
        const cargoZ = -1.38;
        const cargoY = 2.48;
        const cargoH = 3.18;
        const cargoW = 2.88;
        const cargoTopY = cargoY + cargoH / 2;
        const cargoBotY = cargoY - cargoH / 2;

        // Corpo principal do baú da carreta
        this.box(g, trailerColor, 0, cargoY, cargoZ, cargoW, cargoH, cargoLen);

        // Parede frontal da carreta (Front Bulkhead) com chapas reforçadas
        const frontWallZ = cargoZ + cargoLen / 2 + 0.01;
        this.box(g, DARKTRIM, 0, cargoY, frontWallZ, cargoW * 0.98, cargoH * 0.96, 0.02);

        // Unidade Frigorífica de Teto Thermo King (Refrigeration Unit) na frente do baú
        const reeferH = 0.85;
        const reeferW = cargoW * 0.62;
        const reeferL = 0.35;
        const reeferY = cargoTopY - reeferH / 2 - 0.10;
        const reeferZ = frontWallZ + reeferL / 2;
        this.box(g, REEFER_WHITE, 0, reeferY, reeferZ, reeferW, reeferH, reeferL);
        this.disc(g, DARKTRIM, -reeferW * 0.24, reeferY + 0.12, reeferZ + reeferL / 2 + 0.005, 0.18, 0.02);
        this.disc(g, DARKTRIM, reeferW * 0.24, reeferY + 0.12, reeferZ + reeferL / 2 + 0.005, 0.18, 0.02);
        this.box(g, DARKTRIM, 0, reeferY - 0.24, reeferZ + reeferL / 2 + 0.005, 0.32, 0.12, 0.02);
        this.box(g, 0x00f0ff, 0, reeferY - 0.24, reeferZ + reeferL / 2 + 0.018, 0.18, 0.05, 0.01);
        this.box(g, AMBER, -cargoW * 0.46, cargoTopY - 0.05, frontWallZ + 0.01, 0.08, 0.04, 0.02);
        this.box(g, AMBER, cargoW * 0.46, cargoTopY - 0.05, frontWallZ + 0.01, 0.08, 0.04, 0.02);

        // Molduras perimetrais estruturais em alumínio extrudado (Perimeter Rails)
        for (let sX = -1; sX <= 1; sX += 2) {
          const edgeX = sX * (cargoW / 2 + 0.01);
          this.box(g, CHROME, edgeX, cargoTopY + 0.015, cargoZ, 0.04, 0.04, cargoLen * 1.005);
          this.box(g, ALUMINUM, edgeX, cargoBotY, cargoZ, 0.04, 0.06, cargoLen * 1.005);
          this.box(g, CHROME, edgeX, cargoY, cargoZ + cargoLen / 2, 0.04, cargoH, 0.04);
          this.box(g, CHROME, edgeX, cargoY, cargoZ - cargoLen / 2, 0.04, cargoH, 0.04);
          this.box(g, DARKTRIM, edgeX, cargoTopY + 0.02, cargoZ + cargoLen / 2, 0.06, 0.06, 0.06);
          this.box(g, DARKTRIM, edgeX, cargoTopY + 0.02, cargoZ - cargoLen / 2, 0.06, 0.06, 0.06);
        }
        this.box(g, CHROME, 0, cargoTopY + 0.015, cargoZ + cargoLen / 2, cargoW, 0.04, 0.04);
        this.box(g, CHROME, 0, cargoTopY + 0.015, cargoZ - cargoLen / 2, cargoW, 0.04, 0.04);

        // Vincos estruturais transversais no teto da carreta
        for (let r = -4; r <= 4; r++) {
          const rZ = cargoZ + (r * cargoLen * 0.45) / 4;
          this.box(g, DARKTRIM, 0, cargoTopY + 0.01, rZ, cargoW * 0.94, 0.015, 0.06);
          this.box(g, CHROME, 0, cargoTopY + 0.018, rZ, cargoW * 0.90, 0.01, 0.02);
        }

        // Faixa de segurança refletiva zebrada (vermelha e branca) ao longo da base do baú
        const tapeY = cargoBotY + 0.06;
        for (let sX = -1; sX <= 1; sX += 2) {
          const tapeX = sX * (cargoW / 2 + 0.018);
          for (let tz = cargoZ - cargoLen * 0.46; tz <= cargoZ + cargoLen * 0.46; tz += 0.60) {
            this.box(g, REFLECTOR_RED, tapeX, tapeY, tz, 0.005, 0.04, 0.28);
            this.box(g, REFLECTOR_WHITE, tapeX, tapeY, tz + 0.30, 0.005, 0.04, 0.28);
          }
        }

        // =========================================================================
        // 6. SUBESTRUTURA DA CARRETA, PATAS DE APOIO E PROTETORES LATERAIS
        // =========================================================================
        const landingZ = 1.10;
        const landingY = ground + 0.18;
        for (let s = -1; s <= 1; s += 2) {
          const legX = s * (W * 0.32);
          this.box(g, STEEL_RAIL, legX, landingY + 0.22, landingZ, 0.12, 0.44, 0.12);
          this.box(g, DARKTRIM, legX, landingY, landingZ, 0.20, 0.05, 0.20);
          this.tiltBox(g, STEEL_RAIL, legX, landingY + 0.26, landingZ + 0.20, 0.04, 0.32, 0.04, 0.45, 0, 0);
        }
        this.box(g, STEEL_RAIL, 0, landingY + 0.35, landingZ, W * 0.64, 0.06, 0.06);
        this.box(g, CHROME, -W * 0.38, landingY + 0.35, landingZ, 0.08, 0.04, 0.14);

        const guardZ = -0.25;
        const guardLen = 2.00;
        const guardY1 = ground + 0.26;
        const guardY2 = ground + 0.42;
        for (let s = -1; s <= 1; s += 2) {
          const guardX = s * (cargoW / 2 - 0.02);
          this.box(g, ALUMINUM, guardX, guardY1, guardZ, 0.03, 0.08, guardLen);
          this.box(g, ALUMINUM, guardX, guardY2, guardZ, 0.03, 0.08, guardLen);
          this.box(g, STEEL_RAIL, guardX - s * 0.015, (guardY1 + guardY2) / 2, guardZ - guardLen * 0.38, 0.04, 0.32, 0.05);
          this.box(g, STEEL_RAIL, guardX - s * 0.015, (guardY1 + guardY2) / 2, guardZ + guardLen * 0.38, 0.04, 0.32, 0.05);
        }

        this.box(g, DARKTRIM, -cargoW * 0.35, ground + 0.32, -0.25, 0.34, 0.38, 0.85);
        this.box(g, CHROME, -cargoW * 0.48, ground + 0.32, -0.25, 0.02, 0.05, 0.12);

        this.disc(g, 0x111215, cargoW * 0.32, ground + 0.28, -0.25, wr * 0.95, ww * 0.90);
        this.box(g, STEEL_RAIL, cargoW * 0.32, ground + 0.46, -0.25, 0.42, 0.04, 0.65);

        // =========================================================================
        // 7. PORTAS TRASEIRAS DO BAÚ, VARÕES CROMADOS E PARA-CHOQUE TRASEIRO
        // =========================================================================
        const rearWallZ = cargoZ - cargoLen / 2 - 0.01;
        this.box(g, DARKTRIM, 0, cargoY, rearWallZ, cargoW * 0.97, cargoH * 0.96, 0.02);
        this.box(g, 0x050608, 0, cargoY, rearWallZ - 0.012, 0.03, cargoH * 0.96, 0.01);

        for (const sX of [-0.22, 0.22]) {
          const rodX = sX * cargoW;
          this.cylY(g, CHROME, rodX, cargoY, rearWallZ - 0.025, 0.022, cargoH * 0.92);
          this.box(g, STEEL_RAIL, rodX, cargoTopY - 0.12, rearWallZ - 0.03, 0.08, 0.08, 0.04);
          this.box(g, STEEL_RAIL, rodX, cargoBotY + 0.12, rearWallZ - 0.03, 0.08, 0.08, 0.04);
          this.box(g, CHROME, rodX + 0.05, cargoY - 0.30, rearWallZ - 0.04, 0.14, 0.035, 0.03);
          this.box(g, REFLECTOR_RED, rodX + 0.05, cargoY - 0.30, rearWallZ - 0.05, 0.03, 0.02, 0.02);
        }

        for (let s = -1; s <= 1; s += 2) {
          const hingeX = s * (cargoW * 0.46);
          for (const hy of [-1.10, -0.35, 0.35, 1.10]) {
            this.box(g, DARKTRIM, hingeX, cargoY + hy, rearWallZ - 0.02, 0.08, 0.06, 0.03);
            this.box(g, CHROME, hingeX, cargoY + hy, rearWallZ - 0.03, 0.04, 0.04, 0.02);
          }
        }

        this.box(g, TAILLIGHT, -cargoW * 0.46, cargoTopY - 0.05, rearWallZ - 0.015, 0.08, 0.04, 0.02);
        this.box(g, TAILLIGHT, cargoW * 0.46, cargoTopY - 0.05, rearWallZ - 0.015, 0.08, 0.04, 0.02);
        for (let c = -0.12; c <= 0.12; c += 0.12) {
          this.box(g, TAILLIGHT, c, cargoTopY - 0.05, rearWallZ - 0.015, 0.05, 0.03, 0.02);
        }

        const rearBumperZ = -L * 0.485;
        const bumperBarY = ground + 0.16;
        this.box(g, STEEL_RAIL, 0, bumperBarY, rearBumperZ, cargoW * 0.94, 0.14, 0.10);
        for (let bx = -cargoW * 0.42; bx <= cargoW * 0.42; bx += 0.28) {
          this.box(g, REFLECTOR_RED, bx, bumperBarY, rearBumperZ - 0.055, 0.12, 0.12, 0.01);
          this.box(g, REFLECTOR_WHITE, bx + 0.14, bumperBarY, rearBumperZ - 0.055, 0.12, 0.12, 0.01);
        }

        for (let s = -1; s <= 1; s += 2) {
          this.box(g, 0x050608, s * (cargoW * 0.48), cargoBotY + 0.20, rearWallZ - 0.05, 0.12, 0.32, 0.08);
        }

        for (let s = -1; s <= 1; s += 2) {
          const lampX = s * (cargoW * 0.36);
          this.box(g, TAILLIGHT, lampX - s * 0.06, bumperBarY, rearBumperZ - 0.055, 0.14, 0.10, 0.02);
          this.box(g, AMBER, lampX + s * 0.04, bumperBarY, rearBumperZ - 0.055, 0.08, 0.10, 0.02);
          this.box(g, 0xf4f6ff, lampX + s * 0.11, bumperBarY, rearBumperZ - 0.055, 0.06, 0.10, 0.02);
        }

        this.box(g, DARKTRIM, 0, ground + 0.02, rearBumperZ + 0.02, cargoW * 0.92, 0.22, 0.02);
        this.box(g, REFLECTOR_WHITE, 0, ground + 0.02, rearBumperZ - 0.005, cargoW * 0.45, 0.04, 0.005);

        // 8. Eixos e Rodas (Configuração 6x2 / 6x4: 1 Eixo Direcional + 2 Eixos Traseiros com Rodado Duplo)
        this.axle(g, L * 0.34, W * 0.98, wy, wr, ww, 0xffffff);
        this.axle(g, -L * 0.16, W * 0.98, wy, wr, ww * 1.9, 0xffffff);
        this.axle(g, -L * 0.36, W * 0.98, wy, wr, ww * 1.9, 0xffffff);
        break;
      }
      default: {
        const sillY = ground + H * 0.10;
        const beltY = ground + H * 0.42;
        const hoodY = ground + H * 0.46;
        const roofY = ground + H * 0.72;
        const noseZ = L * 0.49;
        const cowlZ = L * 0.24;
        const roofFZ = L * 0.04;
        const roofRZ = -L * 0.14;
        const deckZ = -L * 0.34;
        const tailZ = -L * 0.49;
        const frontWheelZ = L * 0.31;
        const rearWheelZ = -L * 0.31;
        const archR = wr * 1.18;
        const GLASS = 0x3e515f;
        const DARKTRIM = 0x111318;

        this.extrudeShapeProfile(
          g, color,
          (s) => {
            s.moveTo(noseZ, sillY);
            s.quadraticCurveTo(noseZ + 0.02, (sillY + hoodY) * 0.5, noseZ - 0.02, hoodY);
            s.quadraticCurveTo(cowlZ + 0.10, hoodY, cowlZ, hoodY);
            s.bezierCurveTo(cowlZ - 0.06, hoodY + 0.08, roofFZ + 0.06, roofY, roofFZ, roofY);
            s.quadraticCurveTo((roofFZ + roofRZ) * 0.5, roofY + 0.02, roofRZ, roofY);
            s.bezierCurveTo(roofRZ - 0.08, roofY - 0.04, deckZ + 0.08, beltY, deckZ, beltY);
            s.quadraticCurveTo(tailZ + 0.05, beltY, tailZ, beltY * 0.95);
            s.quadraticCurveTo(tailZ - 0.02, (beltY + sillY) * 0.5, tailZ, sillY);

            s.lineTo(rearWheelZ + archR, sillY);
            s.absarc(rearWheelZ, sillY, archR, 0, Math.PI, false);
            s.lineTo(frontWheelZ + archR, sillY);
            s.absarc(frontWheelZ, sillY, archR, 0, Math.PI, false);
            s.lineTo(noseZ, sillY);
          },
          W * 0.94,
          0, 0, 0,
          0.04, 24
        );

        this.extrudeShapeProfile(
          g, GLASS,
          (s) => {
            s.moveTo(cowlZ - 0.02, beltY);
            s.bezierCurveTo(cowlZ - 0.08, hoodY + 0.08, roofFZ + 0.04, roofY - 0.01, roofFZ - 0.02, roofY - 0.01);
            s.quadraticCurveTo((roofFZ + roofRZ) * 0.5, roofY + 0.01, roofRZ + 0.02, roofY - 0.01);
            s.bezierCurveTo(roofRZ - 0.06, roofY - 0.04, deckZ + 0.06, beltY + 0.01, deckZ + 0.02, beltY);
            s.lineTo(cowlZ - 0.02, beltY);
          },
          W * 0.86,
          0, 0, 0,
          0.02, 24
        );

        const pillX = W * 0.86 * 0.5;
        for (const s of [-1, 1]) {
          this.addPillarBeam(g, color, [s * pillX, beltY, cowlZ], [s * pillX, roofY, roofFZ], 0.06, 0.05);
          this.addPillarBeam(g, color, [s * pillX, beltY, deckZ], [s * pillX, roofY, roofRZ], 0.10, 0.05);
          const midZ = (roofFZ + roofRZ) * 0.5;
          this.addPillarBeam(g, DARKTRIM, [s * pillX, beltY, midZ], [s * pillX, roofY, midZ], 0.04, 0.04);
        }

        for (const s of [-1, 1]) {
          this.box(g, color, s * W * 0.45, (sillY + beltY) * 0.5, (cowlZ + deckZ) * 0.5, 0.04, beltY - sillY, cowlZ - deckZ);
        }

        const roofLen = roofFZ - roofRZ;
        const roofMidZ = (roofFZ + roofRZ) * 0.5;
        for (const s of [-1, 1]) {
          this.box(g, color, s * (W * 0.86 * 0.5), roofY, roofMidZ, 0.04, 0.03, roofLen);
        }

        this.axle(g, frontWheelZ, W, wy, wr, ww);
        this.axle(g, rearWheelZ, W, wy, wr, ww);
      }
    }
    return true;
  }
}
