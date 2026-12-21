import * as T from 'three';
import { BODY_KITS, KIT_CARS } from '../../../../models/body-kit';
import { VEHICLE_SPECS } from '../../../../models/street-config';
import { hasSpecialPaint, SPECIAL_PAINTS } from '../../../../models/vehicle-paints';
import { FIXED_COLORS } from '../../factory/vehicle-mix';
import { wheelSlotsFor } from '../../factory/wheels';
import { repaintRig } from '../kaido/glb';
import { getStylizedRigModule } from '../registry';
import { BodyKitPreview } from './preview';

type Panel = T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;

function sampleBody({material,geometry}: Panel, mapped: boolean): Map<number,number> {
  const texture = material.map!;
  const image = texture.image as HTMLImageElement | ImageData;
  const {width,height} = image;
  const pixels = 'data' in image ? image.data : (() => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(image,0,0);
    return ctx.getImageData(0,0,width,height).data;
  })();
  const index = geometry.getIndex()!;
  const uv = geometry.getAttribute('uv');
  const position = geometry.getAttribute('position');
  const triangle = new T.Triangle();
  const areas = new Map<number,number>();
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i+1), c = index.getX(i+2);
    const x = Math.floor((uv.getX(a)+uv.getX(b)+uv.getX(c))*width/3);
    const y = Math.floor((uv.getY(a)+uv.getY(b)+uv.getY(c))*height/3);
    if (x < 0 || y < 0 || x >= width || y >= height) continue;
    const j = (y*width+x)*4;
    const r = pixels[j], g = pixels[j+1], blue = pixels[j+2], alpha = pixels[j+3];
    if (mapped && (!alpha || Math.max(r,g,blue) >= 8)) continue;
    const key = mapped ? alpha : (r<<16)|(g<<8)|blue;
    triangle.a.fromBufferAttribute(position,a);
    triangle.b.fromBufferAttribute(position,b);
    triangle.c.fromBufferAttribute(position,c);
    areas.set(key,(areas.get(key) ?? 0)+triangle.getArea());
  }
  return areas;
}

function paintWeight(body: Panel, areas: Map<number,number>): number {
  const shader = {uniforms:{},vertexShader:'',fragmentShader:''} as T.WebGLProgramParametersWithUniforms;
  body.material.onBeforeCompile(shader,{} as T.WebGLRenderer);
  const reference = shader.uniforms['paintRef'].value as number;
  let remaining = [...areas.values()].reduce((sum,area)=>sum+area,0)/2;
  for (const [alpha,area] of [...areas].sort(([a],[b])=>a-b)) {
    remaining -= area;
    if (remaining <= 0) return alpha/(255*reference);
  }
  throw new Error('Empty paint atlas');
}

function kitColors({geometry,material}: Panel): Set<number> {
  if (!material.vertexColors) return new Set([material.color.getHex()]);
  const attr = geometry.getAttribute('color');
  const colors = new Set<number>();
  const tint = new T.Color();
  for (let i=0; i<attr.count; i++) {
    tint.setRGB(attr.getX(i),attr.getY(i),attr.getZ(i));
    colors.add(tint.multiply(material.color).getHex());
  }
  return colors;
}

function error(a: number, b: number): number {
  return Math.max(...[0,8,16].map(shift=>Math.abs(((a>>shift)&255)-((b>>shift)&255))));
}

describe('Body kit paint against production GLBs', () => {
  for (const type of KIT_CARS) {
    it('matches all finishes on '+type, async () => {
      const palette = FIXED_COLORS[type]!;
      const spec = VEHICLE_SPECS[type];
      const module = getStylizedRigModule(type)!;
      const lamps = {head:new T.MeshStandardMaterial(),tail:new T.MeshBasicMaterial(),blinker:new T.MeshBasicMaterial()};
      const {root} = module.build({spec,slots:wheelSlotsFor(type,spec),lamps,bodyColor:palette[0]});
      await module.ready!();
      const body = root.getObjectByName('body') as Panel;
      const preview = new BodyKitPreview(type,root,[],[]);
      const special = hasSpecialPaint(type) ? SPECIAL_PAINTS[type] : undefined;
      const paints = special === undefined ? palette : [...palette,special];
      const cache = new Map<T.Texture,Map<number,number>>();
      for (const hex of paints) {
        if (hex !== palette[0]) repaintRig(root,hex);
        const mapped = hex !== special && palette.length > 1;
        const map = body.material.map!;
        const areas = cache.get(map) ?? sampleBody(body,mapped);
        cache.set(map,areas);
        const expected = mapped ? new T.Color(hex).multiplyScalar(paintWeight(body,areas)).getHex() : undefined;
        const total = [...areas.values()].reduce((sum,a)=>sum+a,0);
        for (const kit of BODY_KITS) {
          if (kit === 'Original') continue;
          preview.show(kit,hex);
          const panel = root.getObjectByName(type+'-kit-'+kit)!.children[0] as Panel;
          const colors = kitColors(panel);
          expect(colors.size).toBeGreaterThan(0);
          for (const color of colors) {
            const context = kit+' #'+hex.toString(16)+' panel #'+color.toString(16);
            if (expected !== undefined) {
              expect(error(expected,color)).withContext(context).toBeLessThanOrEqual(type==='hatch' ? 14 : 5);
            } else {
              let support = 0;
              for (const [rgb,area] of areas) if (error(rgb,color)<=8) support += area;
              expect(support/total).withContext(context).toBeGreaterThan(.01);
            }
          }
        }
      }
    },20000);
  }
});
