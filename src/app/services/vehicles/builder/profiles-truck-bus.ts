import * as THREE from 'three';
import { VehicleType } from '../../../models/types';
import { MergeEntry } from '../../../models/utils';
import { VehicleOptions } from '../../../models/vehicle';
import { VanPickupProfiles } from './profiles-van-pickup';

export class TruckBusProfiles extends VanPickupProfiles {
  protected buildTruckCabBezier(
    g: MergeEntry[],
    type: VehicleType,
    truckColor: number,
    ground: number,
    L: number,
    W: number,
    H: number,
    wy: number,
    wr: number,
    ww: number,
    opt: VehicleOptions
  ): void {
    const DARKTRIM = 0x111318;
    const cabFrontZ = L * 0.49;
    const cabRearZ = L * 0.24;
    const cabW = W * 0.88;

    // 1. Cabine Aerodinâmica com Curvas Bézier (Scania Highline / S-Series Silhouette)
    this.extrudeShapeProfile(
      g, truckColor,
      (s) => {
        // Lábio inferior do para-choque dianteiro
        s.moveTo(cabFrontZ + 0.08, ground + 0.04);

        // Contorno do para-choque dianteiro e frente vertical da grade
        s.quadraticCurveTo(cabFrontZ + 0.06, ground + H * 0.18, cabFrontZ + 0.02, ground + H * 0.44);

        // Para-brisa aerodinâmico inclinado subindo até o início do teto Highline
        s.bezierCurveTo(
          cabFrontZ - 0.25, ground + H * 0.65,
          cabRearZ + 0.70, ground + H * 0.82,
          cabRearZ + 0.45, ground + H * 0.87
        );

        // Curvatura do teto aerodinâmico Highline (Defletor superior) até a parede traseira da cabine
        s.quadraticCurveTo(cabRearZ + 0.15, ground + H * 0.95, cabRearZ, ground + H * 0.94);

        // Parede traseira vertical da cabine
        s.lineTo(cabRearZ, ground + H * 0.18);

        // Piso inferior da cabine estendendo até o arco da roda dianteira
        s.lineTo(L * 0.34 - wr * 1.15, ground + H * 0.18);

        // Caixa da roda dianteira (recorte para o pneu dianteiro esterçante)
        s.quadraticCurveTo(L * 0.34, ground + H * 0.32, L * 0.34 + wr * 1.15, ground + H * 0.18);

        // Conexão do assoalho dianteiro ao para-choque
        s.lineTo(cabFrontZ, ground + H * 0.18);
        s.quadraticCurveTo(cabFrontZ + 0.08, ground + 0.08, cabFrontZ + 0.08, ground + 0.04);
      },
      cabW,
      0, 0, 0,
      0.03, 16
    );

    // 2. Defletor de Teto Aerodinâmico Superior (High-Roof Cap)
    this.tiltBox(g, truckColor, 0, ground + H * 0.90, (cabFrontZ + cabRearZ) / 2 - 0.15, cabW * 0.92, 0.10, (cabFrontZ - cabRearZ) * 0.65, 0.14, 0, 0);
    this.box(g, DARKTRIM, 0, ground + H * 0.95, (cabFrontZ + cabRearZ) / 2 - 0.10, cabW * 0.35, 0.025, (cabFrontZ - cabRearZ) * 0.30);

    // 3. Aletas Aerodinâmicas Laterais de Fechamento (Side Air Deflector Wings)
    for (let s = -1; s <= 1; s += 2) {
      this.box(g, truckColor, s * (cabW * 0.505), ground + H * 0.58, cabRearZ + 0.10, 0.035, H * 0.70, 0.24);
      this.box(g, DARKTRIM, s * (cabW * 0.515), ground + H * 0.58, cabRearZ + 0.02, 0.02, H * 0.68, 0.08);
    }
  }

