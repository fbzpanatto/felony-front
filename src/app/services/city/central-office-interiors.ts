type Vertex = readonly [number, number, number];

interface InteriorMesh {
  box(material: string, l: number, r: number, bottom: number, top: number, front: number, back: number): void;
  face(material: string, points: readonly Vertex[]): void;
}

const WOOD = 'centralWalnut';
const OAK = 'centralOak';
const METAL = 'centralBronze';
const SHADES = ['shopCream', 'laBandOchre', 'cnTimberRed', 'shopWallSlate', 'centralOlive'] as const;

function pendant({ box, face }: InteriorMesh, x: number, depth: number, h: number): void {
  box(METAL, x - 0.025, x + 0.025, h - 0.46, h, depth - 0.024, depth + 0.024);
  const ring = (radius: number, y: number) => Array.from({ length: 8 }, (_, i): Vertex => {
    const a = i * Math.PI / 4;
    return [x + Math.cos(a) * radius, y, depth - Math.sin(a) * radius];
  });
  const low = ring(0.24, h - 0.72), high = ring(0.1, h - 0.46);
  low.forEach((point, i) => {
    const n = (i + 1) % low.length;
    face('centralLinen', [point, high[i], high[n], low[n]]);
  });
}

function plant({ box, face }: InteriorMesh, x: number, depth: number): void {
  box('centralShade', x - 0.21, x + 0.21, 0.22, 0.62, depth - 0.2, depth + 0.2);
  for (let i = 0; i < 7; i++) {
    const angle = i * 2.39, y = 0.95 + i % 3 * 0.19;
    const tip: Vertex = [x + Math.cos(angle) * 0.37, y, depth + Math.sin(angle) * 0.37];
    const stem: Vertex = [x, 0.56, depth];
    const crease: Vertex = [(x + tip[0]) / 2, y - 0.09, (tip[2] + depth) / 2];
    const material = i % 2 ? 'shrubOlive' : 'centralOlive';
    for (const side of [-1, 1]) {
      const edge: Vertex = [crease[0] - side * Math.sin(angle) * 0.13, y - 0.18, crease[2] + side * Math.cos(angle) * 0.13];
      const points = [stem, edge, tip, crease];
      face(material, side < 0 ? points : points.reverse());
    }
  }
}

function shelves({ box, face }: InteriorMesh, l: number, r: number, d: number, books: boolean): void {
  const width = r - l;
  box(WOOD, l, r, 0.24, 2.68, d + 0.32, d + 0.39);
  for (const x of [l, l + width / 2, r - 0.07]) box(OAK, x, x + 0.07, 0.24, 2.68, d, d + 0.37);
  for (const [row, y] of [0.52, 1.15, 1.78, 2.44].entries()) {
    box(OAK, l, r, y - 0.07, y, d - 0.035, d + 0.36);
    if (row === 3) break;
    const count = books ? 14 : 8;
    for (let i = 0; i < count; i++) {
      if ((i + row * 5) % 7 === 1) continue;
      const x = l + 0.14 + i * (width - 0.22) / count;
      const w = (width - 0.24) / count * (0.54 + ((i + row) % 4) * 0.11);
      const top = y + (books ? 0.23 : 0.14) + ((i * 3 + row) % 5) * 0.039;
      const front = d + 0.06 + (i % 3) * 0.033;
      const shade = SHADES[(i * 3 + row * 2) % SHADES.length];
      face(shade, [[x, y, front], [x + w, y, front], [x + w, top, front], [x, top, front]]);
      face(shade, [[x, top, front], [x + w, top, front], [x + w, top, d + 0.3], [x, top, d + 0.3]]);
    }
  }
}

export function centralCafe(mesh: InteriorMesh, l: number, r: number, depth: number, head: number): void {
  const { box } = mesh;
  const mid = l + (r - l) * 0.42;
  shelves(mesh, l + 0.36, mid + 0.55, depth - 0.48, false);
  box(WOOD, l + 0.28, mid + 0.59, 0.23, 1.03, 1.78, 2.62);
  box(OAK, l + 0.23, mid + 0.66, 1.03, 1.13, 1.72, 2.72);
  for (let i = 0; i < 8; i++) {
    const x = l + 0.42 + i * (mid - l) / 8;
    box(OAK, x, x + 0.045, 0.32, 1.02, 1.752, 1.783);
  }
  const espresso = l + (mid - l) * 0.62;
  box('shopSteel', espresso - 0.48, espresso + 0.48, 1.13, 1.54, 2.16, 2.51);
  box(METAL, espresso - 0.43, espresso + 0.43, 1.24, 1.38, 2.10, 2.16);
  for (const offset of [-0.26, -0.02, 0.22]) box('shopCream', espresso + offset, espresso + offset + 0.12, 1.54, 1.66, 2.23, 2.35);
  for (let i = 0; i < 4; i++) {
    const x = l + 0.7 + i * (mid - l) / 4;
    box(METAL, x - 0.035, x + 0.035, 0.23, 0.68, 1.22, 1.29);
    box(OAK, x - 0.2, x + 0.2, 0.68, 0.77, 1.07, 1.45);
  }
  const table = (mid + r) / 2;
  for (const d of [1.85, 3.48]) {
    box(METAL, table - 0.045, table + 0.045, 0.23, 0.92, d, d + 0.11);
    box(OAK, table - 0.53, table + 0.53, 0.91, 1.03, d - 0.38, d + 0.45);
    for (const s of [-1, 1]) {
      const x = table + s * 0.82;
      box(WOOD, x - 0.1, x + 0.1, 0.23, 0.67, d - 0.07, d + 0.14);
      box(OAK, x - 0.22, x + 0.22, 0.64, 0.73, d - 0.19, d + 0.24);
      const back = x + s * 0.19;
      box(WOOD, back - 0.05, back + 0.05, 0.72, 1.17, d - 0.19, d + 0.24);
    }
  }
  pendant(mesh, l + (mid - l) * 0.58, 1.26, head - 0.12);
  pendant(mesh, table, 1.53, head - 0.16);
  plant(mesh, r - 0.65, 0.92);
}

