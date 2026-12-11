import * as THREE from 'three';
import { GlbConfig, loadTemplate, paintMask, paintMaterial, registerRepaint } from '../kaido/glb';
import { attachTextureLamps } from '../kaido/glb-texture-lamps';
import { proceduralWheel, WHEEL_MATERIALS } from '../kaido/glb-wheel';
import { StylizedRigRefs } from '../types';

const DIR = 'assets/cars/semi/';
const config: GlbConfig = {
  url: DIR + 'model.glb', lenses: false, paint: true, glass: true, textureLamps: true,
  neutralPaint: 0xf7f7f7, paintMap: DIR + 'paint-mask.png',
  lampMaps: { head: DIR + 'head-lamp-mask.png' },
  lampZones: { blinkL: [[0.265, 0.117, 0.074, 0.028]], blinkR: [[-0.265, 0.117, 0.074, 0.028]], tail: [], reverse: [] },
};

type Template = Awaited<ReturnType<typeof loadTemplate>>;
let template: Template | undefined;

export async function preloadTruckCab(): Promise<void> {
  template ??= await loadTemplate(config);
}

export function truckCabLoaded(): boolean {
  return !!template;
}

export function mountTruckCab(root: THREE.Group, refs: StylizedRigRefs, axleZ: number, tractor: boolean, color: number, replace: () => void): void {
  const install = (t: Template): void => {
    const skin = t.scene.clone();
    if (!tractor) skin.getObjectByName('tractor_chassis')!.removeFromParent();
    const body = skin.getObjectByName('body') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    const source = body.material;
    const mask = paintMask(source, config, body.geometry);
    const repaint = (hex: number): void => { body.material = paintMaterial(source, mask, config, hex); };
    repaint(color);
    registerRepaint(root, repaint);
    skin.scale.set(4.75, 5.48, 5.5);
    skin.position.z = axleZ - 0.21515 * skin.scale.z;
    if (t.texLamps) attachTextureLamps(root, skin, t.texLamps, {
      head: refs.headLamp, blinkL: refs.blinkerL, blinkR: refs.blinkerR,
    });
    for (const wheel of refs.wheels) {
      const pivot = wheel.parent as THREE.Group;
      const x = refs.frontWheelPivots.includes(pivot) ? pivot.position.x : wheel.position.x;
      wheel.geometry = proceduralWheel('steel', Math.sign(x), 1, 0.64);
      wheel.material = WHEEL_MATERIALS;
    }
    replace();
    root.add(skin);
  };
  if (template) install(template);
  else void preloadTruckCab().then(() => install(template!)).catch(error => console.warn('Truck cab unavailable', error));
}
