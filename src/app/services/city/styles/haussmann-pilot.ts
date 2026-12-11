import type { ShopSink } from '../building-kit';
import { HAUSSMANN_SURFACES } from '../../graphics/haussmann-surface';

export function haussmannSink(sink: ShopSink): ShopSink {
  const key = (value: string): string => HAUSSMANN_SURFACES[`haussmann_${value}`] === undefined ? value : `haussmann_${value}`;
  return {
    proceduralOnly: sink.proceduralOnly,
    box: (k, ...args) => sink.box(key(k), ...args),
    geo: (k, ...args) => sink.geo(key(k), ...args),
  };
}
