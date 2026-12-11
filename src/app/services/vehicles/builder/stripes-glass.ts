import * as THREE from 'three';
import { CONFIG } from '../../../models/constants';
import { VehicleType } from '../../../models/types';
import { MergeEntry, mergeGeos } from '../../../models/utils';
import { BodyHeavyVehicles } from './body-heavy';

export class StripesGlass extends BodyHeavyVehicles {
  protected _buildStripesImpl(type: VehicleType) {
    const g: MergeEntry[] = [];
    if (type === 'kaido') {
      const S = CONFIG.VEHICLES[type];
      const L = S.len, W = S.wid, H = S.hgt;
      const ground = 0.34 + 0.10;
      const hoodY = ground + H * 0.48, roofY = ground + H * 0.78;
      const deckY = ground + H * 0.46, wingY = ground + H * 0.78;
      const STRIPE_BLUE = 0x1b55cc; // Azul Cobalto 2 Fast 2 Furious (Brian O'Conner R34)

      // 1. Listras Duplas Centrais em Azul Cobalto (Capô, Teto, Porta-malas e Asa Traseira)
      for (const sx of [-0.22, 0.22]) {
        this.box(g, STRIPE_BLUE, sx, hoodY + 0.018, L * 0.31, 0.26, 0.04, L * 0.38);
        this.box(g, STRIPE_BLUE, sx, roofY + 0.018, -L * 0.10, 0.26, 0.04, L * 0.40);
        this.box(g, STRIPE_BLUE, sx, deckY + 0.018, -L * 0.42, 0.26, 0.04, L * 0.14);
        this.box(g, STRIPE_BLUE, sx, wingY + 0.035, -L * 0.44, 0.26, 0.04, 0.42);
      }

      // 2. Grafismos/Listras Vinil Laterais Esportivas em Azul Cobalto (2 Fast 2 Furious Style)
      for (const s of [-1, 1]) {
        // Faixa da saia lateral
        this.box(g, STRIPE_BLUE, s * (W * 0.495), ground + 0.06, -L * 0.01, 0.02, 0.06, L * 0.65);
        // Faixa inclinada ascendente nos para-lamas traseiros
        this.tiltBox(g, STRIPE_BLUE, s * (W * 0.495), ground + H * 0.32, -L * 0.22, 0.02, 0.08, L * 0.35, 0, 0, s * 0.20);
      }
    } else if (type === 'bavarian') {
      const S = CONFIG.VEHICLES[type];
      const L = S.len, H = S.hgt;
      const bG = 0.34 + 0.10 - 0.08;
      
      // Iconic twin dark blue racing stripes over the top
      for (const sx of [-0.15, 0.15]) {
        this.box(g, 0x112266, sx, bG + H * 0.58, L * 0.25, 0.12, 0.04, L * 0.40); // hood
        this.box(g, 0x112266, sx, bG + H * 0.73, -L * 0.10, 0.12, 0.04, L * 0.45); // roof
      }
    } else if (type === 'ronin') {
      const S = CONFIG.VEHICLES[type];
      const L = S.len, W = S.wid, H = S.hgt;
      const ground = 0.34 + 0.10;
      const hoodY = ground + H * 0.40;
      const SILVER_GRAPHIC = 0xc0c8d4; // Prata/Cromo 2F2F Tribal Vinyl

      // 1. Grafismos Tribais Prata Duplos no Capô
      for (const sx of [-0.20, 0.20]) {
        this.tiltBox(g, SILVER_GRAPHIC, sx, hoodY + 0.015, L * 0.25, 0.18, 0.02, L * 0.24, 0.28, 0, 0);
      }

      // 2. Grafismos/Listras Tribais Laterais Esportivas "Nuclear Gladiator" (Toyota Supra 2F2F)
      for (const s of [-1, 1]) {
        this.box(g, SILVER_GRAPHIC, s * (W * 0.498), ground + H * 0.32, -L * 0.05, 0.015, 0.08, L * 0.55);
        this.tiltBox(g, SILVER_GRAPHIC, s * (W * 0.498), ground + H * 0.38, -L * 0.22, 0.015, 0.06, L * 0.30, 0, 0, s * 0.18);
        this.box(g, SILVER_GRAPHIC, s * (W * 0.498), ground + H * 0.18, L * 0.05, 0.015, 0.04, L * 0.35);
      }
    }
    return mergeGeos(g);
  }

