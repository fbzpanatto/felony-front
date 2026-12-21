import * as T from 'three';
import type { PartDef, PartSlot } from '../../../models/part';

const steel = 0x97aabe, graphite = 0x252d39, rubber = 0x11151d, red = 0xe42038;
const tau = 2 * Math.PI;

export class BayProps {
  private readonly box = new T.BoxGeometry();
  private readonly cylinder = new T.CylinderGeometry(1, 1, 1, 32);
  private readonly ring = new T.TorusGeometry(1, 0.16, 8, 36);
  private readonly materials = new Map<number, T.Material>();
  private readonly finishes = new Map<string,T.Material>();
  private readonly instances: T.InstancedMesh<T.BufferGeometry,T.Material>[] = [];
  private readonly parts = new Map<string, T.Group>();

  private mesh(parent: T.Object3D, shape: T.BufferGeometry, color: number, x: number, y: number, z: number,
               w: number, h: number, d: number, lit = false): T.Mesh {
    const key = lit ? -color : color;
    let material = this.materials.get(key);
    if (!material) {
      material = lit ? new T.MeshBasicMaterial({ color }) :
        new T.MeshStandardMaterial({ color, metalness: color === steel ? 0.46 : 0.14, roughness: 0.54 });
      this.materials.set(key, material);
    }
    const mesh = new T.Mesh(shape, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    parent.add(mesh);
    return mesh;
  }

  block(parent: T.Object3D, color: number, x: number, y: number, z: number, w: number, h: number, d: number, lit = false): T.Mesh {
    return this.mesh(parent, this.box, color, x, y, z, w, h, d, lit);
  }

  drum(parent: T.Object3D, color: number, x: number, y: number, z: number, r: number, h: number): T.Mesh {
    return this.mesh(parent, this.cylinder, color, x, y, z, r, h, r);
  }

  batch(group: T.Group): void {
    const batches = new Map<string,T.Mesh[]>();
    for (const mesh of [...group.children]) {
      if (!(mesh instanceof T.Mesh) || mesh.material.map) continue;
      mesh.updateMatrix();
      const key = mesh.geometry.id + '/' + mesh.material.type + '/' + mesh.material.metalness;
      const list = batches.get(key) ?? [];
      list.push(mesh);
      batches.set(key,list);
    }
    for (const [key,list] of batches) {
      if (list.length < 2) continue;
      const first = list[0];
      const original = first.material;
      if (!(original instanceof T.MeshStandardMaterial || original instanceof T.MeshBasicMaterial)) continue;
      let material = this.finishes.get(key);
      if (!material) {
        const white = original.clone();
        white.color.set(0xffffff);
        this.finishes.set(key,white);
        material = white;
      }
      const batch = new T.InstancedMesh(first.geometry,material,list.length);
      list.forEach((mesh,i) => {
        group.remove(mesh);
        batch.setMatrixAt(i,mesh.matrix);
        if (mesh.material instanceof T.MeshStandardMaterial || mesh.material instanceof T.MeshBasicMaterial) {
          batch.setColorAt(i,mesh.material.color);
        }
      });
      this.instances.push(batch);
      group.add(batch);
    }
  }

  part(slot: PartSlot, part?: PartDef): T.Group {
    const id = part?.id ?? slot;
    const tier = part?.tier ?? 1;
    const accent = [red, 0xe47622, 0x1784ec, 0xffbf33, red][tier];
    const cached = this.parts.get(id);
    if (cached) return cached;
    const group = new T.Group();
    const disc = (color: number, r: number, depth: number, z: number) => {
      this.drum(group, color, 0, 0, z, r, depth).rotation.x = Math.PI / 2;
    };
    const wheel = slot === 'tire';
    if (id === 'engine-cam') {
      this.drum(group, steel, 0, 0, 0, 0.11, 2.12);
      for (let i = 0; i < 8; i++) this.drum(group, graphite, i%2 ? -0.08 : 0.08, i*0.19-0.78, 0, 0.18, 0.12);
      this.drum(group, steel, 0, 0.87, 0, 0.42, 0.15);
      for (let i = 0; i < 6; i++) this.drum(group, rubber, 0.29*Math.sin(i*tau/6), 0.95, 0.29*Math.cos(i*tau/6), 0.08, 0.02);
      group.rotation.z = -0.95;
    } else if (id === 'engine-head') {
      this.block(group, steel, 0, 0, 0, 1.99, 0.61, 0.84);
      for (const x of [-0.75, -0.25, 0.25, 0.75]) {
        this.drum(group, graphite, x, 0.31, 0, 0.21, 0.05);
        this.drum(group, rubber, x, 0, 0.43, 0.16, 0.04).rotation.x = Math.PI / 2;
      }
    } else if (id === 'brake-pad') {
      for (const x of [-0.53, 0.53]) {
        this.block(group, steel, x, 0, 0, 0.94, 1.19, 0.15);
        this.block(group, graphite, x, 0, 0.15, 0.86, 1.05, 0.18);
        this.block(group, steel, x, 0.65, 0, 0.42, 0.16, 0.15);
      }
    } else if (id === 'susp-bars') {
      for (const y of [-0.35, 0.35]) {
        this.block(group, accent, 0, y, 0, 1.92, 0.12, 0.12);
        for (const x of [-0.91, 0.91]) this.block(group, graphite, x, y, 0.29, 0.12, 0.12, 0.63);
      }
    } else if (id === 'chassis-alloy') {
      this.block(group, steel, 0, 0, 0, 1.83, 0.09, 1.51);
      for (const x of [-0.52, 0.52]) this.block(group, graphite, x, 0.05, 0, 0.09, 0.04, 0.94);
      group.rotation.x = 0.68;
    } else switch (slot) {
      case 'tire':
      case 'brake':
      case 'turbo': {
        disc(wheel ? rubber : steel, 0.93, wheel ? 0.65 : 0.24, 0);
        disc(graphite, wheel ? 0.64 : 0.47, 0.12, wheel ? 0.28 : 0.12);
        disc(steel, 0.23, 0.14, wheel ? 0.31 : 0.16);
        if (wheel) {
          disc(steel,.67,.05,.34);
          disc(rubber,.607,.02,.37);
          disc(steel,.19,.09,.383);
          disc(graphite,.105,.04,.444);
          this.mesh(group,this.ring,rubber,0,0,.305,.792,.792,.49);
        }
        if (slot === 'brake') {
          this.block(group,accent,.71,0,.12,.42,.94,.4);
          this.block(group,rubber,.71,0,.33,.155,.61,.026);
          for (const y of [-.35,.35]) this.drum(group,steel,.72,y,.34,.048,.044).rotation.x = Math.PI/2;
        }
        if (slot !== 'turbo') {
          for (let j=0;j<5;j++) {
            const a = j*tau/5;
            this.drum(group,0xb2bdc5,.15*Math.sin(a),.15*Math.cos(a),wheel ? .44 : .24,.033,.04).rotation.x = Math.PI/2;
          }
        }
        if (slot === 'turbo') {
          this.mesh(group, this.ring, steel, 0, 0, 0.13, 0.72, 0.72, 1.85);
          this.drum(group, steel, -0.71, 0.65, 0, 0.22, 0.86);
          this.drum(group, rubber, -0.71, 1.09, 0, 0.17, 0.02);
        }
        for (let i = 0; i < 24; i++) {
          const a = i * tau / 24;
          if (wheel && id !== 'slick') this.block(group, graphite, 0.93*Math.sin(a), 0.93*Math.cos(a), 0, 0.15, 0.04, 0.6).rotation.z = -a;
          if (slot === 'brake') {
            this.drum(group, graphite, 0.71*Math.sin(a), 0.71*Math.cos(a), 0.13, 0.04, 0.03).rotation.x = Math.PI/2;
          } else if (i % (wheel ? (tier === 1 ? 4 : 3) : 2) === 0) {
            this.block(group, wheel && tier === 1 ? 0xc59762 : steel, 0.36*Math.sin(a), 0.36*Math.cos(a), wheel ? 0.395 : 0.21,
              0.09, wheel ? 0.58 : 0.32, 0.06).rotation.z = -a + 0.21;
          }
        }
        break;
      }
      case 'suspension':
      case 'nitro': {
        const bottle = slot === 'nitro';
        this.drum(group, bottle ? accent : steel, 0, -0.1, 0, bottle ? 0.46 : 0.16, 1.62);
        for (const y of [-0.79, 0.58]) this.drum(group, graphite, 0, y, 0, 0.48, 0.15);
        if (bottle) {
          this.drum(group, steel, 0, 0.8, 0, 0.19, 0.26);
          this.block(group, accent, 0, 1, 0, 0.56, 0.1, 0.15);
          this.drum(group,0xf5f5ff,0,-.1,0,.47,.48);
          for (const y of [-.31,.11]) this.drum(group,graphite,0,y,0,.477,.053);
          for (const x of [-.17,0,.17]) this.block(group,red,x,-.1,.47,.09,.23,.025).rotation.z = -.35;
          this.drum(group,steel,0,.84,.16,.136,.15).rotation.x = Math.PI/2;
          this.drum(group,rubber,0,.84,.25,.11,.04).rotation.x = Math.PI/2;
          this.block(group,red,.022,.86,.28,.02,.12,.02).rotation.z = -.66;
        } else {
          for (let i = 0; i < 6; i++) {
            this.mesh(group, this.ring, accent, 0, -0.58 + i*0.2, 0, 0.39, 0.39, 0.44).rotation.x = 1.48;
          }
          this.drum(group, steel, 0, 0.8, 0, 0.14, 0.4);
        }
        break;
      }
      case 'chassis':
        if (id === 'chassis-cage') {
          for (const z of [-0.85, 0.85]) {
            for (const x of [-0.74, 0.74]) this.block(group, steel, x, 0.46, z, 0.11, 0.92, 0.11);
            this.block(group, accent, 0, 0.94, z, 1.54, 0.11, 0.11);
          }
        }
        for (const side of [-1, 1]) {
          this.block(group, steel, side*0.74, 0, 0, 0.14, 0.19, 1.95);
          this.block(group, accent, 0, 0, side*0.86, 1.5, 0.14, 0.12);
          this.block(group, accent, 0, 0, 0, 0.1, 0.12, 2.2).rotation.y = side*0.7;
        }
        group.rotation.x = 0.48;
        break;
      case 'gearbox':
        for (let i = 0; i < 6; i++) disc(i === 3 ? accent : i % 2 ? graphite : steel, 0.84 - i*0.12, 0.36, -0.8 + i*0.31);
        for(let i=0;i<12;i++) {
          const a = i*tau/12;
          this.block(group,steel,.744*Math.sin(a),.744*Math.cos(a),-.59,.085,.29,.21).rotation.z = -a;
          this.drum(group,rubber,.788*Math.sin(a),.788*Math.cos(a),-.465,.037,.065).rotation.x = Math.PI/2;
        }
        for (let i=1;i<5;i++) disc(0x556372,.88-i*.12,.052,-.96+i*.31);
        disc(steel, 0.13, 0.32, 0.99);
        break;
      case 'engine':
        this.block(group, graphite, 0, -0.18, 0, 1.28, 1, 1.35);
        for (const side of [-1, 1]) {
          this.block(group, accent, side*0.51, 0.38, 0, 0.68, 0.42, 1.5).rotation.z = -side*0.44;
          for (let i = 0; i < 4; i++) this.drum(group, steel, side*0.71, -0.12, i*0.32-0.48, 0.105, 0.88);
        }
        this.block(group, steel, 0, 0.58, 0, 0.49, 0.25, 1.2);
        for (let i=0;i<5;i++) this.block(group,graphite,0,.725,i*.19-.38,.45,.046,.06);
        for (const side of [-1,1]) {
          this.block(group,graphite,side*.6,.581,0,.28,.036,1.21).rotation.z = -side*.44;
          for (const z of [-.52,.52]) this.drum(group,steel,side*.6,.603,z,.055,.07).rotation.z = -side*.44;
          this.drum(group,steel,side*.48,0,.75,.18,.13).rotation.x = Math.PI/2;
        }
        disc(steel,.36,.18,.74);
        disc(rubber,.268,.08,.86);
        disc(steel,.126,.09,.93);
        disc(rubber, 0.24, 0.12, 0.84);
    }
    this.batch(group);
    this.parts.set(id, group);
    return group;
  }

  dispose(): void {
    for (const batch of this.instances) batch.dispose();
    this.finishes.forEach(material => material.dispose());
    for (const shape of [this.box, this.cylinder, this.ring]) shape.dispose();
    this.materials.forEach(material => material.dispose());
  }
}
