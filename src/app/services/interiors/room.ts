import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { setCharacterStyle } from '../graphics/anime-character';
import { makePlayerPerson } from '../game/player-model';
import { installPlayerGlb } from '../game/player-glb';
import { television } from './television';
import { floorFinish } from './floor-finish';
import { lightRoom } from './room-light';
import { walkIndoors, type FloorPlan } from './floor-plan';

const cube = new T.BoxGeometry();
const paint = new T.MeshLambertMaterial();
const ink = new T.LineBasicMaterial({ color:0x372434, transparent:true, opacity:.39 });
const kits = new Map<string,Promise<T.Group>>();

function kit(url: string): Promise<T.Group> {
  let pending = kits.get(url);
  if (!pending) {
    pending = new GLTFLoader().loadAsync(url).then(({ scene }) => {
      scene.traverse(model => {
        if (!(model instanceof T.Mesh)) return;
        model.add(new T.LineSegments(new T.EdgesGeometry(model.geometry,48),ink));
      });
      return scene;
    }).catch((error: unknown) => { kits.delete(url); throw error; });
    kits.set(url,pending);
  }
  return pending;
}

function shell(scene: T.Scene, plan: FloorPlan, models: T.Group): T.Group {
  const { width, depth, entryX } = plan;
  const boxes: { matrix:T.Matrix4; color:T.Color }[] = [];
  const box = (color:number,x:number,y:number,z:number,w:number,h:number,d:number) => {
    boxes.push({ matrix:new T.Matrix4().makeScale(w,h,d).setPosition(x,y,z), color:new T.Color(color) });
  };
  const wood = 0x805037, trim = 0x4b3230, plaster = 0xf3e2be;
  box(trim,0,-.21,0,width+.34,.38,depth+.34);
  scene.add(floorFinish(plan));
  const wall = (x:number,z:number,w:number,d:number,h:number) => {
    box(plaster,x,h/2,z,w,h,d);
    box(wood,x,.08,z,w+.03,.16,d+.03);
    box(trim,x,h,z,w+.05,.09,d+.05);
    box(wood,x,h-.085,z,w+.026,.055,d+.026);
    if (h<2) return;
    box(0x986548,x,.46,z,w+.016,.68,d+.016);
    box(trim,x,.83,z,w+.055,.075,d+.055);
    for (let i=.1;i<Math.max(w,d);i+=.24) {
      box(wood,x+(w>d ? i-w/2 : 0),.47,z+(w>d ? 0 : i-d/2),w>d ? .02 : w+.03,.65,w>d ? d+.03 : .02);
    }
  };
  wall(0,-depth/2-.08,width+.32,.16,2.8);
  for (const side of [-1,1]) {
    wall(side*(width/2+.08),0,.16,depth,2.8);
    const end = entryX+side*.73;
    wall((end+side*width/2)/2,depth/2+.08,width/2-side*end,.16,.42);
    box(wood,end,1.11,depth/2,.13,2.22,.2);
  }
  for (const { x,z,w,d } of plan.walls) wall(x,z,w,d,w>d ? .59 : 1.15);
  for (const { model,x,z,turn } of plan.furniture) {
    const item = models.getObjectByName(model)?.clone();
    if (!item) throw new Error('Unknown fixture '+model);
    item.position.set(x,.016,z);
    item.rotation.y = (turn ?? 0)*Math.PI/2;
    if (model === 'tv') item.add(television());
    scene.add(item);
  }
  const batch = new T.InstancedMesh(cube,paint,boxes.length);
  boxes.forEach(({ matrix,color },i) => {
    batch.setMatrixAt(i,matrix);
    batch.setColorAt(i,color);
  });
  scene.add(batch);
  const hinge = new T.Group();
  hinge.position.set(entryX-.67,0,depth/2+.03);
  const door = models.getObjectByName('door')!.clone();
  door.position.x = .66;
  hinge.add(door);
  scene.add(hinge);
  return hinge;
}

export class Room {
  readonly scene = new T.Scene();
  readonly camera = new T.OrthographicCamera(-6,6,4,-4,.1,60);
  private readonly person = makePlayerPerson();
  private aspect = 0;
  private hinge!: T.Group;

  constructor(private readonly plan: FloorPlan) {}

  async prepare(): Promise<void> {
    const [models] = await Promise.all([kit(this.plan.kit),installPlayerGlb(this.person)]);
    this.hinge = shell(this.scene,this.plan,models);
    this.scene.background = new T.Color(0x211d31);
    lightRoom(this.scene,this.plan);
    this.scene.add(this.person);
    setCharacterStyle(this.scene,true);
  }

  enter(): void {
    this.person.position.set(this.plan.entryX,.024,this.plan.depth/2-.85);
    this.person.rotation.y = Math.PI;
    this.hinge.rotation.y = -Math.PI/2;
  }

  atDoor(): boolean {
    const { x,z } = this.person.position;
    return Math.abs(x-this.plan.entryX)<.92 && z>this.plan.depth/2-1.35;
  }

  update(dt: number, keys: Record<string,boolean>): void {
    const pos = this.person.position;
    const { x,z } = pos;
    const speed = walkIndoors(this.plan,pos,dt,keys);
    if (speed) this.person.rotation.y = Math.atan2(pos.x-x,pos.z-z);
    this.hinge.rotation.y = T.MathUtils.damp(this.hinge.rotation.y,this.atDoor() ? -Math.PI/2 : 0,9,dt);
    this.person.userData.updateModel?.(dt,speed,0);
    const aspect = window.innerWidth/window.innerHeight;
    const cam = this.camera;
    if (this.aspect !== aspect) {
      this.aspect = aspect;
      cam.top = Math.max(3.12,2.6/aspect);
      cam.bottom = -cam.top;
      cam.right = cam.top*aspect;
      cam.left = -cam.right;
      cam.updateProjectionMatrix();
    }
    const cx = pos.x*.78, cz = pos.z*.62;
    cam.position.set(cx-3.5,10,cz+12);
    cam.lookAt(cx,.98,cz);
  }
}
