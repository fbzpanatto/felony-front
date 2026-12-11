import { VehicleType } from '../../../models/types';
import { BodyCtx } from './body-context';
import { BodySportCars } from './body-sport';

export class BodyTunerCars extends BodySportCars {
  protected buildTunerBody(type: VehicleType, c: BodyCtx): boolean {
    const { g, S, L, W, H, trim, wr, ww, wy, ground, CHROME, DARKTRIM, color, opt } = c;
    switch (type) {
      case 'shogun': { // Rally AWD (WRX/Evo) - Sedan agressivo
        this.box(g, color, 0, ground + H * 0.22, 0, W, H * 0.42, L * 0.98);
        this.tiltBox(g, color, 0, ground + H * 0.44, L * 0.24, W * 0.94, H * 0.16, L * 0.30, 0.2, 0, 0); // Capô
        
        this.addCabinFrame(g, color, DARKTRIM, this.getCabinSpec(type, ground, L, W, H));
        const specSho = this.getCabinSpec(type, ground, L, W, H);
        this.rollCage(g, specSho.y_bot, specSho.y_top - specSho.y_bot, (specSho.z_front_top + specSho.z_rear_top) / 2, specSho.w_top, specSho.z_front_top - specSho.z_rear_top);
        
        // Bumpers
        const bumperH = H * 0.20;
        const bumperY = ground + H * 0.15;
        const chamfR = 0.08;
        for (let s = -1; s <= 1; s += 2) {
          this.cylY(g, color, s * (W/2 - chamfR), bumperY, L * 0.49 - chamfR, chamfR, bumperH);
          this.cylY(g, color, s * (W/2 - chamfR), bumperY, -L * 0.49 + chamfR, chamfR, bumperH);
          // Rally mud flaps
          this.box(g, 0x111111, s * (W * 0.48), ground + 0.10, -L * 0.42, 0.02, 0.20, 0.18);
        }

        // Diffuser
        this.diffuser(g, bumperY, -L * 0.49, W * 0.95, 4);

        // Scoop no capô (clássico Subaru)
        this.tiltBox(g, DARKTRIM, 0, ground + H * 0.48, L * 0.18, W * 0.35, 0.06, 0.12, -0.2, 0, 0);
        // Decalque de Rally 98 (Faixas amarelas nas portas)
        this.box(g, 0xffd700, 0, ground + H * 0.25, 0, W * 1.01, H * 0.12, L * 0.45);
        // Asa reta alta
        for(let s = -1; s <= 1; s += 2) this.tiltBox(g, color, s*(W*0.42), ground + H*0.6, -L*0.42, 0.04, 0.30, 0.14, 0, 0, s*0.1);
        this.box(g, color, 0, ground + H * 0.75, -L * 0.44, W * 0.95, 0.05, 0.16);
        // Arcos alinhados às rodas reais (attachWheels shogun/ronin: eixo ±0.31L)
        for (let s = -1; s <= 1; s += 2) {
          this.arch(g, color, s * (W * 1.06 * 0.5 - ww * 1.15 * 0.12), wy, L * 0.31, wr * 1.16, 0.09);
          this.arch(g, color, s * (W * 1.07 * 0.5 - ww * 1.20 * 0.12), wy, -L * 0.31, wr * 1.16, 0.09);
        }
        this.axle(g, L * 0.30, W, wy, wr, ww, 0xd4af37);
        this.axle(g, -L * 0.30, W, wy, wr, ww, 0xd4af37);
        break;
      }
      case 'charger69': { // Muscle Raiz (Dodge Charger) - Reto, enorme e longo
        this.box(g, color, 0, ground + H * 0.22, 0, W, H * 0.38, L * 0.98);
        this.box(g, color, 0, ground + H * 0.42, L * 0.22, W * 0.98, H * 0.08, L * 0.42); // Capô longo
        this.box(g, color, 0, ground + H * 0.42, -L * 0.32, W * 0.96, H * 0.08, L * 0.30); // Porta-malas
        
        this.addCabinFrame(g, color, DARKTRIM, this.getCabinSpec(type, ground, L, W, H));
        
        // Bumpers (chrome)
        const bumperH = 0.12;
        const bumperY = ground + H * 0.15;
        this.box(g, CHROME, 0, bumperY, L * 0.49, W * 1.0, bumperH, 0.10);
        this.box(g, CHROME, 0, bumperY, -L * 0.49, W * 1.0, bumperH, 0.10);
        
        const chamfR = 0.06;
        for (let s = -1; s <= 1; s += 2) {
          this.cylY(g, CHROME, s * (W/2 - chamfR), bumperY, L * 0.49 + 0.05 - chamfR, chamfR, bumperH);
          this.cylY(g, CHROME, s * (W/2 - chamfR), bumperY, -L * 0.49 - 0.05 + chamfR, chamfR, bumperH);
        }

        // Blower do supercharger saindo do capô com borboletas vermelhas
        this.box(g, CHROME, 0, ground + H * 0.52, L * 0.28, W * 0.25, 0.18, 0.22);
        this.box(g, 0xcc0000, 0, ground + H * 0.58, L * 0.29, W * 0.22, 0.06, 0.04);
        
        // Escapamento duplo lateral de saída rápida
        for (let s = -1; s <= 1; s += 2) {
          this.disc(g, CHROME, s * (W * 0.48), ground + H * 0.10, -L * 0.35, 0.05, 0.10);
        }

        // Rodas de perfil alto
        this.axle(g, L * 0.32, W, wy, wr, ww);
        this.axle(g, -L * 0.32, W, wy, wr * 1.1, ww * 1.2);
        break;
      }
      case 'tofu86': { // AE86 Sprinter Trueno Fujiwara Tofu Shop Panda Livery
        const bodyWhite = 0xffffff;
        const TRIM = 0x111318;
        const bodyH = H * 0.38;
        const bodyY = ground + bodyH / 2;

        // 1. Lower Body in Pure White
        this.rbox(g, bodyWhite, 0, bodyY, 0, W * 0.96, bodyH, L * 0.96, 0.06);

        // Carbon Black Hood
        this.tiltBox(g, TRIM, 0, bodyY + H * 0.14, L * 0.25, W * 0.92, H * 0.12, L * 0.40, 0.18, 0, 0);

        // Pop-Up Headlight Pods
        for (let s = -1; s <= 1; s += 2) {
          this.tiltBox(g, TRIM, s * (W * 0.27), bodyY + H * 0.20, L * 0.32, 0.26, 0.08, 0.22, 0.18, 0, 0);
          this.box(g, 0xffffdd, s * (W * 0.27), bodyY + H * 0.20, L * 0.42, 0.22, 0.07, 0.02);
          this.box(g, TRIM, s * (W * 0.27), bodyY + H * 0.18, L * 0.32, 0.28, 0.02, 0.04);

          this.wheelArchFlare(g, TRIM, s * (W * 0.47), wy, L * 0.31, wr * 1.14, 0.06);
          this.wheelArchFlare(g, TRIM, s * (W * 0.47), wy, -L * 0.31, wr * 1.14, 0.06);
        }

        // Trueno Grille & Yellow Fog Lights
        const noseZ = L * 0.47;
        this.box(g, TRIM, 0, ground + H * 0.26, noseZ, W * 0.88, 0.12, 0.05);
        this.box(g, CHROME, 0, ground + H * 0.26, noseZ + 0.01, 0.22, 0.04, 0.02);
        for (let s = -1; s <= 1; s += 2) {
          this.box(g, 0xff8800, s * (W * 0.42), ground + H * 0.26, noseZ + 0.005, 0.12, 0.06, 0.03);
          this.disc(g, 0xffcc00, s * (W * 0.24), ground + H * 0.14, noseZ + 0.008, 0.07, 0.04);
        }

        // Panda Two-Tone Skirts & Bumpers
        this.box(g, TRIM, 0, ground + 0.08, 0, W * 0.98, 0.15, L * 0.96);
        this.box(g, TRIM, 0, ground + H * 0.38, 0, W * 0.99, 0.03, L * 0.94);

        const bumperH = H * 0.20;
        const bumperY = ground + bumperH / 2;
        this.box(g, TRIM, 0, bumperY, L * 0.475, W * 0.98, bumperH, 0.14);
        this.box(g, TRIM, 0, bumperY, -L * 0.475, W * 0.98, bumperH, 0.14);
        this.diffuser(g, bumperY, -L * 0.475, W * 0.90, 3);

        // 2. Recessed Hatchback Cabin Greenhouse & Clear Windows
        this.addCabinFrame(g, bodyWhite, TRIM, this.getCabinSpec(type, ground, L, W, H));

        this.axle(g, L * 0.28, W * 0.98, wy, wr, ww, 0x222630);
        this.axle(g, -L * 0.28, W * 1.02, wy, wr * 1.05, ww * 1.25, 0x222630);
        break;
      }
      case 'countach': { // Lamborghini Countach LP5000 QV Wedge Redesign
        const bodyH = H * 0.36;
        const bodyY = ground + bodyH / 2;
        const bumperH = 0.12;
        const bumperY = ground + bumperH / 2;

        // Base ultra-baixa do chassi e para-choque chin splitter dianteiro
        this.box(g, DARKTRIM, 0, ground + 0.05, L * 0.47, W * 0.98, 0.08, 0.16); // Front chin splitter
        this.box(g, color, 0, bodyY, -L * 0.02, W * 0.96, bodyH, L * 0.92); // Base central

        // Nariz em cunha afunilado até a frente (Classic Gandini Low Wedge Profile)
        this.tiltBox(g, color, 0, ground + H * 0.22, L * 0.30, W * 0.92, H * 0.18, L * 0.32, 0.20, 0, 0);

        // Pods de faróis escamoteáveis no capô
        for (let s = -1; s <= 1; s += 2) {
          this.tiltBox(g, color, s * (W * 0.27), ground + H * 0.28, L * 0.26, 0.24, 0.04, 0.20, 0.20, 0, 0);
          this.box(g, DARKTRIM, s * (W * 0.27), ground + H * 0.26, L * 0.32, 0.22, 0.02, 0.04); // Costura do pop-up
        }

        // Para-choques traseiro e difusor de 4 aletas
        this.box(g, DARKTRIM, 0, bumperY, -L * 0.48, W * 0.98, bumperH, 0.14);
        this.diffuser(g, bumperY, -L * 0.48, W * 0.92, 4);

        // Cantos arredondados do para-choque
        const chamfR = 0.09;
        for (let s = -1; s <= 1; s += 2) {
          this.cylY(g, DARKTRIM, s * (W / 2 - chamfR), bumperY, L * 0.47 - chamfR, chamfR, bumperH);
          this.cylY(g, DARKTRIM, s * (W / 2 - chamfR), bumperY, -L * 0.48 + chamfR, chamfR, bumperH);
        }

        // Cabine super baixa e para-brisa contínuo proeminente
        this.addCabinFrame(g, color, DARKTRIM, this.getCabinSpec(type, ground, L, W, H));
        this.box(g, DARKTRIM, 0, ground + H * 0.40, L * 0.22, W * 0.84, 0.03, 0.04); // Base dos limpadores

        for (let s = -1; s <= 1; s += 2) {
          this.box(g, color, s * (W * 0.48), ground + H * 0.50, L * 0.06, 0.10, 0.06, 0.10); // Retrovisores wedge
        }

        // Traseira do motor V12 e grelhas de ventilação
        this.box(g, color, 0, bodyY + H * 0.16, -L * 0.22, W * 0.98, H * 0.34, L * 0.44);
        for (let i = 0; i < 5; i++) {
          this.box(g, DARKTRIM, 0, bodyY + H * 0.33, -L * 0.10 - i * 0.06, W * 0.44, 0.025, 0.04);
        }

        // Entradas de ar laterais NACA (Scissor door NACA intakes) & C-Pillar Air Scoops
        for (let s = -1; s <= 1; s += 2) {
          // Duto lateral triangular NACA em preto fosco
          this.tiltBox(g, DARKTRIM, s * (W / 2 + 0.005), bodyY + H * 0.12, -L * 0.08, 0.03, H * 0.22, L * 0.32, -0.15, 0, 0);
          // Caixas de captação superior sobre os ombros traseiros (Roof scoops)
          this.box(g, DARKTRIM, s * (W * 0.39), ground + H * 0.38 + 0.02, -L * 0.22, 0.16, 0.14, 0.28);
          this.box(g, color, s * (W * 0.39), ground + H * 0.38 + 0.09, -L * 0.22, 0.14, 0.02, 0.26);
          // Para-lamas traseiros musculosos e largos (Wide arch flares)
          this.box(g, color, s * (W / 2 + 0.015), bodyY - 0.02, -L * 0.28, 0.05, H * 0.24, 0.54);
          this.box(g, color, s * (W / 2 + 0.01), bodyY - 0.04, L * 0.28, 0.04, H * 0.20, 0.48);
        }

        // Aerofólio Traseiro Icônico Countach em "V"
        const wingY = bodyY + H * 0.54;
        for (let s = -1; s <= 1; s += 2) {
          this.tiltBox(g, color, s * (W * 0.40), bodyY + H * 0.40, -L * 0.40, 0.06, 0.30, 0.22, -0.10, 0, s * 0.22);
        }
        this.box(g, color, 0, wingY, -L * 0.42, W * 0.96, 0.04, 0.22); // Prancha superior
        this.box(g, DARKTRIM, 0, wingY - 0.01, -L * 0.42, W * 0.30, 0.02, 0.20); // Miolo recortado

        // Escapamento Quadruplo Cromado
        for (let s = -1; s <= 1; s += 2) {
          this.disc(g, CHROME, s * (W * 0.26), ground + 0.12, -L * 0.47, 0.05, 0.08);
          this.disc(g, CHROME, s * (W * 0.38), ground + 0.12, -L * 0.47, 0.05, 0.08);
        }

        // Rodas brutais com traseiras super-largas (pneu preto e roda branca)
        this.axle(g, L * 0.30, W * 0.98, wy, wr, ww, 0xffffff);
        this.axle(g, -L * 0.30, W * 1.02, wy * 1.08, wr * 1.14, ww * 1.4, 0xffffff);
        break;
      }
      case 'dmc': { // DeLorean (Aço escovado)
        this.box(g, color, 0, ground + H * 0.20, 0, W, H * 0.28, L * 0.96);
        this.tiltBox(g, color, 0, ground + H * 0.38, L * 0.24, W * 0.96, H * 0.14, L * 0.40, 0.2, 0, 0); // Capô plano
        this.box(g, color, 0, ground + H * 0.38, -L * 0.26, W * 0.96, H * 0.14, L * 0.40); // Motor traseiro
        
        this.addCabinFrame(g, color, DARKTRIM, this.getCabinSpec(type, ground, L, W, H));
        
        // Persianas escurecidas sobre a traseira
        for (let i = 0; i < 4; i++) {
          this.box(g, DARKTRIM, 0, ground + H * 0.38 + (i * 0.05), -L * 0.20 - (i * 0.04), W * 0.74, 0.02, 0.05);
        }
        
        // Bumpers escuros (plástico)
        const bumperH = 0.12;
        const bumperY = ground + H * 0.12;
        this.box(g, DARKTRIM, 0, bumperY, L * 0.48, W * 0.98, bumperH, 0.12);
        this.box(g, DARKTRIM, 0, bumperY, -L * 0.48, W * 0.98, bumperH, 0.12);
        
        const chamfR = 0.08;
        for (let s = -1; s <= 1; s += 2) {
          this.cylY(g, DARKTRIM, s * (W/2 - chamfR), bumperY, L * 0.48 + 0.06 - chamfR, chamfR, bumperH);
          this.cylY(g, DARKTRIM, s * (W/2 - chamfR), bumperY, -L * 0.48 - 0.06 + chamfR, chamfR, bumperH);
        }

        // Linha lateral preta clássica do DMC
        this.box(g, DARKTRIM, 0, ground + H * 0.30, 0, W * 1.02, 0.08, L * 0.94);
        this.axle(g, L * 0.32, W, wy, wr, ww);
        this.axle(g, -L * 0.32, W, wy, wr, ww);
        break;
      }

      
      case 'esprit':
        // A carroceria esportiva clássica de cunha (Lotus Esprit)
        this.box(g, color, 0, ground + H * 0.22, -L * 0.04, W, H * 0.42, L * 0.94); // Corpo principal levemente recuado
        this.tiltBox(g, color, 0, ground + H * 0.44, L * 0.20, W * 0.92, H * 0.16, L * 0.34, 0.16, 0, 0); // Capô superior (cunha)
        
        const bumperH = H * 0.15;
        const bumperY = ground + H * 0.12;
        this.tiltBox(g, color, 0, bumperY, L * 0.45, W * 0.92, bumperH, L * 0.08, -0.25, 0, 0);  // "Arredondamento" (chanfro) inferior do para-choque
        this.box(g, DARKTRIM, 0, ground + H * 0.05, L * 0.45, W * 0.92, 0.06, 0.10); // Lip inferior
        
        const chamfR = 0.10;
        for (let s = -1; s <= 1; s += 2) {
          this.cylY(g, color, s * (W/2 - 0.02 - chamfR), bumperY, L * 0.45 + 0.04 - chamfR, chamfR, bumperH);
        }

        this.addCabinFrame(g, color, DARKTRIM, this.getCabinSpec(type, ground, L, W, H));         
        for (let s = -1; s <= 1; s += 2) {
          this.box(g, DARKTRIM, s * (W / 2 + 0.09), ground + H * 0.42, L * 0.10, 0.20, 0.12, 0.42);   
          this.box(g, DARKTRIM, s * (W / 2 - 0.02), ground - 0.02, 0, 0.13, 0.22, L * 0.62);          
        }
        this.box(g, DARKTRIM, 0, ground + H * 0.70, -L * 0.46, W * 0.84, 0.08, 0.42); // Spoiler da tampa do motor central                
        for (let s = -1; s <= 1; s += 2) this.box(g, DARKTRIM, s * 0.30, ground + H * 0.62, -L * 0.46, 0.09, 0.20, 0.30);
        for (let s = -1; s <= 1; s += 2) this.box(g, CHROME, s * 0.42, ground - 0.06, -L * 0.51, 0.20, 0.20, 0.26); // Escapes duplos
        this.box(g, trim, 0, ground + H * 0.23, 0, W * 1.005, H * 0.10, L * 0.9);                     
        this.axle(g, L * 0.31, W, wy, wr, ww); 
        this.axle(g, -L * 0.31, W, wy, wr * 1.06, ww * 1.15); // Pneus traseiros levemente maiores para o motor central
        break;
      
      // Cupê JDM de rua: capô comprido e baixo, cabine curta e recuada, para-lamas
      // traseiros alargados e asa alta. A pintura é branca com DUAS faixas centrais
      // azuis: elas não são textura, são chapas finas (2% da altura) apoiadas em cima
      // de cada painel — capô, teto, tampa e asa —, então acompanham o desnível da
      // carroceria em vez de atravessá-la.
      case 'kaido': { // Nissan Skyline GT-R R34 (Brian O'Conner 2 Fast 2 Furious C-West N1 Spec)
        const wingY = ground + H * 0.78;
        const bodyH = H * 0.38;
        const bodyY = ground + bodyH / 2;

        // 1. Lower Body (GT-R Muscular Beltline & Hood)
        this.rbox(g, color, 0, bodyY, -L * 0.02, W * 0.98, bodyH, L * 0.96, 0.08);
        this.tiltBox(g, color, 0, bodyY + H * 0.12, L * 0.28, W * 0.94, H * 0.12, L * 0.42, 0.12, 0, 0); // Hood slope
        this.box(g, color, 0, bodyY + H * 0.18, L * 0.28, W * 0.38, 0.04, L * 0.38); // Power dome

        for (let s = -1; s <= 1; s += 2) {
          this.box(g, DARKTRIM, s * 0.22, bodyY + H * 0.19, L * 0.25, 0.18, 0.03, 0.22); // N1 vents
        }

        // 2. Widebody Fender Flares & Side Skirts
        for (let s = -1; s <= 1; s += 2) {
          this.wheelArchFlare(g, color, s * (W * 0.48), wy, L * 0.30, wr * 1.16, 0.08);
          this.wheelArchFlare(g, color, s * (W * 0.48), wy, -L * 0.30, wr * 1.16, 0.08);
          
          this.rbox(g, color, s * (W * 0.49), ground + 0.04, 0, 0.08, 0.12, L * 0.62, 0.04);
          this.box(g, DARKTRIM, s * (W * 0.50), ground, 0, 0.06, 0.05, L * 0.64);

          this.rbox(g, color, s * (W * 0.49), ground + H * 0.50, L * 0.10, 0.10, 0.07, 0.16, 0.03);
          this.box(g, CHROME, s * (W * 0.50), ground + H * 0.50, L * 0.10, 0.02, 0.05, 0.10);
        }

        // 3. Recessed Cabin Greenhouse & Pillars (Glass rendered via _buildGlassImpl)
        this.addCabinFrame(g, color, DARKTRIM, this.getCabinSpec(type, ground, L, W, H));

        // 4. Front Bumper & Intercooler & GT Wing
        const noseZ = L * 0.50;
        this.box(g, 0x090b10, 0, ground + H * 0.15, noseZ - 0.02, W * 0.74, H * 0.22, 0.10);
        this.box(g, 0x8899aa, 0, ground + H * 0.15, noseZ - 0.04, W * 0.64, H * 0.18, 0.06);
        for (let iY = -0.06; iY <= 0.06; iY += 0.04) {
          this.box(g, 0xc0c8d4, 0, ground + H * 0.15 + iY, noseZ - 0.01, W * 0.62, 0.02, 0.04);
        }
        this.box(g, 0x0d1018, 0, ground + H * 0.34, noseZ - 0.02, W * 0.52, H * 0.10, 0.06);
        this.box(g, CHROME, W * 0.14, ground + H * 0.34, noseZ + 0.01, 0.08, 0.05, 0.03);
        this.box(g, 0xd91414, W * 0.16, ground + H * 0.34, noseZ + 0.02, 0.04, 0.04, 0.03);

        const rearZ = -L * 0.50;
        this.box(g, 0x111318, 0, ground + H * 0.34, rearZ + 0.01, W * 0.88, H * 0.20, 0.04);
        this.cylY(g, CHROME, -W * 0.36, ground + 0.02, rearZ - 0.06, 0.08, 0.26);

        for (let s = -1; s <= 1; s += 2) {
          this.box(g, DARKTRIM, s * 0.38, ground + H * 0.62, rearZ + 0.08, 0.06, H * 0.22, 0.10);
          this.box(g, CHROME, s * 0.38, ground + H * 0.62, rearZ + 0.09, 0.02, H * 0.22, 0.08);
          this.box(g, 0x1b55cc, s * (W * 0.48), wingY, rearZ + 0.06, 0.04, 0.22, 0.44);
        }
        this.box(g, color, 0, wingY, rearZ + 0.06, W * 0.94, 0.06, 0.42);

        this.axle(g, L * 0.31, W, wy, wr, ww, 0xffffff);
        this.axle(g, -L * 0.31, W, wy, wr * 1.04, ww * 1.12, 0xffffff);
        break;
      }


      case 'muscle': {
        const HEADLIGHT = 0xffffff;
        const TAILLIGHT = 0xff2222;
        
        // Lower body
        const bodyH = H * 0.35;
        const bodyY = ground + bodyH / 2;
        this.rbox(g, color, 0, bodyY, -L * 0.05, W, bodyH, L * 0.98, 0.06); // corpo leve arredondado
        
        // Long Hood Scoop
        this.tiltBox(g, DARKTRIM, 0, bodyY + bodyH/2 + 0.02, L * 0.28, W * 0.35, 0.08, L * 0.25, 0.05, 0, 0); 
        
        // Bumpers (Chrome, rounded)
        const bumperH = 0.16;
        const bumperY = ground + bumperH / 2;
        this.box(g, CHROME, 0, bumperY, L * 0.485, W * 1.01, bumperH, 0.15);
        this.box(g, CHROME, 0, bumperY, -L * 0.525, W * 1.01, bumperH, 0.15);
        
        const chamfR = 0.08;
        for (let s = -1; s <= 1; s += 2) {
          this.cylY(g, CHROME, s * (W/2 + 0.005 - chamfR), bumperY, L * 0.485 - chamfR, chamfR, bumperH);
          this.cylY(g, CHROME, s * (W/2 + 0.005 - chamfR), bumperY, -L * 0.525 + chamfR, chamfR, bumperH);
        }
        
        // Grille & Lights
        this.box(g, DARKTRIM, 0, bodyY + 0.10, L * 0.485, W * 0.95, 0.08, 0.05); // Wide grille
        for(let s = -1; s <= 1; s+=2) {
            this.disc(g, HEADLIGHT, s * W * 0.35, bodyY + 0.10, L * 0.49, 0.08, 0.02); // Round headlights
            this.box(g, TAILLIGHT, s * W * 0.35, bodyY + 0.10, -L * 0.53, 0.25, 0.08, 0.02); // Wide taillights
            
            // Fenders
            this.box(g, color, s * W * 0.505, bodyY - 0.05, L * 0.30, 0.04, 0.16, 0.45);
            this.box(g, color, s * W * 0.505, bodyY - 0.05, -L * 0.31, 0.04, 0.16, 0.45);
        }
        
        // Cabin (tapered)
        this.addCabinFrame(g, color, DARKTRIM, this.getCabinSpec(type, ground, L, W, H));

        // Side window accents
        for(let s = -1; s <= 1; s+=2) {
           // Racing stripes
           this.box(g, trim, s * 0.22, bodyY + bodyH/2 + 0.01, L * 0.10, 0.26, 0.02, L * 0.72);
        }
        
        // Exhaust
        for (let s = -1; s <= 1; s += 2) {
          this.disc(g, CHROME, s * W * 0.40, ground + 0.1, -L * 0.54, 0.06, 0.10);
        }

        // Arcos alinhados às rodas reais (attachWheels else: eixo ±0.31L, x=W*1.02/2 - ww*0.12)
        for (let s = -1; s <= 1; s += 2) {
          const ax = s * (W * 1.02 * 0.5 - ww * 0.12);
          this.arch(g, color, ax, wy, L * 0.31, wr * 1.16, 0.08);
          this.arch(g, color, ax, wy, -L * 0.31, wr * 1.16, 0.08);
        }

        // Tires (staggered)
        this.axle(g, L * 0.30, W * 1.0, wy, wr, ww); 
        this.axle(g, -L * 0.31, W * 1.0, wy * 1.12, wr * 1.18, ww * 1.3);
        break;
      }
      default:
        return false;
    }
    return true;
  }
}
