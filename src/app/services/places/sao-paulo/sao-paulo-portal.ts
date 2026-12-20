import { SAO_PAULO_ORIGIN as O } from '../../../models/world-descriptor';
import type { Sp070Port } from '../sp070/sp070-lanes';
import type { TownPack } from '../campos-town/town-pack';

export const SAO_PAULO_PORTAL_PREFIX = 'sp/portal:';
export const SAO_PAULO_PORTAL_IN = 1;
/** Expressa lanes at the portal; the SP-070 lead tapers from these to its own. */
export const SAO_PAULO_PORTAL_LANES = 4;

export interface PortalEnd {
  /** Pack node of the carriageway end. */
  readonly node: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Unit heading of the traffic through the end. */
  readonly tx: number;
  readonly tz: number;
}

function end(node: number, x: number, y: number, z: number, dx: number, dz: number): PortalEnd {
  const length = Math.hypot(dx, dz);
  return Object.freeze({ node, x: O.x + x, y: O.y + y, z: O.z + z, tx: dx / length, tz: dz / length });
}

/** Marginal Expressa ends at the pack's east edge, as `tools/places/sao-paulo/portal.py` cuts them (local metres). */
export const SAO_PAULO_PORTAL = Object.freeze({
  out: end(0, 239.9, 3.79, 193.01, 9.41, 2.63),
  in: end(SAO_PAULO_PORTAL_IN, 239.9, 1.06, 68.45, -8.419707068972896, -3.3107434757212353),
});

/** Every SP-070 lane of the joined carriageways meets the single town lane at the portal centre. */
export function saoPauloPorts(): Sp070Port[] {
  const ports: Sp070Port[] = [];
  for (let index = 0; index < SAO_PAULO_PORTAL_LANES; index++) {
    const { out, in: back } = SAO_PAULO_PORTAL;
    ports.push({ key: `${SAO_PAULO_PORTAL_PREFIX}1:${index}`, direction: 1, index, x: out.x, z: out.z });
    ports.push({ key: `${SAO_PAULO_PORTAL_PREFIX}-1:${index}`, direction: -1, index, x: back.x, z: back.z });
  }
  return ports;
}

/** Throws when the pack no longer ends where the SP-070 lead starts. */
export function checkPortal(pack: TownPack): void {
  for (const portal of [SAO_PAULO_PORTAL.out, SAO_PAULO_PORTAL.in]) {
    const spans = pack.connections.get(portal.node);
    const span = spans?.length === 1 ? spans[0]! : undefined;
    const atEnd = span?.b === portal.node;
    if (span && Math.hypot(O.x + span.x + (atEnd ? span.dx : 0) - portal.x, O.z + span.z + (atEnd ? span.dz : 0) - portal.z) <= .02) continue;
    throw new Error(`São Paulo pack portal ${portal.node} moved`);
  }
}