export function centralBookshop(mesh: InteriorMesh, l: number, r: number, depth: number, head: number): void {
  const { box, face } = mesh;
  const mid = (l + r) / 2;
  shelves(mesh, l + 0.43, mid - 0.45, depth - 0.50, true);
  shelves(mesh, mid + 0.52, r - 0.43, depth - 0.50, true);
  shelves(mesh, r - 2.22, r - 0.38, 1.66, true);
  const table = l + (r - l) * 0.24;
  box(WOOD, table - 1.47, table + 1.47, 0.23, 0.93, 1.08, 1.87);
  box(OAK, table - 1.51, table + 1.51, 0.93, 1.02, 1.03, 1.92);
  for (let i = 0; i < 6; i++) {
    const x = table + (i - 2.5) * 0.445;
    const d = 1.2 + i % 2 * 0.24;
    const cover = SHADES[i % SHADES.length];
    face(cover, [[x - 0.15, 1.025, d], [x + 0.15, 1.025, d], [x + 0.15, 1.36, d + 0.23], [x - 0.15, 1.36, d + 0.23]]);
    face('shopCream', [[x - 0.15, 1.36, d + 0.23], [x + 0.15, 1.36, d + 0.23], [x + 0.15, 1.36, d + 0.27], [x - 0.15, 1.36, d + 0.27]]);
  }
  const table2 = r - (r - l) * 0.25;
  box(WOOD, table2 - 0.73, table2 + 0.73, 0.23, 0.91, 2.51, 3.49);
  box(OAK, table2 - 0.79, table2 + 0.79, 0.91, 1.03, 2.45, 3.55);
  for (const [i, x] of [table2 - 0.42, table2, table2 + 0.42].entries()) {
    box('shopCream', x - 0.15, x + 0.15, 1.03, 1.12, 2.66, 3.09);
    box(SHADES[i + 2], x - 0.16, x + 0.16, 1.12, 1.16, 2.65, 3.10);
  }
  pendant(mesh, table, 1.21, head - 0.12);
  pendant(mesh, table2, 1.53, head - 0.16);
}

export function centralLobby(mesh: InteriorMesh, l: number, r: number, depth: number, head: number): void {
  const { box } = mesh;
  const mid = (l + r) / 2;
  const desk = l + (r - l) * 0.28;
  box(WOOD, desk - 0.87, desk + 0.89, 0.23, 1.03, 2.19, 3.02);
  box(OAK, desk - 0.91, desk + 0.92, 1.03, 1.14, 2.11, 3.10);
  box(METAL, desk + 0.21, desk + 0.68, 1.15, 1.51, 2.61, 2.67);
  box(WOOD, desk - 0.63, desk - 0.4, 1.14, 1.48, 2.42, 2.6);
  box('centralLinen', desk - 0.73, desk - 0.28, 1.48, 1.69, 2.35, 2.66);
  box(WOOD, mid - 0.95, mid + 0.95, 0.23, 2.78, depth - 0.21, depth - 0.05);
  box('centralShade', mid - 0.76, mid + 0.76, 0.23, 2.61, depth - 0.27, depth - 0.20);
  box(METAL, mid - 0.025, mid + 0.025, 0.23, 2.61, depth - 0.29, depth - 0.26);
  box('shopSteel', mid + 1.07, mid + 1.19, 1.25, 1.58, depth - 0.20, depth - 0.14);
  box('centralOlive', r - 1.63, r - 0.58, 0.28, 0.69, 3.03, 3.78);
  box('centralOlive', r - 1.63, r - 0.58, 0.69, 1.02, 3.64, 3.78);
  plant(mesh, r - 0.87, 1.55);
  pendant(mesh, mid, 1.84, head - 0.12);
}
