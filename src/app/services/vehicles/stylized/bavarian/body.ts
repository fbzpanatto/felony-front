import * as THREE from 'three';
import { Pt, SIDES, StylizedWheelSlot } from '../types';
import { PartBin, extrudeProfile, profileTopAt, quadSamples } from '../kit';
import { Dims } from './dims';
import { C } from './palette';
import { archLayoutFor } from './arches';
import { SLAB_BEVEL, SHELL_LIP } from './constants';

/**
 * Silhueta lateral do corpo baixo: para-choque, capô, linha de cintura e tampa
 * do porta-malas. É o perfil que, extrudado em X, vira a carroceria inteira.
 */
export function bodyProfile(d: Dims): Pt[] {
  const f = d.half;
  const noseTop: Pt = [f - 0.120, d.hoodFront];
  return [
    [-f + SHELL_LIP, d.bottom],
    [f - 0.130, d.bottom],
    [f - 0.060, d.bottom + 0.170],
    [f - 0.075, d.bottom + 0.360],
    [f - 0.080, d.hoodFront - 0.060],
    noseTop,
    ...quadSamples(noseTop, [1.640, d.hoodFront + 0.100], [d.cowlZ, d.hoodCowl], 6),
    [d.cowlZ - 0.260, d.belt],
    [-f * 0.625, d.belt],
    [d.deckFrontZ, d.deck],
    [-f + 0.100, d.tailTop],
    [-f + 0.045, d.bottom + 0.400],
    [-f + 0.040, d.bottom + 0.300],
  ];
}

export function bodyTopAt(d: Dims, z: number): number {
  return profileTopAt(bodyProfile(d), z);
}

/**
 * Faixa que acompanha a superfície superior da carroceria entre duas estações:
 * sobe `rise` acima da pele e afunda `sink` nela. Serve para o vinco do
 * para-lama, o ressalto do capô e as faixas pintadas.
 */
export function followProfile(
  d: Dims,
  z0: number,
  z1: number,
  steps: number,
  rise: number,
  sink: number,
  fade: number = 0.18,
): Pt[] {
  const profile = bodyProfile(d);
  const top: Pt[] = [];
  const bottom: Pt[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const z = z0 + (z1 - z0) * t;
    const y = profileTopAt(profile, z);
    const window = fade <= 0 ? 1 : Math.max(0, Math.min(1, t / fade, (1 - t) / fade));
    top.push([z, y + rise * window - 0.024 * (1 - window)]);
    bottom.push([z, y - sink]);
  }
  return [...top, ...bottom.reverse()];
}

/** Mesmo perfil, com os arcos de roda recortados na borda inferior. */
function slabProfile(d: Dims, slots: readonly StylizedWheelSlot[]): Pt[] {
  const base = bodyProfile(d);
  const notches = archLayoutFor(d, slots)
    .filter((arch) => arch.side === 1)
    .sort((a, b) => a.z - b.z)
    .flatMap((arch) => arch.outline);
  return [base[0], ...notches, ...base.slice(1)];
}

/**
 * Núcleo estreito (fecha o assoalho e serve de parede do poço da roda) mais
 * duas chapas laterais chanfradas com o recorte dos arcos.
 */
export function addBody(body: PartBin, d: Dims, slots: readonly StylizedWheelSlot[]): void {
  const wallX = archLayoutFor(d, slots)[0].innerWallX;
  body.add(extrudeProfile(bodyProfile(d), 2 * wallX, 0), C.paint);
  const profile = slabProfile(d, slots);
  const width = d.shellX - wallX + SLAB_BEVEL;
  const center = (d.shellX + wallX - SLAB_BEVEL) / 2;
  for (const side of SIDES) {
    body.add(extrudeProfile(profile, width, SLAB_BEVEL).translate(side * center, 0, 0), C.paint);
  }
}

/** Vincos do para-lama acompanhando o capô até o cowl. */
export function addHoodRails(body: PartBin, d: Dims): void {
  const rail = followProfile(d, d.half - 0.200, d.cowlZ + 0.040, 14, 0.016, 0.030);
  for (const side of SIDES) {
    body.add(extrudeProfile(rail, 0.160, 0.012).translate(side * (d.shellX - 0.118), 0, 0), C.paint);
  }
}

/** Ressalto central do capô: o "power dome" que dá volume à frente. */
export function addHoodDome(body: PartBin, d: Dims): void {
  const dome = followProfile(d, 2.170, d.cowlZ + 0.110, 12, 0.026, 0.030);
  body.add(extrudeProfile(dome, 0.560, 0.024), C.paint);
}

/** Fecha o assoalho: sem isso a pintura do núcleo aparece olhando por baixo. */
export function addUnderbody(trim: PartBin, d: Dims): void {
  const z0 = -d.half + 0.24;
  const z1 = d.half - 0.24;
  trim.add(
    new THREE.BoxGeometry(d.wid - 0.22, 0.02, z1 - z0).translate(0, d.bottom + 0.012, (z0 + z1) / 2),
    C.interior,
  );
}
