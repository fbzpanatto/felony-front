/**
 * T04 — Apoio de via elevada para veículos (jogador, tráfego e polícia).
 *
 * Resolve a superfície que sustenta o veículo a cada passo de movimento, com
 * histerese pela estação anterior (quem está no viaduto segue nele; quem está no
 * solo só entra pelas pontas baixas e alinhado). Também resolve as colisões de
 * borda (parapetos, quando no viaduto) e o teto da estrutura (ponte baixa, quando
 * no solo sob o tabuleiro).
 */
import * as THREE from 'three';
import { Vehicle } from '../../models/vehicle';
import { CAPTURE_S, ISLAND_MIN, ViaductSupport, pilotViaduct } from '../../models/viaduct';
import type { DeckSample } from '../../models/world-bridges';
import { placeGroundY, ridePlaceRoad } from './place-support';
import type { PreviewWorld } from '../city/drive-world';
import { applyAxleHeights } from '../places/real-road/axle-support';
import { rideStreetOverpass, setStreetOverpass } from './street-overpass-support';
import type { BarrierContact } from './wall-contact';

const SUP: ViaductSupport = {
  s: 0, y: 0, tx: 1, tz: 0, grade: 0, curvature: 0, lateral: 0,
  section: 'deck', lane: 0, lanes: 1, edgeL: 0, edgeR: 0,
};

/** Rumo do veículo no plano XZ (mesma convenção de Vehicle.angle). */
function heading(v: Vehicle, out: { x: number; z: number }): void {
  out.x = Math.sin(v.angle);
  out.z = Math.cos(v.angle);
}

const H = { x: 1, z: 0 };

export type StreetDeck = (x: number, z: number, out: DeckSample) => boolean;

let streetDeck: StreetDeck | null = null;
const DECK: DeckSample = { y: 0, dy: 0, tx: 1, tz: 0 };

export function setStreetDeck(deck: StreetDeck | null): void {
  streetDeck = deck;
}

export function setOrganicSurfaces(source: Pick<PreviewWorld['source'], 'riverDeckAt' | 'overpassAt'> | null): void {
  setStreetDeck(source ? (x,z,out) => source.riverDeckAt(x,z,out) : null);
  setStreetOverpass(source ? (x,z,out) => source.overpassAt(x,z,out) : null);
}

const AXLE: DeckSample = { y: 0, dy: 0, tx: 1, tz: 0 };

/** Deck height at a street-city point (0 off the deck): what a walker or a wheel stands on. */
export function streetDeckY(x: number, z: number): number {
  return placeGroundY(x, z) ?? (streetDeck?.(x, z, AXLE) ? AXLE.y : 0);
}

export function viaductSurfaceY(v: Vehicle, x: number, z: number): number {
  return pilotViaduct().supportAt(x, z, SUP, v.roadSegS)?.y ?? v.roadY;
}

function axleDeckY(x: number, z: number): number | null {
  return streetDeck?.(x, z, AXLE) ? AXLE.y : null;
}

function clearDeckRide(v: Vehicle): void {
  if (v.roadY !== 0 || v.roadGrade !== 0 || v.roadCurv !== 0) { v.roadY = 0; v.roadGrade = 0; v.roadCurv = 0; }
}

/**
 * Street-city river bridges: ground-level support with a vertical profile; roadSegS stays -1 so curbs and wall hits keep working.
 * The deck is sampled under both axles, not only at the centre: the rigid body then touches it at the axles, so a car straddling the ramp foot does not sink.
 */
export function rideStreetDeck(v: Vehicle): void {
  if (ridePlaceRoad(v) || rideStreetOverpass(v)) return;
  if (!streetDeck) return clearDeckRide(v);
  const onCentre = streetDeck(v.pos.x, v.pos.y, DECK);
  heading(v, H);
  const half = v.wheelbase / 2;
  const front = axleDeckY(v.pos.x + H.x * half, v.pos.y + H.z * half);
  const rear = axleDeckY(v.pos.x - H.x * half, v.pos.y - H.z * half);
  if (!onCentre && front === null && rear === null) return clearDeckRide(v);
  const tangent = onCentre && front !== null && rear !== null ? DECK.dy * (H.x * DECK.tx + H.z * DECK.tz) : undefined;
  applyAxleHeights(v, v.wheelbase, front ?? 0, rear ?? 0, tangent);
  v.roadCurv = 0;
}

