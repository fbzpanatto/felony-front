import * as T from 'three';
import type { BodyKit, KitCar } from '../../../../models/body-kit';
import { FIXED_COLORS } from '../../factory/vehicle-mix';
import { showPipes } from '../../exhaust-pipes';
import { hasSpecialPaint, SPECIAL_PAINTS } from '../../../../models/vehicle-paints';
import { GLB_PAINT_FINISH, PAINT_FINISH } from '../finish';
import { body } from '../gol-kits/body';
import { fascias } from '../gol-kits/fascia';
import { fitment, type Kit, Panels } from '../gol-kits/surface';
import { archWidth, profiles } from './profiles';
import { kaido } from './kaido';
import { charger } from './charger';
import { fuoco } from './fuoco';
import { countach } from './countach';
import { apex, ronin, kanjo, esprit, kansai, rage } from './coupes';
import { liveries, shadeLivery, solidPaint, type Livery } from './paint';
import { Shell } from './shell';
import { BumperSwap } from './bumper-cut';
import { chevette, pickup, muscle, dmc, tofu } from './classics';
import { sedan, taxi, bavarian, ttrs, cup } from './touring';
import { hatch, shadeHatchPaint } from './hatch';
import { delta, escort, shogun } from './rally';

export { BODY_KITS, type BodyKit } from '../../../../models/body-kit';

const templates = new Map<string, [T.BufferGeometry, T.BufferGeometry]>();
const paints = new Map<string, T.MeshStandardMaterial>();
const trim = new T.MeshStandardMaterial({ side: T.DoubleSide, vertexColors: true, roughness: .44, metalness: .24 });

function kitPaint(type: KitCar, hex: number, special: boolean): T.MeshStandardMaterial {
  const key = special ? 'livery' : type + '-' + hex;
  const cached = paints.get(key);
  if (cached) return cached;
  const color = special ? 0xffffff : solidPaint(type,hex);
  const paint = type === 'dmc'
    ? new T.MeshStandardMaterial({ color, side: T.DoubleSide, ...PAINT_FINISH })
    : new T.MeshPhysicalMaterial({ color, side: T.DoubleSide, vertexColors: special || type === 'hatch', ...GLB_PAINT_FINISH });
  if (type === 'ttrscup') {
    paint.roughness = .404;
    paint.metalness = .11;
  }
  paints.set(key,paint);
  return paint;
}

const design: Record<Exclude<KitCar,'gol'>, (p: Shell, special: boolean) => void> = {
  charger69: charger, kaido, countach, fuoco, chevette, pickup, muscle, dmc, tofu86: tofu,
  sedan, taxi, bavarian, ttrs, ttrscup: cup, hatch, delta, escort, shogun,
  apex, ronin, kanjo, esprit, kansainx: kansai, powerrage: rage,
};

function panels(type: KitCar, kit: Kit, livery?: Livery): Panels | Shell {
  if (type === 'gol') {
    const p = new Panels(kit);
    fascias(p);
    body(p);
    return p;
  }
  const p = new Shell(profiles[type],kit,livery);
  design[type](p,!!livery);
  return p;
}

function build(type: KitCar, kit: Kit, color: number): T.Group {
  const key = type + '-kit-' + kit;
  const livery = hasSpecialPaint(type) && color === SPECIAL_PAINTS[type] ? liveries[type] : undefined;
  const template = livery ? key + '-special' : key;
  let geometry = templates.get(template);
  if (!geometry) {
    const p = panels(type,kit,livery);
    geometry = [p.paint.bake(35),p.trim.bake()];
    if (livery) shadeLivery(geometry[0],livery);
    if (type === 'hatch') shadeHatchPaint(geometry[0]);
    geometry[0].userData['paintIndex'] = geometry[0].getIndex();
    // Some kits leave the factory pipes in place.
    if (p.exhaust.tips.length) geometry[1].userData['exhaust'] = p.exhaust;
    templates.set(template,geometry);
  }
  const palette = FIXED_COLORS[type]!;
  const hex = livery || palette.includes(color) ? color : palette[0];
  const paint = kitPaint(type,hex,!!livery);
  const group = new T.Group();
  group.name = key;
  group.userData['exhaust'] = geometry[1].userData['exhaust'];
  group.add(new T.Mesh(geometry[0],paint),new T.Mesh(geometry[1],trim));
  for (const mesh of group.children) mesh.castShadow = mesh.receiveShadow = true;
  return group;
}

interface Hub {
  node: T.Object3D;
  x: number;
  wheel: T.Mesh;
  width: number;
  front: boolean;
}

export class BodyKitPreview {
  private installed?: T.Group;
  private readonly bumpers = new BumperSwap();
  private readonly hubs: Hub[];

  constructor(private readonly type: KitCar, private readonly root: T.Object3D,
    wheels: readonly T.Mesh[], pivots: readonly T.Group[]) {
    this.hubs = wheels.map(wheel => {
      const node = pivots.find(pivot => pivot === wheel.parent) ?? wheel;
      return {node,x:node.position.x,wheel,width:wheel.scale.x,front:node!==wheel};
    });
  }

  private fit({node,x,wheel,width,front}: Hub, kit: BodyKit): void {
    if (kit === 'Original' || (this.type !== 'gol' && profiles[this.type].extensions.every(mm => mm === 0))) {
      node.position.x = x;
      wheel.scale.x = width;
      return;
    }
    if (this.type === 'gol') {
      const {tireWidth,halfWidth} = fitment[kit];
      node.position.x = Math.sign(x)*(halfWidth-3-tireWidth/2)/1000;
      wheel.scale.x = tireWidth/1000;
      return;
    }
    const outer = archWidth(profiles[this.type],kit,front);
    const geo = wheel.geometry;
    if (!geo.getAttribute('position')?.count) return;
    if (!geo.boundingBox) geo.computeBoundingBox();
    const edge = x>0 ? geo.boundingBox!.max.x : -geo.boundingBox!.min.x;
    if (edge <= 0 || width <= 0) return;
    const target = (outer-4)/1000;
    const room = target-Math.abs(x)-edge*width;
    const growth = Math.min(kit === 'Street' ? .05 : .11, Math.max(0,room)*.6/(edge*width));
    wheel.scale.x = width*(1+growth);
    node.position.x = Math.sign(x)*(target-edge*wheel.scale.x);
  }

  show(kit: BodyKit, color: number): void {
    this.installed?.removeFromParent();
    if (kit === 'Original') this.bumpers.restore();
    else if (!this.installed) this.bumpers.install(this.root,this.type);
    for (const hub of this.hubs) this.fit(hub,kit);
    this.installed = kit === 'Original' ? undefined : build(this.type,kit,color);
    this.root.userData['bodyKitId'] = this.installed?.id;
    showPipes(this.root,!this.installed?.userData['exhaust']);
    if (this.installed) this.root.add(this.installed);
  }
}