  protected buildBusBodyBezier(
    g: MergeEntry[],
    type: VehicleType,
    mainColor: number,
    frontColor: number,
    roofColor: number,
    skirtColor: number,
    ground: number,
    L: number,
    W: number,
    H: number,
    wy: number,
    wr: number,
    ww: number,
    opt: VehicleOptions
  ) {
    const DARKTRIM = 0x111318;
    const CHROME = 0xc3ccdf;
    const HANDRAIL = 0xffb400; // Amarelo para corrimãos internos
    const MARKER_AMBER = 0xff9900;
    const MARKER_RED = 0xff2222;

    // 1. Perfil da Carroceria e Parachoque (Bézier Profile)
    this.extrudeShapeProfile(
      g, mainColor,
      (s) => {
        // Lábio inferior do para-choque dianteiro
        s.moveTo(L * 0.495, ground + H * 0.08);

        // Contorno curvo do para-choque dianteiro subindo até o parabrisa
        s.quadraticCurveTo(L * 0.505, ground + H * 0.22, L * 0.485, ground + H * 0.42);

        // Linha de cintura plana estendendo-se até o canto traseiro
        s.lineTo(-L * 0.46, ground + H * 0.42);

        // Canto traseiro inferior do para-choque
        s.quadraticCurveTo(-L * 0.495, ground + H * 0.42, -L * 0.495, ground + H * 0.30);

        // Linha da tampa traseira até o para-choque
        s.lineTo(-L * 0.495, ground + H * 0.08);

        // Canto inferior traseiro
        s.quadraticCurveTo(-L * 0.495, ground + H * 0.05, -L * 0.46, ground + H * 0.05);

        // Linha do assoalho de volta para a frente
        s.lineTo(L * 0.46, ground + H * 0.05);

        // Canto inferior dianteiro
        s.quadraticCurveTo(L * 0.495, ground + H * 0.05, L * 0.495, ground + H * 0.08);
      },
      W * 0.96,
      0, 0, 0,
      0.03, 16
    );

    // 2. Teto Aerodinâmico e Chapéu (Bézier Roof Shell)
    this.extrudeShapeProfile(
      g, roofColor,
      (s) => {
        // Capô/Visor do teto dianteiro
        s.moveTo(L * 0.46, ground + H * 0.82);

        // Curva aerodinâmica da coroa do teto
        s.quadraticCurveTo(L * 0.42, ground + H * 0.95, L * 0.30, ground + H * 0.95);

        // Linha superior do teto até a traseira
        s.lineTo(-L * 0.44, ground + H * 0.95);

        // Curva aerodinâmica traseira do teto
        s.quadraticCurveTo(-L * 0.49, ground + H * 0.95, -L * 0.49, ground + H * 0.86);

        // Cabeçote traseiro
        s.lineTo(-L * 0.49, ground + H * 0.82);
        s.lineTo(-L * 0.46, ground + H * 0.82);
        s.lineTo(L * 0.46, ground + H * 0.82);
      },
      W * 0.92,
      0, 0, 0,
      0.03, 16
    );

    // 3. Vincos Longitudinais de Rigidez do Teto
    for (let rx of [-W * 0.32, -W * 0.16, W * 0.16, W * 0.32]) {
      this.box(g, mainColor, rx, ground + H * 0.955, 0, 0.04, 0.03, L * 0.76);
    }

    // 4. Carenagem de Ar Condicionado (Moderna com Aberturas/Grelhas e Exaustores)
    const acZ = 0;
    const acY = ground + H * 0.95 + 0.11;
    this.box(g, 0xd0d5e0, 0, acY, acZ, W * 0.58, 0.22, 2.4); // Corpo principal
    this.wedge(g, 0xc0c6d2, 0, acY, acZ + 1.30, W * 0.58, 0.20, 0.25, -0.4); // Carenagem dianteira curva
    for (let s = -1; s <= 1; s += 2) {
      // Grelhas de ventilação laterais (Louvers)
      this.box(g, DARKTRIM, s * (W * 0.295), acY, acZ, 0.02, 0.14, 1.8);
    }
    // Ventoinhas de exaustão superiores (2 fãs circulares)
    for (let fz of [-0.60, 0.60]) {
      this.disc(g, DARKTRIM, 0, acY + 0.115, acZ + fz, 0.22, 0.02);
    }

    // 5. Alçapões de Emergência do Teto (Clarabóias)
    for (let hz of [L * 0.30, -L * 0.32]) {
      this.box(g, 0xe0e6f0, 0, ground + H * 0.955, hz, W * 0.38, 0.04, 0.55);
      this.box(g, DARKTRIM, 0, ground + H * 0.98, hz, W * 0.10, 0.02, 0.12); // Puxador
    }

    // 6. Luzes Vigia / Delimitação Superior (Top Marker Lights)
    // Dianteiras (Âmbar / Laranja)
    for (let mx of [-W * 0.40, 0, W * 0.40]) {
      this.box(g, MARKER_AMBER, mx, ground + H * 0.91, L * 0.46, 0.08, 0.05, 0.04);
    }
    // Traseiras (Vermelho)
    for (let mx of [-W * 0.40, 0, W * 0.40]) {
      this.box(g, MARKER_RED, mx, ground + H * 0.91, -L * 0.48, 0.08, 0.05, 0.04);
    }

    // 7. Saia Inferior e Frisos Laterais
    this.box(g, skirtColor, 0, ground + 0.15, 0, W * 1.0, 0.15, L * 1.0);

    // Friso de Borracha de Proteção Lateral (Beltline Rub Strip)
    for (let s = -1; s <= 1; s += 2) {
      this.box(g, DARKTRIM, s * (W * 0.502), ground + H * 0.42, 0, 0.025, 0.04, L * 0.98);
    }

    // Refletivos Laterais de Saia (Amber Side Marker Lights)
    for (let s = -1; s <= 1; s += 2) {
      for (let sz of [L * 0.40, L * 0.15, -L * 0.08, -L * 0.35]) {
        this.box(g, MARKER_AMBER, s * (W * 0.505), ground + 0.22, sz, 0.02, 0.04, 0.08);
      }
    }

    // 8. Molduras dos Vidros Laterais e Colunas (Window Band & Rubber Seals)
    const winY = ground + H * 0.62;
    const winH = H * 0.44;

    for (let s = -1; s <= 1; s += 2) {
      // Banda contínua de borracha dos vidros laterais (unindo cinturão ao teto sem vãos)
      this.box(g, DARKTRIM, s * (W * 0.495), winY, 0, 0.02, winH + 0.02, L * 0.94);

      // Revestimento sólido interno da parede lateral (fecha 100% de vãos e furos internos)
      this.box(g, 0x14171d, s * (W * 0.475), winY, 0, 0.03, winH + 0.04, L * 0.94);

      // Colunas de Canto Sólidas (A-Pillar Dianteira e D-Pillar Traseira integradas)
      this.box(g, frontColor, s * (W * 0.485), winY, L * 0.46, 0.04, winH + 0.04, 0.08);
      this.box(g, mainColor, s * (W * 0.485), winY, -L * 0.46, 0.04, winH + 0.04, 0.08);

      // Colunas verticais intermediárias (B, C, D Pillars)
      for (let pz of [L * 0.28, L * 0.10, -L * 0.08, -L * 0.26, -L * 0.42]) {
        this.box(g, DARKTRIM, s * (W * 0.50), winY, pz, 0.025, winH + 0.02, 0.06);
      }

      // Trilho horizontal para Janela Corrediça / Guilhotina Superior
      this.box(g, DARKTRIM, s * (W * 0.50), winY + winH * 0.25, 0, 0.025, 0.025, L * 0.90);

      // Trincos Vermelhos de Emergência nas Janelas
      for (let ez of [L * 0.10, -L * 0.26]) {
        this.box(g, 0xcc0000, s * (W * 0.505), winY + winH * 0.38, ez, 0.02, 0.05, 0.05);
      }
    }

    // 9. Portas Bi-partidas de Passageiros (Lado Direito x > 0)
    const doorZList = [L * 0.35, -L * 0.12]; // Porta Dianteira e Porta Traseira/Central
    for (let dz of doorZList) {
      const doorW = L * 0.16;
      const doorH = H * 0.68;
      const doorY = ground + doorH / 2 + 0.04;
      const doorX = W * 0.49;

      // Moldura externa da porta
      this.box(g, DARKTRIM, doorX, doorY, dz, 0.03, doorH + 0.04, doorW + 0.04);
      // Costura central de vedação entre as folhas da porta
      this.box(g, DARKTRIM, doorX + 0.005, doorY, dz, 0.03, doorH, 0.02);

      // Corrimãos amarelos internos visíveis na porta
      this.cylY(g, HANDRAIL, doorX - 0.06, doorY, dz - doorW * 0.25, 0.02, doorH * 0.9);
      this.cylY(g, HANDRAIL, doorX - 0.06, doorY, dz + doorW * 0.25, 0.02, doorH * 0.9);
    }

    // 10. FRENTE INTEGRADA AERODINÂMICA (Caio Millennium V / BYD eBRT)
    // 10a. Chapéu do Teto / Visor Aerodinâmico Superior (Roof Crown)
    this.box(g, roofColor, 0, ground + H * 0.885, L * 0.47, W * 0.96, H * 0.08, 0.10);
    this.wedge(g, roofColor, 0, ground + H * 0.92, L * 0.45, W * 0.94, 0.06, 0.30, -0.35);

    // 10b. Máscara Escura Contínua do Para-brisa e Itinerário (Continuous Black Shield)
    const frontMaskY = ground + H * 0.64;
    const frontMaskZ = L * 0.475;
    this.box(g, DARKTRIM, 0, frontMaskY, frontMaskZ, W * 0.94, H * 0.44, 0.03); // Vidro panorâmico escuro
    // Costura central vertical de vedação de borracha
    this.box(g, DARKTRIM, 0, frontMaskY, frontMaskZ + 0.015, 0.03, H * 0.42, 0.02);

    // 10c. Visor de Itinerário LED Digital Embutido no Vidro Superior
    const dispColor = (opt as any).displayColor ?? 0x00f0ff;
    this.box(g, 0x08090c, 0, ground + H * 0.80, frontMaskZ + 0.01, W * 0.76, H * 0.13, 0.03); // Moldura interna
    this.box(g, dispColor, -W * 0.06, ground + H * 0.80, frontMaskZ + 0.02, W * 0.58, H * 0.09, 0.02); // Painel de LED
    this.box(g, 0x111318, W * 0.28, ground + H * 0.80, frontMaskZ + 0.02, W * 0.12, H * 0.08, 0.02); // Número da linha

    // 10d. Limpadores Pantográficos Duplos na Base do Para-brisa
    for (let wx of [-W * 0.22, W * 0.22]) {
      this.disc(g, DARKTRIM, wx, ground + H * 0.43, frontMaskZ + 0.03, 0.025, 0.04);
      this.tiltBox(g, DARKTRIM, wx + 0.08, ground + H * 0.51, frontMaskZ + 0.03, 0.02, H * 0.16, 0.02, 0, 0, -0.32);
      this.box(g, DARKTRIM, wx + 0.15, ground + H * 0.55, frontMaskZ + 0.04, 0.02, H * 0.20, 0.02);
    }

    // 10e. Painel Frontal Esculpido com Assinatura LED Horizontal e Emblema
    const fasciaY = ground + H * 0.32;
    const fasciaZ = L * 0.485;
    this.box(g, frontColor, 0, fasciaY, fasciaZ, W * 0.96, H * 0.22, 0.05); // Painel frontal lataria

    // Assinatura DRL LED Horizontal / Friso Curvo (Caio Millennium V Style)
    this.box(g, DARKTRIM, 0, fasciaY + H * 0.07, fasciaZ + 0.025, W * 0.86, 0.03, 0.03);
    this.box(g, 0x00f0ff, 0, fasciaY + H * 0.07, fasciaZ + 0.035, W * 0.80, 0.015, 0.02); // Barra neon LED

    // Emblema Central de Marca (Badge Chrome)
    this.disc(g, CHROME, 0, fasciaY, fasciaZ + 0.03, 0.04, 0.02);

    // 10f. Faróis Dianteiros LED Angulados e Piscas
    for (let s = -1; s <= 1; s += 2) {
      const hx = s * W * 0.37;
      const hy = fasciaY - 0.02;
      const hz = fasciaZ + 0.02;
      // Moldura angulada do farol
      this.tiltBox(g, DARKTRIM, hx, hy, hz, 0.26, 0.12, 0.04, 0, 0, s * -0.15);
      // Lentes dos canhões de LED duplos
      this.disc(g, 0xffffff, hx - s * 0.04, hy, hz + 0.025, 0.04, 0.03);
      this.disc(g, 0xffffee, hx + s * 0.04, hy, hz + 0.025, 0.04, 0.03);
      // Sobrancelha Âmbar do Pisca (Turn Signal Brow)
      this.box(g, MARKER_AMBER, hx, hy + 0.05, hz + 0.025, 0.24, 0.025, 0.02);
    }

    // 10g. Para-choque Dianteiro Esculpido com Grade e Placa Rebaixada
    const bumperH = 0.20;
    const bumperY = ground + bumperH / 2 + 0.03;
    const bumperZ = L * 0.495;

    // Corpo principal do para-choque
    this.box(g, DARKTRIM, 0, bumperY, bumperZ, W * 0.99, bumperH, 0.08);

    // Cantos curvos chanfrados do para-choque
    const chamfR = 0.14;
    for (let s = -1; s <= 1; s += 2) {
      this.cylY(g, DARKTRIM, s * (W / 2 - chamfR), bumperY, bumperZ - chamfR, chamfR, bumperH);
    }

    // Grade de ventilação central ranhurada
    this.box(g, 0x0c0e12, 0, bumperY + 0.02, bumperZ + 0.04, W * 0.52, bumperH * 0.5, 0.03);
    for (let gy = -0.03; gy <= 0.03; gy += 0.03) {
      this.box(g, 0x22262d, 0, bumperY + 0.02 + gy, bumperZ + 0.05, W * 0.48, 0.012, 0.02);
    }

    // Nicho e Placa de Licença Dianteira
    this.box(g, 0xffffff, 0, bumperY - 0.04, bumperZ + 0.045, 0.30, 0.10, 0.02); // Placa Mercosul branca

    // Lentes de neblina inferiores nas extremidades do para-choque
    for (let s = -1; s <= 1; s += 2) {
      this.disc(g, 0xffffff, s * W * 0.42, bumperY - 0.02, bumperZ + 0.04, 0.035, 0.02);
    }

    // Lip / Splitter inferior aerodinâmico
    this.box(g, 0x08090c, 0, ground + 0.02, bumperZ, W * 1.0, 0.03, 0.10);

    // 11. Retrovisores Aerodinâmicos Curvos de Teto ("Orelha de Elefante")
    for (let s = -1; s <= 1; s += 2) {
      const mirrorTopX = s * (W * 0.48);
      const mirrorTopY = ground + H * 0.86;
      const mirrorTopZ = L * 0.47;

      // Haste curvada superior descendo do chapéu do teto
      this.tiltBox(g, DARKTRIM, mirrorTopX + s * 0.08, mirrorTopY - 0.10, mirrorTopZ + 0.04, 0.04, H * 0.25, 0.04, 0, 0, s * -0.20);
      // Carcaça aerodinâmica do espelho
      this.box(g, DARKTRIM, s * (W * 0.58), ground + H * 0.65, L * 0.49, 0.09, H * 0.36, 0.12);
      // Espelho reflexivo prateado voltado para trás
      this.box(g, CHROME, s * (W * 0.585), ground + H * 0.65, L * 0.48, 0.015, H * 0.34, 0.10);
    }

    // 12. Tampas da Traseira: Vincos da Tampa do Motor e Grelhas de Ar
    const engineHatchY = ground + H * 0.28;
    const engineHatchZ = -L * 0.492;
    // Para-choque traseiro
    this.box(g, DARKTRIM, 0, bumperY, -L * 0.495, W * 1.01, bumperH, 0.15);

    // Contorno da tampa do motor
    this.box(g, DARKTRIM, 0, engineHatchY, engineHatchZ, W * 0.72, H * 0.32, 0.02);
    // Grelhas de ventilação do motor traseiro
    for (let ey = -H * 0.10; ey <= H * 0.10; ey += 0.04) {
      this.box(g, 0x0a0c0e, 0, engineHatchY + ey, engineHatchZ - 0.01, W * 0.60, 0.02, 0.02);
    }

    // Nicho de Placa de Licença Traseiro
    this.box(g, 0xffffff, 0, ground + H * 0.12, engineHatchZ - 0.01, 0.32, 0.14, 0.02); // Placa
    this.box(g, DARKTRIM, 0, ground + H * 0.19, engineHatchZ - 0.015, 0.36, 0.03, 0.04); // Iluminador de placa

    // 13. Lanternas Traseiras Verticais
    for (let s = -1; s <= 1; s += 2) {
      this.box(g, DARKTRIM, s * W * 0.40, ground + H * 0.32, -L * 0.495, 0.14, 0.44, 0.03); // Caixa
      this.box(g, MARKER_RED, s * W * 0.40, ground + H * 0.46, -L * 0.498, 0.10, 0.12, 0.03); // Freio
      this.box(g, MARKER_AMBER, s * W * 0.40, ground + H * 0.32, -L * 0.498, 0.10, 0.12, 0.03); // Pisca
      this.box(g, 0xffffff, s * W * 0.40, ground + H * 0.18, -L * 0.498, 0.10, 0.12, 0.03); // Ré
    }

    // 14. Molduras das Caixas de Roda com Para-barros (Wheel Arch Mudflaps)
    for (let s = -1; s <= 1; s += 2) {
      this.box(g, DARKTRIM, s * W * 0.505, ground + 0.25, L * 0.36, 0.04, 0.18, 0.50);
      this.box(g, DARKTRIM, s * W * 0.505, ground + 0.25, -L * 0.28, 0.04, 0.18, 0.50);
      this.box(g, DARKTRIM, s * (W * 0.49), ground + 0.10, L * 0.10, 0.02, 0.20, 0.44);
      this.box(g, DARKTRIM, s * (W * 0.49), ground + 0.10, -L * 0.48, 0.02, 0.20, 0.44);
    }

    // 15. Eixos e Rodas (Com Rodas Brancas 0xffffff)
    this.axle(g, L * 0.36, W, wy, wr, ww, 0xffffff);
    this.axle(g, -L * 0.28, W, wy, wr, ww * 1.9, 0xffffff);
  }

}
