import { VehicleType } from '../../../models/types';
import { BodyCtx } from './body-context';
import { TruckBusProfiles } from './profiles-truck-bus';

export class BodySportCars extends TruckBusProfiles {
  protected buildSportBody(type: VehicleType, c: BodyCtx): boolean {
    const { g, S, L, W, H, trim, wr, ww, wy, ground, CHROME, DARKTRIM, color, opt } = c;
    switch (type) {
      case 'bavarian': { // Track-focused V8 Homologation - M3 GTR E46
        const drop = 0.08;
        const bG = ground - drop;
        const bWy = wy - 0.04;

        // Widebody lower section
        this.box(g, color, 0, bG + H * 0.35, 0, W, H * 0.35, L * 0.98);
        
        // Flared wheel arches (very aggressive stance)
        this.box(g, color, 0, bG + H * 0.30, L * 0.30, W * 1.05, H * 0.25, L * 0.28);
        this.box(g, color, 0, bG + H * 0.30, -L * 0.30, W * 1.05, H * 0.25, L * 0.28);

        // Aggressive vented hood
        this.tiltBox(g, color, 0, bG + H * 0.52, L * 0.25, W * 0.95, H * 0.15, L * 0.40, 0.15, 0, 0);
        // Hood vents (dark louvers)
        this.box(g, DARKTRIM, 0, bG + H * 0.56, L * 0.28, W * 0.60, 0.02, L * 0.15);

        // Deep front racing bumper with splitter
        const bumperH = H * 0.22;
        const bumperY = bG + H * 0.15;
        this.box(g, color, 0, bumperY, L * 0.46, W * 0.98, bumperH, 0.18);
        this.box(g, DARKTRIM, 0, bG + H * 0.05, L * 0.48, W * 0.98, 0.04, 0.20); // Carbon splitter
        
        // Bumper chamfers
        const chamfR = 0.08;
        for (let s = -1; s <= 1; s += 2) {
          this.cylY(g, color, s * (W/2 - chamfR), bumperY, L * 0.46 + 0.09 - chamfR, chamfR, bumperH);
        }
        
        // Iconic twin kidney-style generic grilles
        this.box(g, 0x111111, W * 0.15, bG + H * 0.42, L * 0.48, 0.18, 0.08, 0.05);
        this.box(g, 0x111111, -W * 0.15, bG + H * 0.42, L * 0.48, 0.18, 0.08, 0.05);

        // Cabin (tapered)
        this.addCabinFrame(g, color, DARKTRIM, this.getCabinSpec(type, ground, L, W, H));
        const specBav = this.getCabinSpec(type, ground, L, W, H);
        this.rollCage(g, specBav.y_bot, specBav.y_top - specBav.y_bot, (specBav.z_front_top + specBav.z_rear_top) / 2, specBav.w_top, specBav.z_front_top - specBav.z_rear_top);
        
        for (let s = -1; s <= 1; s += 2) {
          // Racing mirrors
          this.box(g, DARKTRIM, s * (W * 0.48), bG + H * 0.55, L * 0.10, 0.10, 0.06, 0.10);
          // Front bumper canards
          this.tiltBox(g, DARKTRIM, s * (W * 0.48), bG + H * 0.18, L * 0.45, 0.08, 0.02, 0.15, 0, 0, s * 0.3);
        }

        // Huge rear racing wing
        this.box(g, DARKTRIM, 0, bG + H * 0.95, -L * 0.45, W * 0.90, 0.04, 0.15); // Wing blade
        for (let s = -1; s <= 1; s += 2) {
          this.tiltBox(g, DARKTRIM, s * W * 0.30, bG + H * 0.75, -L * 0.42, 0.03, 0.25, 0.10, -0.1, 0, 0); // Struts
        }

        // Rear aerodynamic diffuser
        this.diffuser(g, bG + H * 0.15, -L * 0.50, W * 0.90, 4);

        // Quad exhaust tips
        this.disc(g, CHROME, W * 0.25, bG + H * 0.15, -L * 0.52, 0.04, 0.08);
        this.disc(g, CHROME, W * 0.32, bG + H * 0.15, -L * 0.52, 0.04, 0.08);
        this.disc(g, CHROME, -W * 0.25, bG + H * 0.15, -L * 0.52, 0.04, 0.08);
        this.disc(g, CHROME, -W * 0.32, bG + H * 0.15, -L * 0.52, 0.04, 0.08);

        // Racing slick tires on wide axles
        this.axle(g, L * 0.32, W * 1.02, bWy, wr * 0.90, ww * 1.2);
        this.axle(g, -L * 0.32, W * 1.02, bWy, wr * 0.90, ww * 1.3);
        break;
      }
      case 'kansainx': { // Kansai NX (90s MR Sports Car - Honda NSX reference)
        const bG = ground;
        
        // Lower body (wide and very low)
        this.box(g, color, 0, bG + H * 0.28, 0, W, H * 0.22, L * 0.98);

        // Hood (low, cab-forward)
        this.tiltBox(g, color, 0, bG + H * 0.42, L * 0.28, W * 0.94, H * 0.12, L * 0.45, 0.12, 0, 0);
        
        // Rear engine volume (deck)
        this.box(g, color, 0, bG + H * 0.45, -L * 0.32, W * 0.96, H * 0.14, L * 0.36);

        // Integrated flush rear spoiler
        this.tiltBox(g, color, 0, bG + H * 0.53, -L * 0.46, W * 0.96, 0.05, 0.12, -0.05, 0, 0);

        // Cockpit / Greenhouse (fighter-jet style)
        this.addCabinFrame(g, color, DARKTRIM, this.getCabinSpec(type, ground, L, W, H));
        const specKan = this.getCabinSpec(type, ground, L, W, H);
        this.rollCage(g, specKan.y_bot, specKan.y_top - specKan.y_bot, (specKan.z_front_top + specKan.z_rear_top) / 2, specKan.w_top, specKan.z_front_top - specKan.z_rear_top);

        for (let s = -1; s <= 1; s += 2) {
          // Mirrors
          this.box(g, color, s * (W * 0.45), bG + H * 0.52, L * 0.18, 0.10, 0.05, 0.08);
          // Signature side air intakes (mid-engine)
          this.box(g, DARKTRIM, s * (W * 0.49), bG + H * 0.34, -L * 0.15, 0.05, H * 0.18, 0.15);
          // Pop-up headlights seams
          this.box(g, DARKTRIM, s * (W * 0.30), bG + H * 0.48, L * 0.38, 0.20, 0.01, 0.12);
        }

        // Front lip and rear diffuser
        const bumperH = 0.08;
        const bumperY = bG + H * 0.10;
        this.box(g, DARKTRIM, 0, bumperY, L * 0.46, W * 0.90, bumperH, 0.15);
        this.box(g, DARKTRIM, 0, bumperY + 0.02, -L * 0.45, W * 0.95, 0.10, 0.12);
        this.diffuser(g, bumperY + 0.02, -L * 0.47, W * 0.90, 4);

        // Bumper chamfers
        const chamfR = 0.08;
        for (let s = -1; s <= 1; s += 2) {
          this.cylY(g, DARKTRIM, s * (W/2 - chamfR), bumperY, L * 0.46 + 0.075 - chamfR, chamfR, bumperH);
          this.cylY(g, DARKTRIM, s * (W/2 - chamfR), bumperY + 0.02, -L * 0.45 - 0.06 + chamfR, chamfR, 0.10);
        }

        // Exhaust tips (dual, wide set)
        this.disc(g, CHROME, W * 0.35, bG + H * 0.12, -L * 0.50, 0.04, 0.08);
        this.disc(g, CHROME, -W * 0.35, bG + H * 0.12, -L * 0.50, 0.04, 0.08);

        // Staggered wheels (authentic MR stance)
        this.axle(g, L * 0.32, W * 1.0, wy, wr, ww);
        this.axle(g, -L * 0.34, W * 1.0, wy, wr * 1.05, ww * 1.2);
        break;
      }

      case 'apex': { // 90s Legendary Rotary Sports Car - RX-7 FD
        // Lower body (smooth and curved)
        this.box(g, color, 0, ground + H * 0.35, 0, W, H * 0.35, L * 0.98);
        
        // Curved hood (long and low)
        this.tiltBox(g, color, 0, ground + H * 0.50, L * 0.30, W * 0.96, H * 0.15, L * 0.35, 0.2, 0, 0);
        
        // Flush pop-up headlights (closed)
        this.box(g, DARKTRIM, W * 0.35, ground + H * 0.50, L * 0.38, 0.22, 0.02, 0.25);
        this.box(g, DARKTRIM, -W * 0.35, ground + H * 0.50, L * 0.38, 0.22, 0.02, 0.25);

        // Cockpit (bubble canopy)
        this.addCabinFrame(g, color, DARKTRIM, this.getCabinSpec(type, ground, L, W, H));
        const specApex = this.getCabinSpec(type, ground, L, W, H);
        this.rollCage(g, specApex.y_bot, specApex.y_top - specApex.y_bot, (specApex.z_front_top + specApex.z_rear_top) / 2, specApex.w_top, specApex.z_front_top - specApex.z_rear_top);
        
        for (let s = -1; s <= 1; s += 2) {
          // Sleek rounded mirrors
          this.box(g, color, s * (W * 0.48), ground + H * 0.55, L * 0.12, 0.12, 0.08, 0.15);
        }

        // Bumper lip & air intakes
        const bumperH = H * 0.20;
        const bumperY = ground + H * 0.15;
        this.box(g, color, 0, bumperY, L * 0.48, W * 0.96, bumperH, 0.20);
        this.box(g, 0x111111, 0, ground + H * 0.12, L * 0.50, W * 0.70, H * 0.10, 0.10); // central air dam

        // Rear bumper (smooth)
        this.box(g, color, 0, ground + H * 0.20, -L * 0.48, W * 0.96, H * 0.25, 0.18);
        
        // Chamfers for completely smooth look
        const chamfR = 0.10;
        for (let s = -1; s <= 1; s += 2) {
          this.cylY(g, color, s * (W/2 - 0.02 - chamfR), bumperY, L * 0.48 + 0.10 - chamfR, chamfR, bumperH);
          this.cylY(g, color, s * (W/2 - 0.02 - chamfR), ground + H * 0.20, -L * 0.48 - 0.09 + chamfR, chamfR, H * 0.25);
        }
        
        // Exhaust: single large tip on the left (typical tuner style)
        this.disc(g, CHROME, W * 0.35, ground + H * 0.15, -L * 0.52, 0.06, 0.08);

        // Axles / Rims (Deep dish sports)
        this.axle(g, L * 0.32, W * 1.0, wy, wr, ww);
        this.axle(g, -L * 0.30, W * 1.0, wy, wr, ww * 1.2);
        break;
      }


      case 'kanjo': { // FWD Hot Hatch 90s - Kanjo Racer
        const wingY = ground + H * 0.70;
        
        // Base em cunha - nariz baixo
        this.box(g, color, 0, ground + H * 0.22, L * 0.02, W, H * 0.40, L * 0.94);
        
        // Capô liso
        this.tiltBox(g, color, 0, ground + H * 0.42, L * 0.25, W * 0.96, H * 0.12, L * 0.35, 0.15, 0, 0);
        
        // Cabine alta afunilada
        this.addCabinFrame(g, color, DARKTRIM, this.getCabinSpec(type, ground, L, W, H));
        const specKanjo = this.getCabinSpec(type, ground, L, W, H);
        this.rollCage(g, specKanjo.y_bot, specKanjo.y_top - specKanjo.y_bot, (specKanjo.z_front_top + specKanjo.z_rear_top) / 2, specKanjo.w_top, specKanjo.z_front_top - specKanjo.z_rear_top);
        
        for (let s = -1; s <= 1; s += 2) {
          // Para-lamas sutis e saias na cor do carro (assinatura Type R)
          this.box(g, color, s * (W * 0.46), ground + H * 0.22, L * 0.31, 0.08, H * 0.32, L * 0.25);
          this.box(g, color, s * (W * 0.46), ground + H * 0.22, -L * 0.31, 0.08, H * 0.32, L * 0.25);
          this.box(g, color, s * (W / 2 - 0.02), ground - 0.02, 0, 0.10, 0.16, L * 0.50);
          // Retrovisores
          this.box(g, DARKTRIM, s * (W / 2 + 0.08), ground + H * 0.46, L * 0.10, 0.16, 0.10, 0.35);
        }

        // Grade e faróis (fundo escuro)
        this.box(g, DARKTRIM, 0, ground + H * 0.28, L * 0.47, W * 0.88, H * 0.14, 0.05);

        // Bumper dianteiro com tomada de ar
        const frontBumpH = H * 0.16;
        const frontBumpY = ground + H * 0.04;
        this.box(g, DARKTRIM, 0, frontBumpY, L * 0.49, W * 0.98, frontBumpH, 0.22);
        this.box(g, color, 0, ground - 0.08, L * 0.49, W * 1.0, 0.12, 0.30); // Lip na cor
        
        // Difusor traseiro preto
        const rearBumpH = 0.16;
        const rearBumpY = ground + 0.02;
        this.box(g, DARKTRIM, 0, rearBumpY, -L * 0.48, W * 0.96, rearBumpH, 0.16);
        this.diffuser(g, rearBumpY, -L * 0.48, W * 0.96, 3);
        
        // Bumper chamfers
        const chamfR = 0.08;
        for (let s = -1; s <= 1; s += 2) {
          this.cylY(g, DARKTRIM, s * (W/2 - 0.01 - chamfR), frontBumpY, L * 0.49 + 0.11 - chamfR, chamfR, frontBumpH);
          this.cylY(g, color, s * (W/2 - chamfR), ground - 0.08, L * 0.49 + 0.15 - chamfR, chamfR, 0.12); // lip chamfer
          this.cylY(g, DARKTRIM, s * (W/2 - 0.02 - chamfR), rearBumpY, -L * 0.48 - 0.08 + chamfR, chamfR, rearBumpH);
        }

        // Escape único gigante (estilo tuner 90s)
        this.disc(g, CHROME, -W * 0.35, ground + 0.08, -L * 0.51, 0.10, 0.18);
        
        // Asa traseira icônica 
        for (let s = -1; s <= 1; s += 2) {
          this.tiltBox(g, color, s * (W * 0.40), ground + H * 0.65, -L * 0.36, 0.06, 0.22, 0.16, 0.1, 0, 0); // Montantes
        }
        this.box(g, color, 0, wingY, -L * 0.38, W * 0.84, 0.06, 0.22); // Prancha

        // Rodas brancas clássicas
        this.axle(g, L * 0.31, W, wy, wr * 0.95, ww);
        this.axle(g, -L * 0.31, W, wy, wr * 0.95, ww);
        break;
      }

      case 'fuoco':

      // JDM Drift anos 90 (Supra MK4): capô longo e curvo, cabine arredondada, asa
      // traseira gigante e curvada como uma alça, única ponteira de escapamento
      // enorme e faróis horizontais curvos.
      // 1994 Toyota Supra MK4 Turbo (Brian O'Conner 2F2F Spec - 'ronin')
      // Silhueta orgânica com cantos suavizados (cylY), capô TRD ventilado com bulbo central,
      // bodykit Bomex com intercooler de alumínio 3D, entradas de ar laterais traseiras dos freios,
      // asa alta GT APR e ponteira de escapamento N1 cromada.
      case 'ronin': { // Toyota Supra MK4 Tuner (Fast & Furious)
        const wingY = ground + H * 0.84;
        const bodyH = H * 0.38;
        const bodyY = ground + bodyH / 2;

        // 1. Lower Body (Organic Supra Curves)
        this.rbox(g, color, 0, bodyY, L * 0.02, W * 0.98, bodyH, L * 0.92, 0.08);
        this.tiltBox(g, color, 0, bodyY + H * 0.12, L * 0.24, W * 0.94, H * 0.12, L * 0.36, 0.24, 0, 0); // Sloped hood
        this.tiltBox(g, color, 0, bodyY + H * 0.18, L * 0.24, W * 0.36, 0.03, L * 0.32, 0.24, 0, 0); // TRD bulge

        for (let s = -1; s <= 1; s += 2) {
          this.tiltBox(g, DARKTRIM, s * (W * 0.20), bodyY + H * 0.19, L * 0.26, 0.14, 0.025, 0.16, 0.24, 0, 0);
        }

        // Widebody Fenders & Side Intakes
        for (let s = -1; s <= 1; s += 2) {
          this.wheelArchFlare(g, color, s * (W * 0.49), wy, L * 0.32, wr * 1.16, 0.08);
          this.wheelArchFlare(g, color, s * (W * 0.49), wy, -L * 0.30, wr * 1.18, 0.10);

          this.tiltBox(g, DARKTRIM, s * (W * 0.495), ground + H * 0.22, -L * 0.16, 0.03, H * 0.18, 0.14, 0, 0, s * 0.15);
          this.box(g, CHROME, s * (W * 0.496), ground + H * 0.22, -L * 0.16, 0.015, H * 0.16, 0.02);
          this.rbox(g, color, s * (W * 0.49), ground + 0.02, -L * 0.02, 0.08, 0.12, L * 0.60, 0.04);
        }

        // 2. Recessed Cockpit Greenhouse & Pillars (Glass rendered via _buildGlassImpl)
        this.addCabinFrame(g, color, DARKTRIM, this.getCabinSpec(type, ground, L, W, H));



        // 3. TRD Hood Bulge & Vents
        this.tiltBox(g, color, 0, ground + H * 0.45, L * 0.24, W * 0.36, 0.03, L * 0.32, 0.28, 0, 0);
        for (let s = -1; s <= 1; s += 2) {
          this.tiltBox(g, DARKTRIM, s * (W * 0.20), ground + H * 0.45, L * 0.26, 0.14, 0.025, 0.16, 0.28, 0, 0);
        }

        // 4. Bomex Front Bumper & 3D Aluminum Intercooler
        const noseZ = L * 0.48;
        this.box(g, 0x090b10, 0, ground + 0.12, noseZ + 0.01, W * 0.58, 0.16, 0.08);
        this.box(g, 0x8899aa, 0, ground + 0.12, noseZ + 0.015, W * 0.54, 0.14, 0.04);
        this.box(g, CHROME, 0, ground + 0.12, noseZ + 0.02, W * 0.50, 0.03, 0.03);
        for (let s = -1; s <= 1; s += 2) {
          this.disc(g, 0xffdd66, s * (W * 0.38), ground + 0.12, noseZ + 0.02, 0.06, 0.04);
        }
        this.box(g, DARKTRIM, 0, ground + 0.03, noseZ - 0.02, W * 0.98, 0.04, L * 0.12);

        // 5. Rear Fascia & Iconic Hoop Wing
        const rearZ = -L * 0.48;
        this.box(g, 0x111318, 0, ground + H * 0.30, rearZ + 0.01, W * 0.88, H * 0.18, 0.04);
        for (let s = -1; s <= 1; s += 2) {
          this.box(g, color, s * (W * 0.44), ground + H * 0.58, rearZ + 0.08, 0.06, H * 0.38, 0.35);
        }
        this.box(g, color, 0, wingY, rearZ + 0.08, W * 0.92, 0.06, 0.35);

        // Exhaust Cannon N1
        this.disc(g, CHROME, -W * 0.35, ground + 0.06, rearZ - 0.04, 0.10, 0.22);

        this.axle(g, L * 0.30, W, wy, wr, ww, 0xffffff);
        this.axle(g, -L * 0.30, W, wy, wr * 1.02, ww * 1.25, 0xffffff);
        break;
      }
      default:
        return false;
    }
    return true;
  }
}
