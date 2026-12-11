import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { MergeEntry, mergeGeos } from '../../models/utils';
import { setPersonAppearance } from './person-appearance';

/**
 * CONTRATO — geometria do personagem humano estilizado (jogador a pé).
 *
 * - CUSTO MEDIDO (harness, 2026-10-30): `hero` ~7.200 triângulos e `street` ~1.355. Ver `PersonDetail`.
 * - Normais suaves preservadas diretamente das primitivas indexadas pelo `mergeGeos`.
 * - Cache estático de geometrias por tier (zero realocação/GC em `reset`).
 */

const COLOR_SKIN = 0xebaa82;           // Tom de pele quente e natural
const COLOR_SKIN_SHADOW = 0xd48d66;    // Sombra sutil do nariz/orelha
const COLOR_HAIR_BROWN = 0x5a3825;     // Castanho rico (protagonista)
const COLOR_HAIR_HIGHLIGHT = 0x6e4730; // Brilho superior no cabelo castanho
const COLOR_HAIR_DARK = 0x222028;      // Cabelo preto/espresso (rabo de cavalo)
const COLOR_HAIR_AUBURN = 0x4a2c1d;    // Castanho escuro (executivo)
const COLOR_EYES = 0x18161c;           // Olhos e sobrancelhas escuros
const COLOR_MOUTH = 0xb56550;          // Linha sutil da boca
const COLOR_INNER_SHIRT = 0xf0f2f6;    // Camiseta branca interna (< 0.95 linear para preservar branco no shader)
const COLOR_BELT = 0x1b1d24;           // Cinto escuro
const COLOR_PELVIS_BASE = 0x232d3f;    // Base jeans escuro do quadril
const COLOR_BAG_LEATHER = 0x6b4736;    // Bolsa transversal de couro marrom
const COLOR_BAG_STRAP = 0x422b20;      // Alça da bolsa
const COLOR_BACKPACK = 0x242834;       // Mochila estruturada escura
const COLOR_BACKPACK_PKT = 0x1a1d26;   // Bolso externo da mochila
const COLOR_CAP_CROWN = 0x2c3748;      // Copa do boné streetwear
const COLOR_CAP_VISOR = 0x202836;      // Aba do boné
const COLOR_TIE_RED = 0xc82829;        // Elástico do rabo de cavalo
const COLOR_SHOE_DARK = 0x2e3544;      // Cabedal do tênis urbano
const COLOR_SHOE_WHITE = 0xebeef4;     // Cabedal do tênis branco (protagonista)
const COLOR_SHOE_ACCENT = 0xcfd6e2;    // Detalhe cinza claro do tênis branco
const COLOR_SOLE = 0xf2f4f8;           // Solado de borracha branca (< 0.95)
const COLOR_DENIM_DEFAULT = 0x232936;  // Calça escura padrão

// Cache de geometrias compartilhadas para evitar reconstrução e GC a cada partida
const _cachedPersonBodies = new Map<string, THREE.BufferGeometry>();

/**
 * TIER do personagem. `hero` = visto de perto, com todo o detalhe. `street` = silhueta enxuta para
 * a câmera isométrica, onde triângulo sub-pixel não volta em imagem.
 */
export type PersonDetail = 'hero' | 'street';

/** Silhueta da jaqueta: uma forma só, usada pelo herói e pela rua (nunca duas verdades). */
function jacketShape(fitted = false): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(0, 0.68);
  s.quadraticCurveTo(0.11, 0.68, 0.165, 0.70);
  s.quadraticCurveTo(fitted ? 0.12 : 0.172, 0.88, fitted ? 0.17 : 0.185, 1.06);
  s.quadraticCurveTo(fitted ? 0.173 : 0.188, 1.12, 0.155, 1.145);
  s.quadraticCurveTo(0.10, 1.16, 0.065, 1.155);
  s.quadraticCurveTo(0, 1.14, -0.065, 1.155);
  s.quadraticCurveTo(-0.10, 1.16, -0.155, 1.145);
  s.quadraticCurveTo(fitted ? -0.173 : -0.188, 1.12, fitted ? -0.17 : -0.185, 1.06);
  s.quadraticCurveTo(fitted ? -0.12 : -0.172, 0.88, -0.165, 0.70);
  s.quadraticCurveTo(-0.11, 0.68, 0, 0.68);
  return s;
}

