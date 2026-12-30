/** Every slider of the photo mode. 0 leaves the picture as the game draws it, except for the zoom. */
export interface PhotoLook {
  zoom: number; roll: number; blur: number; motion: number;
  light: number; contrast: number; color: number; heat: number; edges: number;
}

type Paint = Pick<PhotoLook, 'light' | 'contrast' | 'color' | 'heat' | 'edges'>;

export const PHOTO_START: Readonly<PhotoLook> = { zoom: 40, roll: 0, blur: 40, motion: 0, light: 0, contrast: 0, color: 0, heat: 0, edges: 0 };

export const PHOTO_FILTERS: readonly { name: string; paint: Paint }[] = [
  { name: 'Normal', paint: { light: 0, contrast: 0, color: 0, heat: 0, edges: 0 } },
  { name: 'Pôr do sol', paint: { light: 5, contrast: 15, color: 20, heat: 55, edges: 25 } },
  { name: 'Frio', paint: { light: -5, contrast: 15, color: -15, heat: -50, edges: 25 } },
  { name: 'Cinema', paint: { light: -10, contrast: 40, color: -25, heat: 15, edges: 60 } },
  { name: 'Antigo', paint: { light: 10, contrast: -25, color: -45, heat: 45, edges: 50 } },
  { name: 'Preto e branco', paint: { light: 5, contrast: 35, color: -100, heat: 0, edges: 40 } },
];

export const PHOTO_SLIDERS: readonly { name: string; items: readonly { key: keyof PhotoLook; label: string; min: number; max: number; unit?: string }[] }[] = [
  { name: 'Câmera', items: [
    { key: 'zoom', label: 'Zoom', min: 0, max: 100 },
    { key: 'roll', label: 'Inclinar', min: -45, max: 45, unit: '°' },
    { key: 'blur', label: 'Fundo desfocado', min: 0, max: 100 },
    { key: 'motion', label: 'Borrão de velocidade', min: 0, max: 100 },
  ] },
  { name: 'Cores', items: [
    { key: 'light', label: 'Brilho', min: -100, max: 100 },
    { key: 'contrast', label: 'Contraste', min: -100, max: 100 },
    { key: 'color', label: 'Força das cores', min: -100, max: 100 },
    { key: 'heat', label: 'Frio ou quente', min: -100, max: 100 },
    { key: 'edges', label: 'Bordas escuras', min: 0, max: 100 },
  ] },
];
