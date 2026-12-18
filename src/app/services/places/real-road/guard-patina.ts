import * as T from 'three';

export function guardPatina(): T.DataTexture {
  const width = 512, height = 32;
  const pixels = new Uint8Array(width * height * 4);
  let seed = 4129;
  const roll = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const stains = Array.from({ length: 64 }, roll);
  for (let x = 0; x < width; x++) {
    const station = x / 8;
    const i = Math.floor(station);
    const streak = T.MathUtils.lerp(stains[i], stains[(i+1)%64], station-i);
    const drip = .18 * roll() + .42 * streak + .4 * stains[Math.floor(i/4)];
    const seam = Math.min(x%128, 128-x%128);
    const joint = 1 - T.MathUtils.smoothstep(seam, 0, 5);
    for (let y = 0; y < height; y++) {
      const v = y / (height - 1);
      const speck = roll() - .5;
      const trough = 1 - T.MathUtils.smoothstep(Math.abs(v-.51), 0, .14);
      const dirt = (1-v) * .38 + .24 * trough + .22 * drip;
      const rust = T.MathUtils.smoothstep(drip + .45 * joint + .55 * dirt + .25 * speck, .94, 1.32);
      const zinc = .99 - dirt * .77 + .19 * speck;
      const k = (y * width + x) * 4;
      pixels[k] = 255 * Math.min(1, zinc + .09 * rust);
      pixels[k+1] = 255 * zinc * (1 - .52 * rust);
      pixels[k+2] = 255 * zinc * (1 - .79 * rust);
      pixels[k+3] = 255;
    }
  }
  const map = new T.DataTexture(pixels, width, height);
  map.wrapS = T.RepeatWrapping;
  map.repeat.x = .25;
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  return map;
}