  protected _buildGlassImpl(type: VehicleType): THREE.BufferGeometry {
    const g: MergeEntry[] = [];
    const S = CONFIG.VEHICLES[type];
    if (!S || type === 'moto') return mergeGeos(g);

    const L = type === 'truck' ? Math.max(S.len, 11.50) : S.len;
    const W = S.wid;
    const H = type === 'truck' ? Math.max(S.hgt, 3.60) : S.hgt;
    const wr = S.cls === 'heavy' ? 0.58 : (S.cls === 'van' ? 0.46 : (S.cls === 'bike' ? 0.30 : 0.38));
    const ground = wr + (S.cls === 'car' ? 0.10 : 0.16);
    const GLASS = 0x3e515f;

    if (type === 'truck') {
      const cabFrontZ = L * 0.49;
      const cabMidZ = L * 0.38;
      const cabRearZ = L * 0.25;
      const glassYBot = ground + H * 0.44;
      const glassYTop = ground + H * 0.85;
      const glassH = glassYTop - glassYBot;
      const glassY = (glassYBot + glassYTop) / 2;
      const cabW = W * 0.88;

      // 1. Para-brisa dianteiro aerodinâmico inclinado (Panoramic Raked Windshield)
      const wsAngle = -0.32;
      this.tiltBox(g, GLASS, 0, glassY + 0.02, (cabFrontZ + cabMidZ) / 2 - 0.02, cabW * 0.82, glassH * 0.92, 0.02, wsAngle, 0, 0);

      // 2. Janelas laterais do motorista e passageiro (Side Door Windows)
      for (const s of [-1, 1]) {
        this.box(g, GLASS, s * (cabW * 0.442), glassY - 0.02, (cabMidZ + cabRearZ) / 2, 0.015, glassH * 0.84, (cabMidZ - cabRearZ) * 0.88);
      }

      return mergeGeos(g);
    }

    if (type === 'bus') {
      const winY = ground + H * 0.62;
      const winH = H * 0.44;
      // 1. Vidro Panorâmico Dianteiro Único e Contínuo (Para-brisa + Visor de Itinerário)
      this.box(g, GLASS, 0, ground + H * 0.64, L * 0.478, W * 0.92, H * 0.42, 0.02);

      // 2. Vidros Laterais Recessados (Lado Esquerdo e Direito)
      for (let s of [-1, 1]) {
        this.box(g, GLASS, s * (W * 0.485), winY, 0, 0.015, winH, L * 0.92);
      }

      // 3. Vidros das Portas de Passageiro no Lado Direito
      for (let dz of [L * 0.35, -L * 0.12]) {
        const doorH = H * 0.68;
        const doorY = ground + doorH / 2 + 0.04;
        this.box(g, GLASS, W * 0.492, doorY + 0.04, dz - 0.038, 0.015, doorH * 0.65, L * 0.065);
        this.box(g, GLASS, W * 0.492, doorY + 0.04, dz + 0.038, 0.015, doorH * 0.65, L * 0.065);
      }

      // 4. Vidro Traseiro / Vigia Traseiro
      this.box(g, GLASS, 0, ground + H * 0.65, -L * 0.485, W * 0.70, H * 0.28, 0.02);

      return mergeGeos(g);
    }

    if (type === 'sedan') {
      const spec = this.getCabinSpec(type, ground, L, W, H);
      this.addGreenhouseGlass(
        g, GLASS,
        spec.y_bot, spec.y_top,
        spec.z_front_bot, spec.z_front_top,
        spec.z_rear_top, spec.z_rear_bot,
        spec.w_bot, spec.w_top,
        spec.w_bot_rear, spec.y_bot_rear,
        0.016
      );

      // Teto solar panorâmico escuro (Panoramic Sunroof Glass)
      this.box(g, GLASS, 0, ground + H * 0.915, -L * 0.08, W * 0.50, 0.015, L * 0.24);

      return mergeGeos(g);
    }

    const spec = this.getCabinSpec(type, ground, L, W, H);
    this.addGreenhouseGlass(
      g, GLASS,
      spec.y_bot, spec.y_top,
      spec.z_front_bot, spec.z_front_top,
      spec.z_rear_top, spec.z_rear_bot,
      spec.w_bot, spec.w_top,
      spec.w_bot_rear, spec.y_bot_rear
    );

    return mergeGeos(g);
  }
}