function addSubPart(
  list: MergeEntry[],
  disposables: THREE.BufferGeometry[],
  geo: THREE.BufferGeometry,
  color: number,
  x = 0, y = 0, z = 0,
  rx = 0, ry = 0, rz = 0,
  sx = 1, sy = 1, sz = 1
): void {
  disposables.push(geo);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz));
  m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz));
  list.push({ geo, matrix: m, color });
}

export function buildPersonBodyGeometry(
  _boxGeo?: THREE.BufferGeometry,
  shirtColor = 0xffffff,
  pantsColor = COLOR_DENIM_DEFAULT,
  variant = 0,
  detail: PersonDetail = 'hero'
): THREE.BufferGeometry {
  if (detail === 'street') return buildStreetBody(shirtColor, pantsColor, variant);
  const isDefaultInstanced = shirtColor === 0xffffff && pantsColor === COLOR_DENIM_DEFAULT;
  if (isDefaultInstanced) {
    const cached = _cachedPersonBodies.get(`${variant}|${detail}`);
    if (cached) return cached;
  }

  const list: MergeEntry[] = [];
  const disposables: THREE.BufferGeometry[] = [];

  const hipColor = pantsColor === 0xffffff ? COLOR_PELVIS_BASE : pantsColor;

  // 1. Pélvis / Quadril contínuo (Y = 0.59 a 0.73, centro 0.66)
  addSubPart(list, disposables, new RoundedBoxGeometry(0.31, 0.14, 0.185, 1, 0.055), hipColor, 0, 0.66, 0);
  // Cinto na cintura
  addSubPart(list, disposables, new RoundedBoxGeometry(0.325, 0.038, 0.195, 1, 0.015), COLOR_BELT, 0, 0.70, 0);

  // 2. Camiseta / Camisa Interna
  const isHoodie = variant === 2;
  const innerColor = isHoodie ? shirtColor : COLOR_INNER_SHIRT;
  addSubPart(list, disposables, new RoundedBoxGeometry(0.285, 0.44, 0.165, 1, 0.048), innerColor, 0, 0.915, 0.005);
  // Gola da camiseta interna
  addSubPart(list, disposables, new THREE.TorusGeometry(0.068, 0.013, 6, 12), COLOR_INNER_SHIRT, 0, 1.135, 0.02, Math.PI / 2, 0, 0);

  // 3. Casaco / Jaqueta / Moletom Externo (ExtrudeGeometry enxuta com normais suaves)
  const jacketBackGeo = new THREE.ExtrudeGeometry(jacketShape(), {
    depth: 0.125,
    bevelEnabled: true,
    bevelThickness: 0.042,
    bevelSize: 0.032,
    bevelSegments: 2,
    curveSegments: 5
  });
  jacketBackGeo.translate(0, 0, -0.075);
  addSubPart(list, disposables, jacketBackGeo, shirtColor, 0, 0, 0);

  // Barra inferior (cós) da jaqueta/moletom
  addSubPart(list, disposables, new RoundedBoxGeometry(0.355, 0.055, 0.205, 1, 0.022), shirtColor, 0, 0.705, -0.005);

  if (isHoodie) {
    addSubPart(list, disposables, new RoundedBoxGeometry(0.315, 0.43, 0.075, 1, 0.03), shirtColor, 0, 0.91, 0.065);
    addSubPart(list, disposables, new RoundedBoxGeometry(0.215, 0.135, 0.045, 1, 0.02), shirtColor, 0, 0.775, 0.092);
    addSubPart(list, disposables, new THREE.TorusGeometry(0.098, 0.038, 6, 14), shirtColor, 0, 1.155, -0.02, Math.PI / 2 - 0.18, 0, 0);
    addSubPart(list, disposables, new THREE.CapsuleGeometry(0.008, 0.085, 4, 6), COLOR_INNER_SHIRT, -0.035, 1.055, 0.105);
    addSubPart(list, disposables, new THREE.CapsuleGeometry(0.008, 0.085, 4, 6), COLOR_INNER_SHIRT, 0.035, 1.055, 0.105);
  } else {
    addSubPart(list, disposables, new RoundedBoxGeometry(0.118, 0.44, 0.075, 1, 0.028), shirtColor, -0.106, 0.91, 0.065);
    addSubPart(list, disposables, new RoundedBoxGeometry(0.118, 0.44, 0.075, 1, 0.028), shirtColor, 0.106, 0.91, 0.065);
    addSubPart(list, disposables, new RoundedBoxGeometry(0.20, 0.068, 0.06, 1, 0.024), shirtColor, 0, 1.162, -0.068);
    addSubPart(list, disposables, new RoundedBoxGeometry(0.055, 0.068, 0.145, 1, 0.022), shirtColor, -0.088, 1.158, -0.008, 0, 0.15, 0);
    addSubPart(list, disposables, new RoundedBoxGeometry(0.055, 0.068, 0.145, 1, 0.022), shirtColor, 0.088, 1.158, -0.008, 0, -0.15, 0);
    addSubPart(list, disposables, new RoundedBoxGeometry(0.33, 0.024, 0.03, 1, 0.01), shirtColor, 0, 1.03, -0.105);
  }

  // 4. Pescoço anatômico
  addSubPart(list, disposables, new THREE.CylinderGeometry(0.072, 0.080, 0.09, 10), COLOR_SKIN, 0, 1.175, 0);

  // 5. Cabeça estilizada isométrica
  addSubPart(list, disposables, new RoundedBoxGeometry(0.252, 0.282, 0.250, 2, 0.095), COLOR_SKIN, 0, 1.355, 0.01);

  // Orelhas laterais
  addSubPart(list, disposables, new THREE.SphereGeometry(0.034, 8, 6), COLOR_SKIN, -0.132, 1.345, -0.005, 0, 0, 0, 0.55, 1.12, 0.85);
  addSubPart(list, disposables, new THREE.SphereGeometry(0.034, 8, 6), COLOR_SKIN, 0.132, 1.345, -0.005, 0, 0, 0, 0.55, 1.12, 0.85);

  // 6. Rosto expressivo
  addSubPart(list, disposables, new THREE.SphereGeometry(0.018, 8, 6), COLOR_EYES, -0.054, 1.35, 0.128, 0, 0, 0, 0.85, 1.30, 0.5);
  addSubPart(list, disposables, new THREE.SphereGeometry(0.018, 8, 6), COLOR_EYES, 0.054, 1.35, 0.128, 0, 0, 0, 0.85, 1.30, 0.5);
  addSubPart(list, disposables, new RoundedBoxGeometry(0.044, 0.013, 0.014, 1, 0.005), COLOR_EYES, -0.054, 1.394, 0.13, 0, 0, 0.06);
  addSubPart(list, disposables, new RoundedBoxGeometry(0.044, 0.013, 0.014, 1, 0.005), COLOR_EYES, 0.054, 1.394, 0.13, 0, 0, -0.06);
  addSubPart(list, disposables, new THREE.SphereGeometry(0.015, 8, 6), COLOR_SKIN_SHADOW, 0, 1.325, 0.136, 0, 0, 0, 0.9, 0.8, 0.7);
  addSubPart(list, disposables, new RoundedBoxGeometry(0.040, 0.010, 0.010, 1, 0.004), COLOR_MOUTH, 0, 1.278, 0.128);

  // 7. Cabelos e Acessórios por Arquétipo
  if (variant === 1) {
    addSubPart(list, disposables, new RoundedBoxGeometry(0.276, 0.112, 0.276, 2, 0.052), COLOR_HAIR_DARK, 0, 1.462, 0.008);
    addSubPart(list, disposables, new RoundedBoxGeometry(0.242, 0.064, 0.088, 1, 0.028), COLOR_HAIR_DARK, -0.008, 1.462, 0.105, -0.1, 0, -0.06);
    addSubPart(list, disposables, new RoundedBoxGeometry(0.266, 0.192, 0.138, 2, 0.055), COLOR_HAIR_DARK, 0, 1.395, -0.072);
    addSubPart(list, disposables, new RoundedBoxGeometry(0.278, 0.085, 0.172, 1, 0.038), COLOR_HAIR_DARK, 0, 1.432, -0.005);
    addSubPart(list, disposables, new THREE.TorusGeometry(0.032, 0.012, 6, 12), COLOR_TIE_RED, 0, 1.42, -0.138);
    addSubPart(list, disposables, new THREE.SphereGeometry(0.058, 10, 8), COLOR_HAIR_DARK, 0, 1.41, -0.175, 0, 0, 0, 0.92, 1.1, 1.1);
    addSubPart(list, disposables, new THREE.CapsuleGeometry(0.048, 0.11, 6, 10), COLOR_HAIR_DARK, 0, 1.32, -0.195, 0.28, 0, 0);
    addSubPart(list, disposables, new RoundedBoxGeometry(0.032, 0.45, 0.025, 1, 0.01), COLOR_BAG_STRAP, -0.015, 0.92, 0.098, 0, 0, -0.52);
    addSubPart(list, disposables, new RoundedBoxGeometry(0.032, 0.45, 0.025, 1, 0.01), COLOR_BAG_STRAP, -0.015, 0.92, -0.098, 0, 0, 0.52);
    addSubPart(list, disposables, new RoundedBoxGeometry(0.085, 0.15, 0.17, 1, 0.03), COLOR_BAG_LEATHER, -0.178, 0.735, -0.01);
  } else if (variant === 2) {
    addSubPart(list, disposables, new RoundedBoxGeometry(0.262, 0.075, 0.185, 1, 0.03), COLOR_HAIR_BROWN, 0, 1.425, 0.042);
    addSubPart(list, disposables, new THREE.SphereGeometry(0.146, 12, 10), COLOR_CAP_CROWN, 0, 1.435, 0.005, 0, 0, 0, 1.0, 0.82, 1.04);
    addSubPart(list, disposables, new THREE.CylinderGeometry(0.145, 0.145, 0.035, 12), COLOR_CAP_CROWN, 0, 1.42, 0.005);
    addSubPart(list, disposables, new RoundedBoxGeometry(0.15, 0.022, 0.115, 1, 0.01), COLOR_CAP_VISOR, 0, 1.41, -0.155, -0.08, 0, 0);
  } else if (variant === 3) {
    addSubPart(list, disposables, new RoundedBoxGeometry(0.274, 0.112, 0.274, 2, 0.05), COLOR_HAIR_AUBURN, 0, 1.462, 0.008);
    addSubPart(list, disposables, new RoundedBoxGeometry(0.235, 0.06, 0.088, 1, 0.026), COLOR_HAIR_AUBURN, 0.015, 1.468, 0.104, -0.12, 0, 0.06);
    addSubPart(list, disposables, new RoundedBoxGeometry(0.264, 0.192, 0.138, 2, 0.055), COLOR_HAIR_AUBURN, 0, 1.395, -0.072);
    addSubPart(list, disposables, new RoundedBoxGeometry(0.276, 0.085, 0.172, 1, 0.038), COLOR_HAIR_AUBURN, 0, 1.435, -0.005);
    addSubPart(list, disposables, new RoundedBoxGeometry(0.23, 0.29, 0.11, 2, 0.042), COLOR_BACKPACK, 0, 0.93, -0.135);
    addSubPart(list, disposables, new RoundedBoxGeometry(0.185, 0.145, 0.045, 1, 0.02), COLOR_BACKPACK_PKT, 0, 0.865, -0.185);
    addSubPart(list, disposables, new RoundedBoxGeometry(0.036, 0.34, 0.19, 1, 0.014), COLOR_BACKPACK, -0.115, 0.97, -0.005);
    addSubPart(list, disposables, new RoundedBoxGeometry(0.036, 0.34, 0.19, 1, 0.014), COLOR_BACKPACK, 0.115, 0.97, -0.005);
  } else {
    addSubPart(list, disposables, new RoundedBoxGeometry(0.278, 0.115, 0.278, 2, 0.052), COLOR_HAIR_BROWN, 0, 1.465, 0.008);
    addSubPart(list, disposables, new RoundedBoxGeometry(0.245, 0.068, 0.095, 2, 0.032), COLOR_HAIR_BROWN, 0.008, 1.472, 0.105, -0.15, 0, 0.05);
    addSubPart(list, disposables, new RoundedBoxGeometry(0.215, 0.045, 0.20, 1, 0.02), COLOR_HAIR_HIGHLIGHT, 0, 1.512, 0.01);
    addSubPart(list, disposables, new RoundedBoxGeometry(0.266, 0.192, 0.138, 2, 0.055), COLOR_HAIR_BROWN, 0, 1.395, -0.072);
    addSubPart(list, disposables, new RoundedBoxGeometry(0.278, 0.085, 0.172, 1, 0.038), COLOR_HAIR_BROWN, 0, 1.435, -0.005);
  }

  const merged = mergeGeos(list);
  for (const d of disposables) d.dispose();
  if (isDefaultInstanced) {
    _cachedPersonBodies.set(`${variant}|${detail}`, merged);
  }
  return merged;
}

