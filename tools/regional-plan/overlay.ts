import { planRegion, regionAtPosition, type RegionPlan } from '../../src/app/models/regional-plan';

const START_X = -1_320;
const START_Z = -1_320;
const SPAN = 1_280;
const MAP = 454;
const COLOURS = {
  residential: '#7ac9a6', commercial: '#f0b466', industrial: '#c79ab2',
  park: '#a4ce7e', suburban: '#abc0eb', riverfront: '#70c6d9',
} as const;
const LANES = {
  arterial: ['#f5dbc5', 4],
  collector: ['#f3aa6a', 2.3],
  local: ['#9dafc7', 1.8],
} as const;
const SEEDS = [
  '00000000000000000000000046474734',
  '00000000000000000000000046474736',
];

const xy = (point: { x: number; z: number }): [number, number] => [
  (point.x - START_X) * MAP / SPAN, (point.z - START_Z) * MAP / SPAN,
];
const pointsOf = (edge: RegionPlan['edges'][number]) => edge.points.map(p => xy(p).join(',')).join(' ');

function panel(seed: string, offset: number): string {
  const corner = regionAtPosition(START_X, START_Z);
  const plans = [0, 1].flatMap(j => [0, 1].map(i => planRegion(seed, { i: corner.i + i, j: corner.j + j })));
  const water = plans.flatMap(plan => {
    if (!plan.water) return [];
    const w = plan.water;
    const [x, z] = xy({ x: w.minX, z: w.minZ });
    const [endX, endZ] = xy({ x: w.maxX, z: w.maxZ });
    const [bridgeX] = xy({ x: w.crossing.x, z: w.minZ });
    const inset = w.crossing.halfWidth * MAP / SPAN;
    return [
      `<rect x="${x}" y="${z}" width="${endX - x}" height="${endZ - z}" fill="#1d697e"/>`,
      `<rect x="${bridgeX - inset}" y="${z - 4}" width="${inset * 2}" height="${endZ - z + 8}" fill="#4d8191" stroke="#8de4ef" stroke-dasharray="2 2"/>`,
    ];
  });
  const districts = plans.flatMap(plan => plan.districts.map(district => {
    const at = plan.nodes.find(n => n.id === district.accessNodeId)!;
    const [x, z] = xy(at);
    return `<circle cx="${x}" cy="${z}" r="${9 + district.densityPermille / 120}" fill="${COLOURS[district.use]}" fill-opacity=".36"/>`;
  }));
  const grid = Array.from({ length: 15 }, (_, index) => {
    const p = (index + 1) * MAP / 16;
    const seam = index === 7;
    const lines = seam ? 'stroke="#8b8b93" stroke-dasharray="5 4"' : 'stroke="#324052"';
    return `<line x1="${p}" x2="${p}" y1="0" y2="${MAP}" ${lines}/><line x1="0" x2="${MAP}" y1="${p}" y2="${p}" ${lines}/>`;
  });
  const roads = plans.flatMap(plan => plan.edges.map(edge => {
    const [stroke, weight] = LANES[edge.profile];
    const arrow = edge.directions !== 'both' ? (() => {
      const [a, b] = edge.directions === 'forward' ? edge.points : [...edge.points].reverse();
      const [x, z] = xy(a);
      const [u, v] = xy(b);
      const midX = (x + u) / 2;
      const midZ = (z + v) / 2;
      return `<path d="M${midX - (u - x) * .15} ${midZ - (v - z) * .15} L${midX + (u - x) * .15} ${midZ + (v - z) * .15}" stroke="#d0e1ff" stroke-width="1" marker-end="url(#arrow)"/>`;
    })() : '';
    return `<polyline points="${pointsOf(edge)}" stroke="${stroke}" stroke-width="${weight}" fill="none" stroke-linejoin="round"/>${arrow}`;
  }));
  const markers = plans.flatMap(plan => [
    ...plan.portals.map(node => {
      const [x, z] = xy(node);
      return `<circle cx="${x}" cy="${z}" r="3" fill="#fbf3db" stroke="#25343f"/>`;
    }),
    ...plan.landmarks.map(landmark => {
      const at = plan.nodes.find(n => n.id === landmark.accessNodeId)!;
      const [x, z] = xy(at);
      return `<circle cx="${x}" cy="${z}" r="3" fill="#f7fafc"/><text class="poi" fill="#e6ecf2" x="${x + 6}" y="${z - 5}">${landmark.kind}</text>`;
    }),
  ]);
  return `<g transform="translate(${offset},92)"><text class="seed" fill="#e6ecf2" x="0" y="-16">Seed ${seed.slice(-8)}</text>
<rect width="${MAP}" height="${MAP}" fill="#1a2634" stroke="#526071"/>
${[...districts, ...water, ...grid, ...roads, ...markers].join('\n')}
</g>`;
}

const districtLegend = Object.entries(COLOURS).map(([label, colour], index) => {
  const x = index * 151;
  return `<circle cx="${x + 6}" cy="-4" r="6" fill="${colour}"/><text fill="#e6ecf2" x="${x + 20}" y="0">${label}</text>`;
}).join('');
process.stdout.write(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 658" width="1000" height="658" role="img" aria-labelledby="title desc">
<title id="title">Felony Grid regional planning</title>
<desc id="desc">Two seeded logical graphs, each composed of four 640-metre regions across the negative axes.</desc>
<defs><marker id="arrow" viewBox="0 0 6 6" refX="4" refY="3" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L6 3L0 6z" fill="#d0e1ff"/></marker></defs>
<style>text{font-family:system-ui,sans-serif;fill:#e6ecf2;font-size:13px}.head{font-size:24px;font-weight:650}.seed{font-size:16px;font-weight:600}.poi{font-size:9.5px}</style>
<rect width="1000" height="658" fill="#111923"/>
<text class="head" fill="#e6ecf2" x="28" y="39">Felony Grid regional road plans</text>
${panel(SEEDS[0], 28)}${panel(SEEDS[1], 518)}
<g transform="translate(28,576)">
<path d="M0 -5h24" stroke="#f5dbc5" stroke-width="4"/><text fill="#e6ecf2" x="34">Arterial</text>
<path d="M122 -5h24" stroke="#f3aa6a" stroke-width="2.3"/><text fill="#e6ecf2" x="156">Collector</text>
<path d="M252 -5h24" stroke="#d0e1ff" marker-end="url(#arrow)"/><text fill="#e6ecf2" x="286">One-way street</text>
<rect x="420" y="-12" width="24" height="12" fill="#1d697e"/><text fill="#e6ecf2" x="454">Water reserve</text>
<path d="M589 -5h24" stroke="#8b8b93" stroke-dasharray="5 4"/><text fill="#e6ecf2" x="623">640 m region · thin grid: 80 m chunks</text>
</g><g transform="translate(28,613)">${districtLegend}</g>
<text fill="#e6ecf2" x="28" y="640">Labels mark road access anchors. The highlighted crossing is reserved for a later bridge design.</text>
</svg>
`);
