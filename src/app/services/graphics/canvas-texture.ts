import * as THREE from 'three';

let _maxAniso = 8;

export function configureTextureAnisotropy(renderer: THREE.WebGLRenderer): void {
  const real = renderer.capabilities.getMaxAnisotropy();
  _maxAniso = Math.max(1, real);
}

export function getMaxAniso(): number {
  return _maxAniso;
}

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

export function toTex(
  canvas: HTMLCanvasElement,
  repeat?: [number, number],
  nearest?: boolean,
  srgb: boolean = true,
): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(canvas);
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  if (nearest) t.magFilter = THREE.NearestFilter;
  t.anisotropy = _maxAniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function canvasTexture(renderer: THREE.WebGLRenderer, canvas: HTMLCanvasElement, repeat: boolean, srgb: boolean): THREE.CanvasTexture {
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = Math.min(_maxAniso, maxAniso);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

export function atlasTexture(canvas: HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.NearestFilter;
  t.anisotropy = _maxAniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}