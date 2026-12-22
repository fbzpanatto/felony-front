// The survey codes through Water follow tools/places/interlagos/raster.py.
export const enum Ground { None, Asphalt, Paved, Runoff, Paint, Kerb, Grass, Soil, Tree, Building, Water, Gravel }

const pavement = { grip: 1, drag: 0, loose: false, dust: false, roughness: 0 };
const paved = { grip: .84, drag: .36, loose: false, dust: false, roughness: 0 };
const painted = { grip: .74, drag: .62, loose: false, dust: false, roughness: 0 };
const gravel = { grip: 1, drag: 0, loose: true, dust: true, roughness: .008 };
const grass = { grip: .34, drag: 2.35, loose: true, dust: false, roughness: .005 };
const soil = { grip: .43, drag: 3, loose: true, dust: true, roughness: .008 };

export function tyreSurface(ground: Ground) {
  switch (ground) {
    case Ground.Asphalt:
    case Ground.Kerb: return pavement;
    case Ground.Paved: return paved;
    case Ground.Runoff:
    case Ground.Paint: return painted;
    case Ground.Soil: return soil;
    case Ground.Gravel: return gravel;
    default: return grass;
  }
}

export class TyreResidue {
  grass = 0;
  soil = 0;

  roll(distance: number, finish: Ground): void {
    // The first sample and jumps between unrelated positions have no rolling contact.
    if (!(distance > 0 && distance < 4)) return;
    if (finish === Ground.Soil) {
      this.soil = Math.min(1, this.soil + distance / 2.5);
      this.grass = Math.min(this.grass, 1 - this.soil);
    } else if (finish !== Ground.Gravel && tyreSurface(finish).loose) {
      this.grass = Math.min(1, this.grass + distance / 3);
      this.soil = Math.min(this.soil, 1 - this.grass);
    } else if (this.grass || this.soil) {
      const metres = 12 * this.grass + 18 * this.soil;
      const remaining = metres - distance < 1e-6 ? 0 : 1 - distance / metres;
      this.grass *= remaining;
      this.soil *= remaining;
    }
  }

  get grip(): number {
    return 1 - .22 * this.grass - .3 * this.soil;
  }
}
