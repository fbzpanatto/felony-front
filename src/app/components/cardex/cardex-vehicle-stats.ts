import type { VehicleSpec } from '../../models/types';
import { computeTrueStats } from '../../services/garage/dyno';

const number = new Intl.NumberFormat('pt-BR');
const signed = new Intl.NumberFormat('pt-BR', { signDisplay: 'exceptZero' });

function metric(value: number, baseline: number | undefined, precision: number, unit = '', smallerIsBetter = false, label = '') {
  const current = Math.round(value * precision);
  const stock = baseline === undefined ? undefined : Math.round(baseline * precision);
  const display = Number.isFinite(current) ? number.format(current / precision) + unit : '—';
  if (stock === undefined) return { display, delta: null };

  const change = current - stock;
  if (current === stock || Number.isNaN(change)) {
    return { display, delta: { label, text: 'Igual', effect: 'Igual' } };
  }

  const better = smallerIsBetter ? change < 0 : change > 0;
  const text = Number.isFinite(change) ? signed.format(change / precision) + unit
    : Number.isFinite(current) ? 'Passou a atingir' : 'Não atinge mais';
  return { display, delta: { label, text, effect: better ? 'Melhorou' : 'Piorou' } };
}

export function vehicleCardStats(spec: VehicleSpec, factory?: VehicleSpec) {
  const stats = computeTrueStats(spec);
  const stock = factory ? computeTrueStats(factory) : undefined;
  return [
    { label: 'Vel. máx.', values: [metric(stats.trueMaxSpeed * 3.6, stock && stock.trueMaxSpeed * 3.6, 1, ' km/h')] },
    { label: 'Pico com nitro', values: [metric(stats.boostMaxSpeed * 3.6, stock && stock.boostMaxSpeed * 3.6, 1, ' km/h')] },
    { label: '0–100', values: [metric(stats.time100, stock?.time100, 100, ' s', true)] },
    { label: 'Frenagem', values: [metric(stats.trueBrake, stock?.trueBrake, 10, ' m/s²')] },
    { label: 'Controle', values: [
      metric(stats.trueGrip, stock?.trueGrip, 10, '', false, 'Aderência'),
      metric(stats.trueLateralG, stock?.trueLateralG, 100, ' G', false, 'Curva'),
    ] },
    { label: 'Lataria', values: [metric(stats.hp, stock?.hp, 1, ' PV')] },
    { label: 'Massa', values: [metric(stats.mass * 1000, stock && stock.mass * 1000, 1, ' kg', true)] },
  ];
}
