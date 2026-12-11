import { VehicleType } from '../../../models/types';
import { VAN_ORANGE } from '../../../models/vehicle-liveries';
import { BodyCtx } from './body-context';
import { BodyStreetCars } from './body-street';

export class BodyUtilityVehicles extends BodyStreetCars {
  protected buildUtilityBody(type: VehicleType, c: BodyCtx): boolean {
    const { g, S, L, W, H, trim, wr, ww, wy, ground, CHROME, DARKTRIM, color, opt } = c;
    switch (type) {

      case 'van':
      case 'swat': {
        const bodyColor = type === 'van' ? VAN_ORANGE : 0x111318;

        this.buildVanBodyBezier(g, type, bodyColor, ground, L, W, H, wy, wr, ww, opt);

        if (type === 'swat') {
          // Giroflex Swat sobre o teto aerodinâmico
          this.box(g, DARKTRIM, 0, ground + H * 0.99, L * 0.10, W * 0.7, 0.02, 0.10);
          this.box(g, 0xff0000, -W * 0.25, ground + H * 1.01, L * 0.10, 0.15, 0.05, 0.08);
          this.box(g, 0x0044ff,  W * 0.25, ground + H * 1.01, L * 0.10, 0.15, 0.05, 0.08);
        }
        break;
      }
      case 'bus': {
        const liveryId = (opt.liveryId ?? 0) % 7;

        // Definindo as cores imutáveis de acordo com os 7 modelos de ônibus:
        // Livery 0: EMTU SP (Azul / Prata / Vermelho - "EMTU/SP")
        // Livery 1: SPTrans EcoElétrico (Verde Elétrico / Preto - "EST. DA LUZ")
        // Livery 2: SPTrans Zonal Penha (Amarelo / Branco / Cinza - "TERM PENHA")
        // Livery 3: Limousine Carioca RJ (Branco / Vermelho / Azul Marinho - "RIO - COPACABANA")
        // Livery 4: Santa Rita Turismo (Prata Metálico / Azul Real / Teto Branco - "SP - SANTA RITA")
        // Livery 5: ITT Transporte (Laranja Vibrante / Prata Metálico - "ITT TURISMO")
        // Livery 6: Viação MIMO (Grafite / Vermelho / Teto Branco - "VIAÇÃO MIMO")
        let mainColor = 0x1b3fb6;
        let frontColor = 0xc8d0dc;
        let roofColor = 0x1b3fb6;
        let skirtColor = 0x111318;
        let stripeColor: number | null = null;
        let displayColor = 0x00f0ff; // LED ciano

        if (liveryId === 1) {
          // SPTrans EcoElétrico
          mainColor = 0x00c844;  // Verde elétrico
          frontColor = 0x111318; // Máscara preta
          roofColor = 0x00c844;
          skirtColor = 0x111318;
          displayColor = 0x88ff00; // LED verde elétrico
        } else if (liveryId === 2) {
          // SPTrans Zonal Penha
          mainColor = 0xffffff;  // Corpo branco
          frontColor = 0xffb400; // Máscara/Frente Amarela
          roofColor = 0xffb400;  // Teto/Chapéu Amarelo
          skirtColor = 0xd0d5dd; // Saia cinza claro
          displayColor = 0x00f0ff; // LED ciano
        } else if (liveryId === 3) {
          // Limousine Carioca (RJ)
          mainColor = 0xffffff;  // Corpo branco
          frontColor = 0xc8102e; // Frente/Bumper Vermelho
          roofColor = 0xffffff;  // Teto branco
          skirtColor = 0xc8102e; // Saia vermelha
          stripeColor = 0x00205b; // Faixa azul marinho
          displayColor = 0x00f0ff; // LED ciano
        } else if (liveryId === 4) {
          // Santa Rita Turismo (Rodoviário / Turismo)
          mainColor = 0xabb5c4;  // Prata Metálico / Platinum Grey
          frontColor = 0x005b9e; // Parachoque/Máscara inferior Azul Real
          roofColor = 0xffffff;  // Teto Branco Aerodinâmico
          skirtColor = 0x005b9e; // Saia inferior Azul Real
          stripeColor = 0x0d274c; // Faixa de cintura Azul Marinho
          displayColor = 0x00f0ff; // LED Ciano "SP - SANTA RITA"
        } else if (liveryId === 5) {
          // ITT Transporte / ITT Turismo (Laranja Vibrante & Prata)
          mainColor = 0xff6600;  // Laranja Vibrante
          frontColor = 0xd0d8e4; // Parachoque/Máscara inferior Prata
          roofColor = 0xd0d8e4;  // Teto Prata Metálico
          skirtColor = 0xd0d8e4; // Saia inferior Prata Metálico
          stripeColor = 0xd0d8e4; // Faixa superior Prata
          displayColor = 0xffffff; // LED Branco "ITT TURISMO"
        } else if (liveryId === 6) {
          // Viação MIMO (Grafite / Vermelho / Teto Branco)
          mainColor = 0x4b525e;  // Cinza Grafite / Slate Grey
          frontColor = 0xc8102e; // Máscara/Frente Vermelho Carmim
          roofColor = 0xffffff;  // Teto Branco Aerodinâmico
          skirtColor = 0x363b45; // Saia Grafite Escuro
          stripeColor = 0xc8102e; // Faixa ondulada vermelha
          displayColor = 0xff8800; // LED Âmbar/Laranja "VIAÇÃO MIMO"
        }
        // 1. Corpo Aerodinâmico Íntegro do Ônibus com Curvas Bézier
        this.buildBusBodyBezier(
          g, type, mainColor, frontColor, roofColor, skirtColor,
          ground, L, W, H, wy, wr, ww, { ...opt, displayColor } as any
        );

        // 2. Faixa Horizontal na Cintura (se definida pela pintura/livery)
        if (stripeColor !== null) {
          this.box(g, stripeColor, 0, ground + H * 0.42, 0, W * 0.995, 0.08, L * 0.96);
        }
        break;
      }
      default:
        return false;
    }
    return true;
  }
}