/** Atualiza roadY/roadSegS/roadGrade/roadCurv do veículo. Chamar a cada passo. */
export function updateVehicleSupport(v: Vehicle): void {
  const via = pilotViaduct();
  heading(v, H);
  if (v.roadSegS >= 0) {
    const got = via.supportAt(v.pos.x, v.pos.y, SUP, v.roadSegS);
    if (got) {
      v.roadSegS = SUP.s;
      v.roadY = SUP.y;
      const dir = H.x * SUP.tx + H.z * SUP.tz >= 0 ? 1 : -1;
      v.roadGrade = SUP.grade * dir;
      v.roadCurv = SUP.curvature;
      return;
    }
    v.clearSupport();
    return;
  }
  const got = via.supportAt(v.pos.x, v.pos.y, SUP, -1);
  if (!got) {
    rideStreetDeck(v);
    return;
  }
  // Entrada só pelas pontas baixas e alinhado com o sentido da via (mão única).
  const align = H.x * SUP.tx + H.z * SUP.tz;
  if (SUP.s < CAPTURE_S || SUP.y > 1.2 || SUP.lane < 0 || Math.abs(align) < 0.5) {
    rideStreetDeck(v);
    return;
  }
  v.roadSegS = SUP.s;
  v.roadY = SUP.y;
  v.roadGrade = SUP.grade * Math.sign(align);
  v.roadCurv = SUP.curvature;
}

/**
 * Bordas do recuo no térreo (SUP já projetado): o meio-fio recuado à esquerda e a
 * ilha entre a alça e a avenida à direita devolvem o veículo à faixa.
 */
function leadInHit(v: Vehicle, body: number, px: number, pz: number, out: THREE.Vector2): boolean {
  const via = pilotViaduct();
  const left = via.outerLeftAt(SUP.s);
  let push = 0;
  // Antes de o recuo abrir, a borda esquerda da faixa ainda está dentro da avenida.
  if (SUP.lateral + body > left && via.apronSide(px + SUP.tz * body, pz - SUP.tx * body) > via.spec.curbOffset) {
    push = left - body - SUP.lateral;
  } else {
    const gap = via.islandGapAt(SUP.s);
    if (gap < ISLAND_MIN) return false;
    const edge = via.outerRightAt(SUP.s);
    if (SUP.lateral - body >= edge || SUP.lateral + body <= edge - gap) return false;
    push = SUP.lateral >= edge - gap / 2 ? edge + body - SUP.lateral : edge - gap - body - SUP.lateral;
  }
  v.pos.x += SUP.tz * push;
  v.pos.y -= SUP.tx * push;
  const sgn = Math.sign(push);
  out.set(SUP.tz * sgn, -SUP.tx * sgn);
  return true;
}

/**
 * Colisão de mundo do veículo com o viaduto. No viaduto: parapetos nas bordas da
 * pista (sondas dianteira/central/traseira). No solo: o teto da estrutura quando o
 * vão é baixo demais para o veículo (empurra lateralmente para fora do corredor).
 * Retorna a normal em `out` (ou null), como `RoadQuery.collide`.
 */
export function viaductCollide(v: Vehicle, out: THREE.Vector2, contact?: BarrierContact): THREE.Vector2 | null {
  if (contact) contact.structural = false;
  const cornerHit = cornersCollide(v, out, contact);
  return viaductAxisCollide(v, out, contact) ?? (cornerHit ? out : null);
}

const CORNER_STEPS = [-1, -0.5, 0, 0.5, 1] as const;

/**
 * Sondas nos cantos e nas laterais do corpo: um veículo comprido que curva na alça
 * leva os cantos para fora da faixa mesmo com o eixo dentro dela (mesma ideia das
 * sondas de caixa de `RoadQuery.collide`).
 */
function cornersCollide(v: Vehicle, out: THREE.Vector2, contact?: BarrierContact): boolean {
  const via = pilotViaduct();
  const fx = Math.sin(v.angle), fz = Math.cos(v.angle);
  const half = v.spec.wid / 2;
  const prevS = v.roadSegS;
  let hit = false;
  for (const k of CORNER_STEPS) {
    for (let side = -1; side <= 1; side += 2) {
      const px = v.pos.x + fx * v.halfLen * k + fz * half * side;
      const pz = v.pos.y + fz * v.halfLen * k - fx * half * side;
      if (!via.supportAt(px, pz, SUP, prevS)) continue;
      if (SUP.s < via.walkStart) {
        if (!leadInHit(v, 0.05, px, pz, out)) continue;
      } else if (prevS >= 0) {
        const p2 = PROBE.set(px, pz);
        if (!via.collideEdge(SUP.s, p2, 0.05, N2)) continue;
        if (contact) contact.structural = true;
        v.pos.x += p2.x - px;
        v.pos.y += p2.y - pz;
        out.set(N2.x, N2.y);
      } else continue;
      contact?.wall?.add(out, v.halfLen * k, half * side);
      hit = true;
    }
  }
  return hit;
}

