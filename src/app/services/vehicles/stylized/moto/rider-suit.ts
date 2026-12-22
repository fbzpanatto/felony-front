import * as T from 'three';
import { SUPERBIKE_RACE_PAINTS } from '../../../../models/vehicle-paints';
import { characterMaterial } from '../../../graphics/anime-character';
import { loadRaceAtlas } from './race-paint';

const ink = '#101625', trim = '#35405a', white = '#fffdf3', sky = '#39dcea';
const colors = [
  ['#ff570c', white, ink], [sky, '#f41232', '#062b62'], ['#bcfa05', white, ink],
  ['#6324dc', '#ff207c', sky], ['#ffcc01', white, ink],
] as const;

type Pen = CanvasRenderingContext2D;

function fill(p: Pen, color: string, d: string) {
  p.fillStyle = color;
  p.fill(new Path2D(d));
}

function mirror(p: Pen, draw: () => void) {
  draw();
  p.save();
  p.translate(256, 0);
  p.scale(-1, 1);
  draw();
  p.restore();
}

function suit(p: Pen, i: number, art: CanvasImageSource): void {
  const [main, stripe, edge] = colors[i];
  const number = (x: number, y: number, w: number) => {
    p.drawImage(art, 528 + i % 3 * 168, 696 + Math.floor(i / 3) * 168, 144, 128, x - w / 2, y, w, w * 8 / 9);
  };
  p.fillStyle = ink;
  p.fillRect(0, 0, 512, 340);
  p.fillStyle = main;
  p.fillRect(0, 17, 256, 93);
  p.drawImage(art, i % 2 * 512, Math.floor(i / 2) * 336, 512, 336, 0, 30, 256, 80);
  mirror(p, () => {
    fill(p, ink, 'M0 6H128V26L94 35L74 69L82 54L97 45L110 43L68 67L56 97L93 83L128 93V170H0V87L31 79L55 53L9 72L0 60Z');
    fill(p, main, 'M128 20L77 40L61 72L92 51L128 48ZM128 93L80 77L54 108L86 94L128 121Z');
    fill(p, stripe, 'M128 31L84 47L65 66L99 48L128 44ZM128 102L70 74L56 91L74 83L128 114ZM2 37L36 57L58 43L36 68L2 51Z');
    fill(p, trim, 'M3 105L36 83L54 91L35 88ZM83 106L128 127L101 122L106 129Z');
    fill(p, edge, 'M54 72L94 32L76 61L79 53ZM73 91L123 119L82 103Z');
    fill(p, white, 'M83 42L111 30L93 40ZM76 89L106 105L81 95Z');
    for (let k = 0; k < 5; k++) {
      p.fillStyle = '#46516a';
      p.fillRect(38, 105 + k * 4, 23 - k, 2);
    }
  });
  fill(p, ink, 'M0 0H4V127H0ZM252 0H256V127H252Z');
  fill(p, main, 'M0 132L128 137L256 132V142L128 147L0 142Z');
  fill(p, trim, 'M98 11L128 17L159 11L148 19H109Z M50 6L79 14L53 13Z M204 6L177 14L205 13Z');
  number(128, 36, 65);
  number(21, 53, 22);

  p.save();
  p.translate(256, 0);
  p.fillStyle = main;
  p.fillRect(0, 0, 256, 159);
  mirror(p, () => {
    fill(p, ink, 'M0 0H104L84 45L25 84L51 62L0 88V60L38 36L0 57Z M0 94L86 74L64 101L100 85L42 126L128 145V169H0V126L32 113L0 117Z');
    fill(p, edge, 'M0 14L91 2L70 29L22 58L68 22L0 32Z M0 79L91 52L54 85L83 74L28 111L43 92L0 107Z');
    fill(p, stripe, 'M0 40L80 6L41 39L54 25L0 58Z M0 78L64 64L48 80L19 78L31 74Z M0 118L69 99L49 115L57 107L0 137Z');
    fill(p, white, 'M0 59L31 43L16 55Z M66 49L94 19L85 38Z M26 126L57 110L38 123Z');
    fill(p, ink, 'M128 44L113 39L101 14L118 25L125 39H128Z M91 122L126 129V145L113 140Z');
    fill(p, trim, 'M100 126L123 132L121 137Z');
  });
  fill(p, ink, 'M75 67Q128 46 181 67L187 86L171 109Q128 131 85 109L69 86Z');
  fill(p, '#123454', 'M80 70Q128 54 176 70L182 85L167 106Q128 123 89 106L74 85Z');
  fill(p, '#21769d', 'M79 76Q128 59 178 74L181 83L162 84L150 93L144 89L127 100L105 91L97 94L82 86Z');
  fill(p, '#90fcff', 'M81 72Q105 62 140 65L102 72L96 80L93 76L78 84Z M162 73L178 77L181 85Z');
  fill(p, white, 'M94 69L122 65L105 70L92 87L88 87Z M90 90L86 95L85 90Z M145 66L155 67L160 71Z');
  mirror(p, () => {
    fill(p, '#091122', 'M61 77L73 76L80 91L73 97L61 94L57 85Z');
    fill(p, trim, 'M64 80H71L76 90L70 94L61 89Z');
    fill(p, white, 'M64 82H70L63 86Z');
    fill(p, '#141526', 'M80 97L99 118L79 111L101 125L76 118Z');
    fill(p, stripe, 'M80 127L97 135L111 148L81 136Z');
  });
  p.beginPath();
  p.rect(0, 0, 256, 170);
  p.clip();
  number(0, 66, 48);
  number(256, 66, 48);
  p.restore();

  for (let part = 0; part < 4; part++) {
    p.save();
    p.translate(128 * part, 170);
    const boot = part >= 2;
    fill(p, main, boot
      ? 'M0 0H128V65L66 99L0 65Z M0 111L64 119L128 111V132L64 145L0 132Z'
      : 'M0 0H128V73L64 56L0 73Z M0 108L64 135L128 108V163H0Z');
    fill(p, trim, 'M0 67L41 81L64 60L86 81L128 67V89L70 108L82 97L64 105L49 95L52 109L0 89Z');
    fill(p, ink, 'M0 14L53 32L64 21L95 31L128 14V46L96 59L65 42L39 56L0 46Z M0 68L37 83L64 67L97 83L128 68V78L65 102L0 78Z');
    fill(p, stripe, 'M0 23L38 45L64 34L93 44L128 23V35L89 51L64 39L40 52L0 35Z M0 104L65 119L128 104V110L65 131L0 110Z');
    fill(p, edge, 'M12 24L36 30L58 22L39 37ZM74 24L91 31L119 18L94 37Z');
    fill(p, white, 'M17 60L29 49L31 55ZM98 61L116 47L108 59Z M20 120L42 124L16 126Z');
    if (part === 0) {
      for (const x of [32, 96]) {
        p.save();
        p.translate(x, 75);
        fill(p, ink, 'M-11 -7L-6 -13H7L12 -6L11 11L5 16H-6L-12 9Z');
        fill(p, trim, 'M-8 -6L-4 -10H5L8 -5V5L3 9H-4L-8 5Z');
        fill(p, white, 'M-6 -5L-3 -8H5L-2 -6L-6 -1Z');
        fill(p, main, 'M-6 8L-3 11H5L-1 13H-5Z');
        p.restore();
      }
    }
    if (part === 1) {
      number(33, 5, 29);
      number(95, 5, 29);
      for (let k = 0; k < 4; k++) {
        p.fillStyle = ink;
        p.fillRect(55, 73 + k * 5, 18, 2);
      }
    }
    if (part === 3) {
      fill(p, ink, 'M0 75L29 98L35 127L70 136L101 120L106 94L128 78V170H0Z');
      fill(p, trim, 'M0 118L48 148H80L128 118V136L88 158H38L0 136Z');
      fill(p, stripe, 'M0 110L48 134L32 132L0 121Z M128 110L80 134L96 132L128 121Z');
      fill(p, white, 'M3 131L23 138L9 137Z M125 131L105 138L119 137Z');
    }
    if (part === 2) {
      for (const x of [10, 23, 36, 49, 75, 88, 101, 114]) {
        p.fillStyle = ink;
        p.fillRect(x, 81, 4, 74);
      }
    }
    p.restore();
  }
}

