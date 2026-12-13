import type { LampZones, Zone } from './glb-texture-lamps';

function pair([x, y, z, radius]: Zone): readonly Zone[] {
  return [[x, y, z, radius], [-x, y, z, radius]];
}

function indicators(...left: Zone[]): LampZones {
  return { blinkL: left, blinkR: left.map(([x, y, z, radius]): Zone => [-x, y, z, radius]) };
}

// Bounds include lens-edge triangles. The UV masks still define the illuminated outline.
export const LAMP_MAP_ZONES = {
  kaido: {
    head: pair([0.14, 0.143, 0.39, 0.073]),
    tail: pair([0.126, 0.176, -0.453, 0.062]),
    reverse: pair([0.105, 0.169, -0.458, 0.042]),
    ...indicators([0.149, 0.095, 0.421, 0.043], [0.123, 0.11, -0.47, 0.042]),
  },
  countach: {
    head: pair([0.148, 0.115, 0.437, 0.072]),
    tail: pair([0.093, 0.165, -0.476, 0.107]),
    ...indicators([0.16, 0.086, 0.458, 0.05], [0.148, 0.165, -0.455, 0.11]),
  },
  dmc: {
    head: pair([0.135, 0.155, 0.465, 0.076]),
  },
  c5: {
    tail: pair([0.121, 0.176, -0.46, 0.076]),
    ...indicators([0.197, 0.095, 0.415, 0.053], [0.15, 0.175, -0.454, 0.055]),
  },
  kansainx: {
    head: pair([0.136, 0.157, 0.43, 0.065]),
    ...indicators([0.162, 0.157, 0.419, 0.055], [0.129, 0.19, -0.45, 0.04]),
  },
  van: {
    tail: pair([0.217, 0.227, -0.482, 0.058]),
    ...indicators([0.204, 0.163, 0.465, 0.048], [0.217, 0.173, -0.482, 0.039]),
    reverse: pair([0.217, 0.173, -0.482, 0.039]),
  },
  escort: {
    head: pair([0.155, 0.188, 0.447, 0.101]),
  },
  esprit: {
    head: pair([0.144, 0.152, 0.412, 0.119]),
    ...indicators([0.186, 0.153, 0.38, 0.074], [0.185, 0.19, -0.413, 0.065]),
  },
  fuoco: {
    head: pair([0.145, 0.128, 0.42, 0.079]),
  },
  hatch: {
    head: pair([0.181, 0.173, 0.421, 0.096]),
    tail: [...pair([0.193, 0.198, -0.45, 0.139]), [0, 0.365, -0.403, 0.095]],
    ...indicators([0.209, 0.119, 0.445, 0.054], [0.184, 0.232, -0.443, 0.096]),
  },
  kanjo: {
    head: pair([0.169, 0.181, 0.395, 0.096]),
  },
  muscle: {
    tail: pair([0.145, 0.195, -0.45, 0.075]),
    ...indicators([0.194, 0.108, 0.442, 0.055]),
  },
  sedan: {
    tail: pair([0.139, 0.177, -0.455, 0.097]),
    ...indicators([0.203, 0.119, 0.435, 0.047], [0.167, 0.164, -0.452, 0.07]),
  },
} satisfies Record<string, LampZones>;