function viaductAxisCollide(v: Vehicle, out: THREE.Vector2, contact?: BarrierContact): THREE.Vector2 | null {
  const via = pilotViaduct();
  if (v.roadSegS >= 0) {
    const fx = Math.sin(v.angle), fz = Math.cos(v.angle);
    let hit = false;
    for (let probe = -1; probe <= 1; probe++) {
      const px = probe === 0 ? v.pos.x : v.pos.x + fx * v.halfLen * probe;
      const pz = probe === 0 ? v.pos.y : v.pos.y + fz * v.halfLen * probe;
      const got = via.supportAt(px, pz, SUP, v.roadSegS);
      if (!got) continue;
      if (SUP.s < via.walkStart) {
        if (!leadInHit(v, probe === 0 ? v.spec.wid / 2 : 0.2, px, pz, out)) continue;
        contact?.wall?.add(out, v.halfLen * probe);
        hit = true;
        continue;
      }
      const p2 = PROBE.set(px, pz);
      if (via.collideEdge(SUP.s, p2, v.spec.wid / 2, N2)) {
        if (contact) contact.structural = true;
        // Move o veículo inteiro pela correção da sonda.
        v.pos.x += p2.x - px;
        v.pos.y += p2.y - pz;
        out.set(N2.x, N2.y);
        contact?.wall?.add(out, v.halfLen * probe);
        hit = true;
      }
    }
    return hit ? out : null;
  }
  const fx = Math.sin(v.angle), fz = Math.cos(v.angle);
  let hit = false;
  for (let probe = -1; probe <= 1; probe++) {
    const px = v.pos.x + fx * v.halfLen * probe, pz = v.pos.y + fz * v.halfLen * probe;
    if (!via.supportAt(px, pz, SUP, -1)) continue;
    if (SUP.s < via.walkStart) {
      if (!leadInHit(v, probe === 0 ? v.spec.wid / 2 : 0.2, px, pz, out)) continue;
      contact?.wall?.add(out, v.halfLen * probe);
      hit = true;
      continue;
    }
    if (SUP.y - via.spec.deckThickness >= v.spec.hgt + 0.25) continue;
    if (SUP.lane >= 0 && SUP.y <= 1.2) continue;
    const outL = via.outerLeftAt(SUP.s), outR = via.outerRightAt(SUP.s);
    const left = SUP.lateral >= (outL + outR) / 2;
    const half = probe === 0 ? v.spec.wid / 2 : 0.2 + (v.spec.wid / 2) * Math.abs(fx * SUP.tx + fz * SUP.tz);
    if (contact) contact.structural = true;
    const delta = (left ? outL + half : outR - half) - SUP.lateral;
    v.pos.x += SUP.tz * delta;
    v.pos.y -= SUP.tx * delta;
    const sgn = left ? 1 : -1;
    out.set(SUP.tz * sgn, -SUP.tx * sgn);
    contact?.wall?.add(out, v.halfLen * probe);
    hit = true;
  }
  return hit ? out : null;
}

const PROBE = new THREE.Vector2();
const N2 = new THREE.Vector2();

export function viaductWrongWay(v: Vehicle): boolean {
  pilotViaduct().pointAt(v.roadSegS, SUP);
  return v.vel.x * SUP.tx + v.vel.y * SUP.tz < -2;
}

export function underDeck(x: number, z: number, y: number): boolean {
  const under = pilotViaduct().undersideAt(x, z, SUP);
  return under !== null && under > y + 1.6;
}

/** Vincula à alça quem ESCOLHEU o viaduto (tráfego, viatura): a posição sozinha só captura depois que a alça deixa a faixa. */
export function attachToRamp(v: Vehicle): void {
  if (v.roadSegS >= 0) return;
  const via = pilotViaduct();
  if (!via.supportAt(v.pos.x, v.pos.y, SUP, -1) || SUP.lane < 0 || SUP.s >= CAPTURE_S) return;
  if (Math.sin(v.angle) * SUP.tx + Math.cos(v.angle) * SUP.tz < 0.7) return;
  v.roadSegS = SUP.s;
  v.roadY = SUP.y;
}

/** Sobre a pista da alça de entrada (asfalto que cruza a calçada no nível do chão). */
export function onRampApron(x: number, z: number): boolean {
  const via = pilotViaduct();
  return via.supportAt(x, z, SUP, -1) !== null && SUP.lane >= 0 && SUP.s < via.walkStart;
}