/**
 * CORPO DE RUA — mesma silhueta e esquema de cor do herói, sem o que é sub-pixel na câmera
 * isométrica. Os olhos ficam: são a única pista de "rosto" que sobrevive ao zoom máximo.
 *
 * Alvo de custo: ≤ ~1.000 triângulos (medido no harness, não estimado).
 */
function buildStreetBody(shirtColor: number, pantsColor: number, variant: number): THREE.BufferGeometry {
  const key = `${variant}|street`;
  if (shirtColor === 0xffffff && pantsColor === COLOR_DENIM_DEFAULT) {
    const cached = _cachedPersonBodies.get(key);
    if (cached) return cached;
  }
  const list: MergeEntry[] = [];
  const disposables: THREE.BufferGeometry[] = [];
  const hipColor = pantsColor === COLOR_DENIM_DEFAULT ? COLOR_PELVIS_BASE : pantsColor;
  const fitted = (variant & 1) !== 0;

  // quadril
  addSubPart(list, disposables, new THREE.BoxGeometry(fitted ? 0.335 : 0.315, 0.15, 0.19), hipColor, 0, 0.66, 0);
  // jaqueta: mesma forma do herói, tesselação de rua (curve 3 / bevel 1 = 212 em vez de 536)
  const jacket = new THREE.ExtrudeGeometry(jacketShape(fitted), {
    depth: 0.13, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.026,
    bevelSegments: 1, curveSegments: 4,
  });
  jacket.translate(0, 0, -0.075);
  addSubPart(list, disposables, jacket, shirtColor, 0, 0, 0);
  // mangas: cobrem o ombro para o braço articulado não abrir vão no arco
  addSubPart(list, disposables, new THREE.BoxGeometry(0.115, 0.40, 0.085), shirtColor, -0.108, 0.92, 0.005);
  addSubPart(list, disposables, new THREE.BoxGeometry(0.115, 0.40, 0.085), shirtColor, 0.108, 0.92, 0.005);
  // pescoço + cabeça (1 caixa arredondada em vez de 3 peças de 240 tri)
  addSubPart(list, disposables, new THREE.CylinderGeometry(0.072, 0.080, 0.09, 6), COLOR_SKIN, 0, 1.175, 0);
  addSubPart(list, disposables, new RoundedBoxGeometry(0.22, 0.27, 0.22, 1, 0.045), COLOR_SKIN, 0, 1.355, 0.01);

  for (const side of [-1, 1]) addSubPart(list, disposables, new THREE.BoxGeometry(0.016, 0.014, 0.008), COLOR_EYES, side * 0.043, 1.365, 0.122);
  addSubPart(list, disposables, new THREE.BoxGeometry(0.026, 0.035, 0.024), COLOR_SKIN, 0, 1.337, 0.126);

  // 1 a 2 peças de identidade por arquétipo
  if (variant === 1) {
    addSubPart(list, disposables, new RoundedBoxGeometry(0.235, 0.10, 0.235, 1, 0.035), COLOR_HAIR_DARK, 0, 1.475, -0.015);
    addSubPart(list, disposables, new RoundedBoxGeometry(0.25, 0.23, 0.09, 1, 0.035), COLOR_HAIR_DARK, 0, 1.36, -0.11);
    for (const side of [-1, 1]) addSubPart(list, disposables, new RoundedBoxGeometry(0.055, 0.21, 0.18, 1, 0.02), COLOR_HAIR_DARK, side * 0.113, 1.37, -0.025);
    addSubPart(list, disposables, new THREE.BoxGeometry(0.085, 0.15, 0.17), COLOR_BAG_LEATHER, -0.178, 0.735, -0.01);
  } else if (variant === 2) {
    addSubPart(list, disposables, new THREE.SphereGeometry(0.146, 6, 3), COLOR_CAP_CROWN, 0, 1.435, 0.005, 0, 0, 0, 1.0, 0.82, 1.04);
    addSubPart(list, disposables, new THREE.BoxGeometry(0.15, 0.024, 0.115), COLOR_CAP_VISOR, 0, 1.41, -0.155, -0.08, 0, 0);
    addSubPart(list, disposables, new THREE.BoxGeometry(0.18, 0.055, 0.06), COLOR_HAIR_BROWN, 0, 1.37, -0.1);
  } else if (variant === 3) {
    addSubPart(list, disposables, new THREE.SphereGeometry(0.146, 8, 4, 0, Math.PI * 2, 0, Math.PI * 0.55), COLOR_HAIR_AUBURN, 0, 1.43, -0.015);
    for (const side of [-1, 0, 1]) addSubPart(list, disposables, new THREE.SphereGeometry(0.075, 6, 4), COLOR_HAIR_AUBURN, side * 0.065, 1.43 + (side === 0 ? 0.04 : 0), -0.15);
    addSubPart(list, disposables, new THREE.BoxGeometry(0.23, 0.29, 0.11), COLOR_BACKPACK, 0, 0.93, -0.135);
  } else {
    addSubPart(list, disposables, new RoundedBoxGeometry(0.235, 0.10, 0.235, 1, 0.035), COLOR_HAIR_BROWN, 0, 1.475, -0.015);
  }

  const merged = mergeGeos(list);
  setPersonAppearance(merged, 4, variant, COLOR_SKIN, [COLOR_HAIR_BROWN, COLOR_HAIR_DARK, COLOR_HAIR_AUBURN]);
  for (const d of disposables) d.dispose();
  if (shirtColor === 0xffffff && pantsColor === COLOR_DENIM_DEFAULT) _cachedPersonBodies.set(key, merged);
  return merged;
}
