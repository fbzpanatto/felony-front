import { PART_SLOTS, emptyVehicleParts, type PartDef, type PartMods, type PartSlot, type PartTier, type VehicleParts } from '../../models/part';
import type { ApiPartSpec, ApiStoredVehicle } from '../api/api.types';
import { PART_BY_ID, PART_META } from './parts-catalog';

export function partsFromApi(v: ApiStoredVehicle): VehicleParts {
  const slots = emptyVehicleParts();
  for (const slot of PART_SLOTS) {
    const id = v.parts?.[slot];
    slots[slot] = typeof id === 'string' && id.length ? id : null;
  }
  return slots;
}

export function defFromServer(p: ApiPartSpec): PartDef {
  const meta = PART_META[p.id];
  const mods = modsFromApi(p);
  // Servidor manda slot/tier; o meta local é só fallback de peça desconhecida.
  const slot = (p.slot || meta?.slot) as PartSlot;
  const tier = (p.tier || meta?.tier) as PartTier;
  return {
    id: p.id,
    slot,
    tier,
    name: meta?.name ?? 'PEÇA SEM NOME',
    short: meta?.short ?? p.id.toUpperCase(),
    flavor: meta?.flavor ?? 'Peça do catálogo novo — o mecânico ainda não escreveu a ficha dela.',
    icon: meta?.icon ?? '🧩',
    mods,
    price: p.price_cents / 100,
  };
}

function modsFromApi(p: ApiPartSpec): PartMods {
  const m: PartMods = {};
  for (const [chave, valor] of Object.entries(p.mods ?? {})) {
    if (typeof valor === 'number' && ehAtributoDePeca(chave)) m[chave] = valor;
  }
  // Catálogo antigo pode vir sem `mods`: usa a ficha local pelo id.
  if (!Object.keys(m).length) return PART_BY_ID.get(p.id)?.mods ?? {};
  return m;
}

function ehAtributoDePeca(chave: string): chave is keyof PartMods {
  return chave === 'maxSpeed' || chave === 'accel' || chave === 'brake'
    || chave === 'grip' || chave === 'maxLateralG' || chave === 'driftGrip'
    || chave === 'hp' || chave === 'mass' || chave === 'offroad' || chave === 'steerMax'
    || chave === 'boostPower' || chave === 'boostDuration';
}