let atlas: T.CanvasTexture | undefined;
let painted: Promise<void> | undefined;
const materials = new Map<number, T.MeshStandardMaterial>();

export function riderSuitReady(): Promise<void> {
  return painted ??= loadRaceAtlas().then(art => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1024;
    const pen = canvas.getContext('2d')!;
    colors.forEach((_, i) => {
      pen.save();
      pen.translate(i % 2 * 512, Math.floor(i / 2) * 340);
      suit(pen, i, art.image as HTMLImageElement);
      pen.restore();
    });
    atlas = new T.CanvasTexture(canvas);
    atlas.flipY = false;
    atlas.colorSpace = T.SRGBColorSpace;
    atlas.anisotropy = 4;
  });
}

export function suitMaterial(paint: number): T.MeshStandardMaterial {
  const cached = materials.get(paint);
  if (cached) return cached;
  const index = SUPERBIKE_RACE_PAINTS.findIndex(hex => hex === paint);
  if (index < 0) throw new Error('Expected a Superbike racing paint');
  if (!atlas) throw new Error('Superbike suit atlas not ready');
  const map = atlas.clone();
  map.offset.set(index % 2 * .5, Math.floor(index / 2) * 340 / 1024);
  const material = characterMaterial(new T.MeshStandardMaterial({ map, roughness: .65 }), false);
  materials.set(paint, material);
  return material;
}
