import { VehicleType } from '../../../models/types';
import { BodyCtx } from './body-context';
import { BodyTunerCars } from './body-tuners';

export class BodyStreetCars extends BodyTunerCars {
  protected buildStreetBody(type: VehicleType, c: BodyCtx): boolean {
    const { g, S, L, W, H, trim, wr, ww, wy, ground, CHROME, DARKTRIM, color, opt } = c;
    switch (type) {
      case 'hatch': {
        const HEADLIGHT = 0xffffff;
        const TAILLIGHT = 0xff2222;
        
        // Lower body
        const bodyH = H * 0.42;
        const bodyY = ground + bodyH / 2;
        this.rbox(g, color, 0, bodyY, 0, W, bodyH, L * 0.96, 0.06); // corpo leve arredondado
        
        // Bumpers (DARKTRIM wrap-around)
        const bumperH = 0.16;
        const bumperY = ground + bumperH / 2;
        this.box(g, DARKTRIM, 0, bumperY, L * 0.485, W * 1.01, bumperH, 0.15);
        this.box(g, DARKTRIM, 0, bumperY, -L * 0.485, W * 1.01, bumperH, 0.15);
        
        // Bumper chamfers (cylY)
        const chamfR = 0.08;
        for (let s = -1; s <= 1; s += 2) {
          this.cylY(g, DARKTRIM, s * (W/2 + 0.005 - chamfR), bumperY, L * 0.485 - chamfR, chamfR, bumperH);
          this.cylY(g, DARKTRIM, s * (W/2 + 0.005 - chamfR), bumperY, -L * 0.485 + chamfR, chamfR, bumperH);
        }
        
        // Front Grille & Headlights
        this.box(g, DARKTRIM, 0, bodyY + 0.12, L * 0.485, W * 0.85, 0.10, 0.05); // Grille
        for(let s = -1; s <= 1; s+=2) {
            this.box(g, HEADLIGHT, s * W * 0.32, bodyY + 0.12, L * 0.49, 0.16, 0.08, 0.02);
            // Taillights
            this.box(g, TAILLIGHT, s * W * 0.32, bodyY + 0.12, -L * 0.49, 0.16, 0.10, 0.02);
        }
        
        // Side Trim Line
        this.box(g, DARKTRIM, 0, bodyY, 0, W * 1.015, 0.04, L * 0.96);
        
        // Fenders (Wheel arches protruding slightly)
        for(let s = -1; s <= 1; s+=2) {
           this.box(g, color, s * W * 0.505, bodyY - 0.08, L * 0.30, 0.04, 0.16, 0.45);
           this.box(g, color, s * W * 0.505, bodyY - 0.08, -L * 0.30, 0.04, 0.16, 0.45);
        }
        
        // Cabin (tapered)
        this.addCabinFrame(g, color, DARKTRIM, this.getCabinSpec(type, ground, L, W, H));
        const specHatch = this.getCabinSpec(type, ground, L, W, H);
        this.box(g, DARKTRIM, W * 0.25, specHatch.y_top + 0.042, (specHatch.z_front_top + specHatch.z_rear_top) / 2, 0.02, 0.015, (specHatch.z_front_top - specHatch.z_rear_top) * 0.85);
        this.box(g, DARKTRIM, -W * 0.25, specHatch.y_top + 0.042, (specHatch.z_front_top + specHatch.z_rear_top) / 2, 0.02, 0.015, (specHatch.z_front_top - specHatch.z_rear_top) * 0.85);

        // Arcos alinhados às rodas reais (attachWheels else: eixo ±0.31L, x=W*1.02/2 - ww*0.12)
        for (let s = -1; s <= 1; s += 2) {
          const ax = s * (W * 1.02 * 0.5 - ww * 0.12);
          this.arch(g, color, ax, wy, L * 0.31, wr * 1.16, 0.08);
          this.arch(g, color, ax, wy, -L * 0.31, wr * 1.16, 0.08);
        }

        // Tires
        this.axle(g, L * 0.30, W * 1.0, wy, wr, ww); 
        this.axle(g, -L * 0.30, W * 1.0, wy, wr, ww);
        break;
      }
      
      case 'pickup': {
        this.buildPickupS10Bezier(g, type, color, ground, L, W, H, wy, wr, ww, opt);
        break;
      }

      case 'taxi': { // Toyota Corolla E210 Hybrid Taxi Design (Com cantos arredondados e plotagem oficial)
        const taxiYellow = 0xffd23f;
        const navyStripe = 0x0f2a4a;
        const bodyH = H * 0.36;
        const bodyY = ground + bodyH / 2;

        // Base principal da lataria (cantos arredondados reais via rbox — modelo kaido)
        this.rbox(g, taxiYellow, 0, bodyY, -L * 0.02, W, bodyH, L * 0.90, 0.07);

        // Capô aerodinâmico curvado (Toyota Corolla E210 slope)
        this.tiltBox(g, taxiYellow, 0, bodyY + H * 0.11, L * 0.26, W * 0.92, H * 0.13, L * 0.36, 0.16, 0, 0);

        // Para-choque dianteiro arredondado com grade trapezoidal Corolla
        const bumperH = H * 0.18;
        const bumperY = ground + bumperH / 2;
        const bumpR = 0.15;
        this.box(g, taxiYellow, 0, bumperY, L * 0.46, W - bumpR * 0.4, bumperH, 0.16);

        // Moldura trapezoidal da grade frontal Corolla e splitter inferior
        this.box(g, DARKTRIM, 0, bumperY - 0.01, L * 0.465, W * 0.72, H * 0.17, 0.10);
        this.box(g, DARKTRIM, 0, bumperY - 0.03, L * 0.475, W * 0.92, 0.04, 0.14); // Front lip

        // Cantos arredondados do para-choque dianteiro e traseiro
        for (let s = -1; s <= 1; s += 2) {
          this.cylY(g, taxiYellow, s * (W / 2 - bumpR), bumperY, L * 0.46 - bumpR, bumpR, bumperH);
          this.cylY(g, taxiYellow, s * (W / 2 - bumpR), bumperY, -L * 0.46 + bumpR, bumpR, bumperH);
          // Entradas de ar do farol de neblina nos cantos
          this.cylY(g, DARKTRIM, s * (W * 0.36), bumperY - 0.02, L * 0.468, 0.07, H * 0.10);
        }

        // Emblema Toyota Hybrid Frontal (Círculo azul com aro cromado)
        this.disc(g, CHROME, 0, bodyY + H * 0.10, L * 0.47, 0.075, 0.04);
        this.disc(g, 0x0055ff, 0, bodyY + H * 0.10, L * 0.473, 0.055, 0.04);

        // Friso frontal de conexão cromado
        this.box(g, CHROME, 0, bodyY + H * 0.10, L * 0.462, W * 0.82, 0.03, 0.05);

        // PLOTAGEM DE TÁXI: Faixa Lateral Azul Marinho (Navy Blue) na linha de cintura
        for (let s = -1; s <= 1; s += 2) {
          // Faixa horizontal azul marinho que percorre as portas
          this.tiltBox(g, navyStripe, s * (W / 2 + 0.005), bodyY + H * 0.08, L * 0.02, 0.025, H * 0.09, L * 0.88, 0, 0, 0);
          
          // Brasão/Decalque de identificação do táxi na porta dianteira (fundo branco + logotipo verde/azul)
          this.box(g, 0xffffff, s * (W / 2 + 0.012), bodyY + H * 0.08, L * 0.06, 0.02, 0.10, 0.14);
          this.box(g, 0x008844, s * (W / 2 + 0.015), bodyY + H * 0.08, L * 0.06, 0.022, 0.06, 0.08);

          // Retrovisores no tom do táxi
          this.box(g, taxiYellow, s * (W * 0.48), ground + H * 0.52, L * 0.10, 0.12, 0.08, 0.12);
        }

        // Tampa do porta-malas do Corolla Sedan
        this.tiltBox(g, taxiYellow, 0, bodyY + H * 0.14, -L * 0.34, W * 0.90, H * 0.10, L * 0.26, -0.12, 0, 0);

        // Cabine fluida e arredondada (Greenhouse)
        const specTaxi = this.getCabinSpec(type, ground, L, W, H);
        this.addCabinFrame(g, taxiYellow, DARKTRIM, specTaxi);

        // Difusor traseiro e para-choque
        this.diffuser(g, bumperY, -L * 0.46, W * 0.88, 3);

        // Luminoso de Táxi Aerodinâmico no Teto
        const taxiRoofY = specTaxi.y_top + 0.04;
        const taxiZ = (specTaxi.z_front_top + specTaxi.z_rear_top) / 2;
        this.box(g, DARKTRIM, 0, taxiRoofY + 0.02, taxiZ, 0.28, 0.03, 0.14);
        this.box(g, taxiYellow, 0, taxiRoofY + 0.07, taxiZ, 0.36, 0.08, 0.16);
        for (let s = -1; s <= 1; s += 2) {
          this.cylY(g, taxiYellow, s * 0.18, taxiRoofY + 0.07, taxiZ, 0.08, 0.08);
        }
        this.box(g, DARKTRIM, 0, (specTaxi.y_bot + specTaxi.y_top) / 2 + 0.07, -L * 0.04 + 0.082, 0.32, 0.04, 0.01);
        this.box(g, DARKTRIM, 0, (specTaxi.y_bot + specTaxi.y_top) / 2 + 0.07, -L * 0.04 - 0.082, 0.32, 0.04, 0.01);

        // Arcos alinhados às rodas reais (attachWheels else: eixo ±0.31L, x=W*1.02/2 - ww*0.12)
        for (let s = -1; s <= 1; s += 2) {
          const ax = s * (W * 1.02 * 0.5 - ww * 0.12);
          this.arch(g, taxiYellow, ax, wy, L * 0.31, wr * 1.16, 0.08);
          this.arch(g, taxiYellow, ax, wy, -L * 0.31, wr * 1.16, 0.08);
        }

        // Rodas de liga leve com pneu preto e roda branca (Regra de NPC / Taxi)
        this.axle(g, L * 0.31, W * 0.98, wy, wr, ww, 0xffffff);
        this.axle(g, -L * 0.31, W * 0.98, wy, wr, ww, 0xffffff);
        break;
      }

      case 'sedan': {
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

        // 1. Single extruded profile per car — no stacked boxes
        this.extrudeShapeProfile(
          g, color,
          (s) => {
            s.moveTo(noseZ, sillY);
            // Front bumper curving smoothly into hood
            s.quadraticCurveTo(noseZ + 0.02, (sillY + hoodY) * 0.5, noseZ - 0.02, hoodY);
            // Hood line curving smoothly to cowl
            s.quadraticCurveTo(cowlZ + 0.10, hoodY, cowlZ, hoodY);
            // Windshield curving smoothly into roof
            s.bezierCurveTo(cowlZ - 0.06, hoodY + 0.08, roofFZ + 0.06, roofY, roofFZ, roofY);
            // Roof crown
            s.quadraticCurveTo((roofFZ + roofRZ) * 0.5, roofY + 0.02, roofRZ, roofY);
            // Rear window curving smoothly into trunk deck
            s.bezierCurveTo(roofRZ - 0.08, roofY - 0.04, deckZ + 0.08, beltY, deckZ, beltY);
            // Trunk deck curving into tail
            s.quadraticCurveTo(tailZ + 0.05, beltY, tailZ, beltY * 0.95);
            // Rear bumper curving down to sill
            s.quadraticCurveTo(tailZ - 0.02, (beltY + sillY) * 0.5, tailZ, sillY);

            // 2. Wheel arches cutout in silhouette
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

        // 3. Glasshouse as a second, narrower extruded profile (W * 0.86 creating the shoulder)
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

        // 4. Structural pillars on top of the glass
        const pillX = W * 0.86 * 0.5;
        for (const s of [-1, 1]) {
          // A-pillar from (cowlZ, beltY) to (roofFZ, roofY)
          this.addPillarBeam(g, color, [s * pillX, beltY, cowlZ], [s * pillX, roofY, roofFZ], 0.06, 0.05);
          // C-pillar from (deckZ, beltY) to (roofRZ, roofY)
          this.addPillarBeam(g, color, [s * pillX, beltY, deckZ], [s * pillX, roofY, roofRZ], 0.10, 0.05);
          // B-pillar dark, vertical, at the midpoint
          const midZ = (roofFZ + roofRZ) * 0.5;
          this.addPillarBeam(g, DARKTRIM, [s * pillX, beltY, midZ], [s * pillX, roofY, midZ], 0.04, 0.04);
        }

        // 5. Fill the shoulder gap between glass (W * 0.86) and body (W * 0.94)
        for (const s of [-1, 1]) {
          this.box(g, color, s * W * 0.45, (sillY + beltY) * 0.5, (cowlZ + deckZ) * 0.5, 0.04, beltY - sillY, cowlZ - deckZ);
        }

        // 6. Taper the roof and rear
        const roofLen = roofFZ - roofRZ;
        const roofMidZ = (roofFZ + roofRZ) * 0.5;
        for (const s of [-1, 1]) {
          this.box(g, color, s * (W * 0.86 * 0.5), roofY, roofMidZ, 0.04, 0.03, roofLen);
        }

        // 8. Wheels and functional axles
        this.axle(g, frontWheelZ, W, wy, wr, ww, 0xc3ccdf);
        this.axle(g, rearWheelZ, W, wy, wr, ww, 0xc3ccdf);
        break;
      }
      
      case 'interceptor': {
        const HEADLIGHT = 0xffffff;
        const TAILLIGHT = 0xff2222;
        
        // Lower body
        const bodyH = H * 0.35;
        const bodyY = ground + bodyH / 2;
        this.rbox(g, color, 0, bodyY, 0, W, bodyH, L * 0.96, 0.05); // cantos levemente arredondados
        
        // Decalques empilhados na lataria inferior
        // Capô branco: offset Y = +0.005, X = +0.01, L = +0.01
        this.box(g, 0xf2f5ff, 0, bodyY + bodyH/2 + 0.005, L * 0.30, W + 0.01, 0.02, L * 0.30);
        
        // Porta branca (Layer 1): offset X = +0.006
        for (let s = -1; s <= 1; s += 2) this.box(g, 0xf2f5ff, s * (W/2 + 0.006), bodyY, -L * 0.05, 0.04, bodyH * 0.8, L * 0.46);
        
        // Faixa escura (Layer 2): offset X = +0.012
        this.box(g, 0x0d1018, 0, bodyY, -L * 0.05, W + 0.024, 0.22, L * 0.48);
        
        // Faixa azul (Layer 3): offset X = +0.018
        this.box(g, 0x2f6bff, 0, bodyY + 0.10, -L * 0.05, W + 0.036, 0.09, L * 0.30);
        
        // Push Bumpers (DARKTRIM wrap-around)
        const bumperH = 0.16;
        const bumperY = ground + bumperH / 2;
        this.box(g, DARKTRIM, 0, bumperY, L * 0.485, W * 1.01, bumperH, 0.15);
        this.box(g, DARKTRIM, 0, bumperY, -L * 0.485, W * 1.01, bumperH, 0.15);
        
        // Bumper chamfers (cylY)
        const chamfR = 0.08;
        for (let s = -1; s <= 1; s += 2) {
          this.cylY(g, DARKTRIM, s * (W/2 + 0.005 - chamfR), bumperY, L * 0.485 - chamfR, chamfR, bumperH);
          this.cylY(g, DARKTRIM, s * (W/2 + 0.005 - chamfR), bumperY, -L * 0.485 + chamfR, chamfR, bumperH);
          
          // Fenders
          this.box(g, color, s * W * 0.505, bodyY - 0.05, L * 0.30, 0.04, 0.16, 0.45);
          this.box(g, color, s * W * 0.505, bodyY - 0.05, -L * 0.30, 0.04, 0.16, 0.45);
        }
        
        // Extra Push Bar at Front (Interceptor style)
        this.box(g, DARKTRIM, 0, bumperY + 0.05, L * 0.52, W * 0.4, bumperH * 1.5, 0.08); // Barra horizontal
        for(let s = -1; s <= 1; s+=2) {
          this.cylY(g, DARKTRIM, s * W * 0.15, bumperY + 0.10, L * 0.54, 0.025, 0.3); // Hastes verticais cilíndricas
        }
        
        // Front Grille & Headlights
        this.box(g, DARKTRIM, 0, bodyY + 0.12, L * 0.485, W * 0.85, 0.10, 0.05); // Grille
        for(let s = -1; s <= 1; s+=2) {
            this.box(g, HEADLIGHT, s * W * 0.32, bodyY + 0.12, L * 0.49, 0.18, 0.08, 0.02);
            this.box(g, TAILLIGHT, s * W * 0.32, bodyY + 0.12, -L * 0.49, 0.18, 0.08, 0.02);
        }
        
        // Cabin (tapered)
        const specInter = this.getCabinSpec(type, ground, L, W, H);
        this.addCabinFrame(g, color, DARKTRIM, specInter);
        
        // Spotlight pods on A-pillars
        for (let s = -1; s <= 1; s += 2) {
          this.disc(g, CHROME, s * (W * 0.48), specInter.y_bot + 0.05, specInter.z_front_bot, 0.05, 0.06);
        }
        
        // Sirenes Aerodinâmicas no teto (Giroflex V-shape)
        const interRoofY = specInter.y_top + 0.04;
        const interRoofZ = (specInter.z_front_top + specInter.z_rear_top) / 2;
        this.box(g, DARKTRIM, 0, interRoofY + 0.02, interRoofZ, W * 0.60, 0.02, 0.08); // Rack
        this.tiltBox(g, 0xff0000, W * 0.20, interRoofY + 0.04, interRoofZ, 0.20, 0.04, 0.12, 0.1, 0, 0); // Vermelho
        this.tiltBox(g, 0x00ffff, -W * 0.20, interRoofY + 0.04, interRoofZ, 0.20, 0.04, 0.12, 0.1, 0, 0); // Azul

        // Tires
        this.axle(g, L * 0.30, W * 1.0, wy, wr, ww); 
        this.axle(g, -L * 0.30, W * 1.0, wy, wr, ww);
        break;
      }
      default:
        return false;
    }
    return true;
  }
}
