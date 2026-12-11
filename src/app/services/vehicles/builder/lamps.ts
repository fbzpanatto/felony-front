import { CONFIG } from '../../../models/constants';
import { VehicleType } from '../../../models/types';
import { MergeEntry, mergeGeos } from '../../../models/utils';
import { StripesGlass } from './stripes-glass';

export class LampsBuilder extends StripesGlass {
  protected _buildLampsImpl(type: VehicleType, rear: boolean) {
    const S = CONFIG.VEHICLES[type];
    const L = type === 'truck' ? Math.max(S.len, 11.50) : S.len;
    const W = S.wid;
    const H = type === 'truck' ? Math.max(S.hgt, 3.60) : S.hgt;
    const wr = S.cls === 'heavy' ? 0.52 : (S.cls === 'van' ? 0.40 : 0.34);
    const ground = wr + (S.cls === 'car' ? 0.10 : 0.16);
    const y = ground + H * (S.cls === 'car' ? 0.30 : 0.22);
    const g: MergeEntry[] = [];
    const z = rear ? -L * 0.5 - 0.03 : L * 0.5 + 0.03;
    const w = S.cls === 'heavy' ? 0.42 : 0.36;
    

    if (type === 'kansainx') {
      const lampY = ground + H * 0.45;
      if (rear) {
        // Full-width tail light bar
        this.box(g, 0xffffff, 0, lampY, z, W * 0.90, 0.08, 0.05);
        // Center garnish (dark)
        this.box(g, 0x191d26, 0, lampY, z + 0.01, W * 0.20, 0.08, 0.02);
      } else {
        // Lower bumper turn signals (pop-ups are closed)
        for (let s = -1; s <= 1; s += 2) {
          this.box(g, 0xffffff, s * (W * 0.38), y + 0.02, z, 0.22, 0.04, 0.05);
        }
      }
      return mergeGeos(g);
    }

    if (type === 'apex') {
      if (rear) {
        // RX-7 signature continuous dark tail light bar
        this.box(g, 0x191d26, 0, y + 0.15, z, W * 0.90, 0.12, 0.06); // Dark smoked bar
        for (let s = -1; s <= 1; s += 2) {
          // Double rounded pill lights inside the bar
          this.disc(g, 0xff1111, s * W * 0.30, y + 0.15, z, 0.04, 0.08);
          this.disc(g, 0xff1111, s * W * 0.20, y + 0.15, z, 0.04, 0.08);
        }
      } else {
        // Turn signals / running lights below the pop-ups
        for (let s = -1; s <= 1; s += 2) {
          this.box(g, 0xffa500, s * (W * 0.38), y + 0.05, z, 0.15, 0.06, 0.05);
        }
      }
      return mergeGeos(g);
    }
    
    if (type === 'bavarian') {
      if (rear) {
        // Wide tail lights
        for (let s = -1; s <= 1; s += 2) {
          this.box(g, 0xff1111, s * (W * 0.35), y + 0.15, z, 0.25, 0.12, 0.06);
          this.box(g, 0xffffff, s * (W * 0.35), y + 0.10, z, 0.15, 0.06, 0.06); // reverse segment
        }
      } else {
        // Aggressive headlights
        for (let s = -1; s <= 1; s += 2) {
          this.box(g, 0xffffff, s * (W * 0.38), y + 0.10, z, 0.20, 0.08, 0.05);
        }
      }
      return mergeGeos(g);
    }


    if (type === 'kanjo') {
      if (rear) {
         // Long horizontal tail lights
         for (let s = -1; s <= 1; s += 2) {
            this.box(g, 0xffffff, s * (W * 0.32), y + 0.05, z, 0.28, 0.12, 0.06);
         }
      } else {
         // Horizontal angled headlights
         for (let s = -1; s <= 1; s += 2) {
           this.wedge(g, 0xffffff, s * (W * 0.34), y + 0.02, z, 0.26, 0.10, 0.06, 0.1);
         }
      }
      return mergeGeos(g);
    }
    
    if (type === 'kaido') {
      const lampY = ground + H * 0.30;
      if (rear) {
        // As 4 clássicas lanternas redondas duplas do Skyline GT-R (Anéis externos vermelhos + núcleos)
        for (let s = -1; s <= 1; s += 2) {
          this.disc(g, 0xff1111, s * (W * 0.22), lampY + 0.04, z - 0.01, 0.10, 0.08); // Interna
          this.disc(g, 0xff1111, s * (W * 0.36), lampY + 0.04, z - 0.01, 0.13, 0.08); // Externa
          this.disc(g, 0xff5555, s * (W * 0.22), lampY + 0.04, z, 0.05, 0.09); // Núcleo brilhante
          this.disc(g, 0xff5555, s * (W * 0.36), lampY + 0.04, z, 0.07, 0.09);
        }
      } else {
        // Faróis angulados Xenon R34 GT-R com lentes duplas de projetor
        for (let s = -1; s <= 1; s += 2) {
          this.wedge(g, 0xffffff, s * (W * 0.35), lampY + 0.04, z + 0.01, 0.28, 0.12, 0.06, 0.12);
        }
      }
      return mergeGeos(g);
    }



    // Fuoco e Esprit: faróis escamoteáveis na frente (pop-ups)
    if (type === 'fuoco' || type === 'esprit') {
      if (rear) {
        if (type === 'fuoco') {
          for (let s = -1; s <= 1; s += 2) {
            this.disc(g, 0xffffff, s * (W * 0.28), y - 0.04, z, 0.10, 0.08);
            this.disc(g, 0xffffff, s * (W * 0.42), y - 0.04, z, 0.10, 0.08);
          }
        } else {
          // Esprit taillights: wide and straight
          this.box(g, 0xffffff, 0, y, z, W * 0.8, 0.10, 0.06);
        }
      } else {
        // Lentes retangulares na frente dos pods pop-up
        for (let s = -1; s <= 1; s += 2) {
          this.box(g, 0xffffff, s * (W * 0.28), ground + H * 0.30, z, 0.22, 0.10, 0.06);
        }
      }
      return mergeGeos(g);
    }

    if (type === 'sedan') {
      if (rear) {
        const lampY = ground + H * 0.35;
        const lampZ = -L * 0.488;
        // 1. Lanternas C-Shaped tridimensionais (estilo Civic/Accord fastback com lightbar)
        for (let s = -1; s <= 1; s += 2) {
          // Barra superior da assinatura de LED
          this.tiltBox(g, 0xff2222, s * (W * 0.34), lampY + 0.055, lampZ - 0.005, 0.24, 0.035, 0.06, 0.06, -s * 0.12, 0);
          // Barra vertical externa contornando o para-lama traseiro
          this.box(g, 0xff1111, s * (W * 0.455), lampY, lampZ + 0.03, 0.035, 0.14, 0.10);
          // Barra inferior da assinatura de LED
          this.tiltBox(g, 0xff2222, s * (W * 0.36), lampY - 0.055, lampZ - 0.005, 0.20, 0.030, 0.06, -0.06, -s * 0.12, 0);
          // Lente de ré cristal branco
          this.box(g, 0xffffff, s * (W * 0.28), lampY - 0.01, lampZ, 0.10, 0.035, 0.04);
          // Seta / pisca sequencial âmbar
          this.box(g, 0xffaa00, s * (W * 0.38), lampY, lampZ, 0.11, 0.025, 0.04);
        }
        // Faixa de luz central conectando as lanternas (Full-width LED lightbar)
        this.box(g, 0xcc0000, 0, lampY + 0.055, lampZ - 0.002, W * 0.32, 0.018, 0.03);
        // Brake light central superior (CHMSL no topo do vigia traseiro)
        this.box(g, 0xff0000, 0, ground + H * 0.865, -L * 0.23, W * 0.22, 0.018, 0.03);
      } else {
        const lampY = ground + H * 0.31;
        const lampZ = L * 0.475;
        // Faróis dianteiros LED rasgados e afilados com projetores duplos e DRL
        for (let s = -1; s <= 1; s += 2) {
          // Máscara interna escurecida do farol
          this.tiltBox(g, 0x111318, s * (W * 0.36), lampY, lampZ - 0.02, 0.26, 0.09, 0.12, -0.12, s * 0.16, 0);
          // Guia de luz LED DRL (sobrancelha superior curva)
          this.tiltBox(g, 0xffffff, s * (W * 0.36), lampY + 0.045, lampZ + 0.005, 0.24, 0.022, 0.10, -0.12, s * 0.16, 0);
          // Projetor principal de xenônio / LED
          this.disc(g, 0xe2f1ff, s * (W * 0.33), lampY - 0.005, lampZ + 0.015, 0.038, 0.04);
          // Projetor auxiliar interno
          this.disc(g, 0xe2f1ff, s * (W * 0.40), lampY + 0.005, lampZ - 0.015, 0.034, 0.04);
          // Refletor lateral de curva âmbar
          this.box(g, 0xff9900, s * (W * 0.455), lampY, lampZ - 0.04, 0.015, 0.04, 0.07);
        }
      }
      return mergeGeos(g);
    }

    if (type === 'taxi') {
      if (rear) {
        // Lanternas C-Shaped (Honda Civic G10 boomerang style)
        for (let s = -1; s <= 1; s += 2) {
          this.box(g, 0xffffff, s * (W * 0.38), y + 0.08, z, 0.22, 0.05, 0.06); // Top horizontal bar of C
          this.box(g, 0xffffff, s * (W * 0.44), y, z, 0.06, 0.18, 0.06);       // Vertical outer leg of C
          this.box(g, 0xffffff, s * (W * 0.36), y - 0.06, z, 0.18, 0.05, 0.06); // Bottom horizontal leg of C
        }
      } else {
        // Faróis LED rasgados e angulados
        for (let s = -1; s <= 1; s += 2) {
          this.wedge(g, 0xffffff, s * (W * 0.34), y + 0.02, z, 0.28, 0.09, 0.06, -0.15);
        }
      }
      return mergeGeos(g);
    }

    // Ronin: 4 lanternas redondas clássicas atrás e faróis horizontais curvos na frente.
    if (type === 'shogun') {
      if (rear) {
        for (let s = -1; s <= 1; s += 2) this.box(g, 0xffffff, s * (W * 0.35), y, z, 0.18, 0.14, 0.08);
      } else {
        for (let s = -1; s <= 1; s += 2) this.box(g, 0xffffff, s * (W * 0.35), y, z, 0.22, 0.12, 0.08);
        // Milhas enormes redondas de rally
        for (let s = -1; s <= 1; s += 2) this.disc(g, 0xffffff, s * (W * 0.15), y - 0.04, z + 0.04, 0.12, 0.04);
      }
      return mergeGeos(g);
    }
    if (type === 'charger69') {
      if (rear) {
        // Lanterna inteiriça reta no Dodge Charger
        this.box(g, 0xffffff, 0, y, z, W * 0.85, 0.08, 0.06);
      } else {
        // Faróis ocultos na grade preta (simulados por quadradinhos)
        for (let s = -1; s <= 1; s += 2) this.box(g, 0xffffff, s * (W * 0.38), y, z, 0.12, 0.12, 0.06);
      }
      return mergeGeos(g);
    }
    if (type === 'tofu86') {
      if (rear) {
        // Lanternas quadradinhas
        for (let s = -1; s <= 1; s += 2) this.box(g, 0xffffff, s * (W * 0.35), y, z, 0.24, 0.14, 0.06);
      } else {
        // Faróis escamoteáveis levantados
        for (let s = -1; s <= 1; s += 2) this.box(g, 0xffffff, s * (W * 0.35), y + 0.12, z - 0.15, 0.22, 0.10, 0.12);
      }
      return mergeGeos(g);
    }
    if (type === 'countach') {
      if (rear) {
        // Bloco ótico retangular clássico
        for (let s = -1; s <= 1; s += 2) this.box(g, 0xffffff, s * (W * 0.35), y, z, 0.30, 0.12, 0.06);
      } else {
        // Faróis escamoteáveis
        for (let s = -1; s <= 1; s += 2) this.box(g, 0xffffff, s * (W * 0.35), y + 0.08, z - 0.12, 0.25, 0.08, 0.12);
      }
      return mergeGeos(g);
    }
    if (type === 'dmc') {
      if (rear) {
        // Grade de lanternas quadriculadas do DeLorean (bloquinho contínuo simulado)
        for (let s = -1; s <= 1; s += 2) this.box(g, 0xffffff, s * (W * 0.35), y, z, 0.28, 0.12, 0.06);
      } else {
        // Dois faróis quadrados pequenos de cada lado
        for (let s = -1; s <= 1; s += 2) {
          this.box(g, 0xffffff, s * (W * 0.30), y, z, 0.10, 0.10, 0.06);
          this.box(g, 0xffffff, s * (W * 0.42), y, z, 0.10, 0.10, 0.06);
        }
      }
      return mergeGeos(g);
    }

    if (type === 'ronin') {
      if (rear) {
        for (let s = -1; s <= 1; s += 2) {
          this.disc(g, 0xffffff, s * (W * 0.22), y, z, 0.09, 0.08);
          this.disc(g, 0xffffff, s * (W * 0.36), y, z, 0.09, 0.08);
        }
      } else {
        for (let s = -1; s <= 1; s += 2) {
          this.box(g, 0xffffff, s * (W * 0.32), y - 0.02, z, 0.28, 0.12, 0.06);
        }
      }
      return mergeGeos(g);
    }


    if (type === 'truck') {
      const cabFrontZ = L * 0.49;
      const noseZ = cabFrontZ + 0.02;
      const bumperZ = noseZ + 0.04;
      const bumperY = ground + H * 0.14;
      const cabW = W * 0.88;
      const cargoW = 2.88;
      if (rear) {
        // Lanternas traseiras do para-choque da carreta
        const rearBumperZ = -L * 0.485;
        const bumperBarY = ground + 0.16;
        for (let s = -1; s <= 1; s += 2) {
          const lampX = s * (cargoW * 0.36);
          this.box(g, 0xffffff, lampX - s * 0.06, bumperBarY, rearBumperZ - 0.06, 0.16, 0.11, 0.04);
        }
      } else {
        // Faróis dianteiros LED reluzentes posicionados no para-choque frontal da cabine do caminhão
        for (let s = -1; s <= 1; s += 2) {
          const headX = s * (cabW * 0.36);
          this.box(g, 0xffffff, headX, bumperY + 0.04, bumperZ + 0.098, 0.26, 0.14, 0.04);
          // Faróis de neblina inferiores
          this.disc(g, 0xffffff, headX, ground + 0.08, bumperZ + 0.098, 0.05, 0.03);
        }
      }
      return mergeGeos(g);
    }

    if (type === 'bus') {
      const bumperH = 0.22;
      const bumperY = ground + bumperH / 2 + 0.02;
      if (rear) {
        // Stack vertical de 3 luzes traseiras (Freio, Pisca, Ré)
        for (let s = -1; s <= 1; s += 2) {
          this.box(g, 0xff2222, s * W * 0.40, ground + H * 0.46, -L * 0.498, 0.10, 0.12, 0.05); // Freio
          this.box(g, 0xff9900, s * W * 0.40, ground + H * 0.32, -L * 0.498, 0.10, 0.12, 0.05); // Pisca
          this.box(g, 0xffffff, s * W * 0.40, ground + H * 0.18, -L * 0.498, 0.10, 0.12, 0.05); // Ré
        }
      } else {
        // Faróis angulados duplos LED dianteiros + Lentes auxiliares de neblina
        for (let s = -1; s <= 1; s += 2) {
          this.box(g, 0xffffff, s * W * 0.35, bumperY + 0.10, L * 0.505, 0.24, 0.12, 0.05);
          this.box(g, 0xffffee, s * W * 0.35, bumperY + 0.02, L * 0.505, 0.12, 0.06, 0.05);
        }
      }
      return mergeGeos(g);
    }

    for (let s = -1; s <= 1; s += 2) {
      this.box(g, 0xffffff, s * (W * 0.34), y, z, w, S.cls === 'car' ? 0.16 : 0.22, 0.07);
    }
    if (rear && S.cls !== 'car') {
      for (let s = -1; s <= 1; s += 2) this.box(g, 0xffffff, s * (W * 0.34), y + 0.30, z, w * 0.6, 0.14, 0.07);
    }
    return mergeGeos(g);
  }
}
