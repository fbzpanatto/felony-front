import * as T from 'three';

export type Skin = string | [string, string, number];
export type Row = [y: number, x: number, z: number, width: number, depth: number, bone: Skin, v?: number];
export const tiles = ['face', 'coat', 'sleeve', 'sneaker', 'collar', 'plain', 'ear', 'palm', 'finger', 'shirt', 'denim', 'cotton', 'hair', 'nape', 'lapel', 'neck'] as const;
type Tile = typeof tiles[number];
export const grid = 4;

interface SurfacePoint {
  point: T.Vector3;
  normal: T.Vector3;
  u: number;
  v: number;
  bone?: Skin;
  color?: number;
}

export class Figure {
  private points: number[] = [];
  private normals: number[] = [];
  private colors: number[] = [];
  private uv: number[] = [];
  private weights: number[] = [];
  private indices: number[] = [];
  private triangles: number[] = [];
  readonly bones: T.Bone[] = [];
  constructor(private readonly rig: T.Group) {}

  private joint(name: string): number {
    const bone = this.rig.getObjectByName('mixamorig' + name);
    if (!(bone instanceof T.Bone)) throw new Error(name);
    const i = this.bones.indexOf(bone);
    return i < 0 ? this.bones.push(bone) - 1 : i;
  }

  private vertex(p: T.Vector3, n: T.Vector3, skin: Skin, tint: number, tile: Tile, u: number, v: number): number {
    const [a, b, t] = typeof skin === 'string' ? [skin, skin, 0] : skin;
    this.indices.push(this.joint(a), this.joint(b), 0, 0);
    this.weights.push(1-t, t, 0, 0);
    if (skin==='Head' && tile!=='neck') {
      const scale = .93;
      p.x *= scale;
      p.y = 858+(p.y-857)*scale;
      p.z = (p.z+6)*scale-6;
    }
    this.points.push(p.x/1000, p.y/1000, p.z/1000);
    this.normals.push(n.x, n.y, n.z);
    new T.Color(tint).toArray(this.colors, this.colors.length);
    const i = tiles.indexOf(tile);
    this.uv.push((i%grid + .005 + u*.99)/grid, (Math.floor(i/grid) + .005 + v*.99)/grid);
    return this.points.length/3-1;
  }

  lathe(rows: Row[], sides: number, tile: Tile, color = 0xffffff, mirror = false, angle = 0): void {
    const start = this.points.length / 3;
    const first = this.triangles.length;
    const ca = Math.cos(angle), sa = Math.sin(angle);
    const stride = sides+1;
    rows.forEach(([y,x,z,w,d,skin,v],i) => {
      const before = rows[Math.max(i-1,0)], after = rows[Math.min(i+1,rows.length-1)];
      const rise = Math.max(before[0] - after[0], 1);
      for (let j=0; j<=sides; j++) {
        const a = (j%sides)/sides * Math.PI*2 - Math.PI/2;
        const s = Math.sin(a)*(mirror ? -1 : 1), c = Math.cos(a);
        const p = new T.Vector3(x+w*s*ca+d*c*sa, y, z+d*c*ca-w*s*sa);
        if (tile==='sleeve' && i>=4 && i<=7) p.y += 8*Math.sin(a+i*2);
        if (tile==='coat' && i<2) p.y -= Math.max(0,c)**3*(i===0 ? 27 : 10);
        if (tile==='coat' && c>.95) {
          p.z -= i<2 ? 1 : 5;
          if (i===rows.length-1) p.y += 5;
        }
        if (tile==='coat' && i===rows.length-1) p.y += 7*s+3*c;
        if (tile==='cotton' && i===2) {
          p.y += 16*s-9*Math.abs(c)+4*c;
          p.x += 3*s;
        }
        if (tile === 'shirt') {
          if (i<2) p.y -= Math.max(0,c) * (i===0 ? 14 : 8);
          if (i===rows.length-1) {
            p.y += 7*c + 11*s + 5*Math.sin(3*a+.7);
            p.z += 4*Math.sin(5*a);
          }
          if (i===5) p.z -= 5*Math.cos(4*a);
        }
        if (tile === 'sneaker' && i===2) {
          p.y += 12*Math.max(0,c);
        }
        if (tile === 'denim' && i===rows.length-1) {
          p.y += 11*Math.max(0,c)+4*Math.sin(3*a);
        }
        if (tile==='denim' && i>=2 && i<=8) {
          p.y += (i===5 ? 8 : 6)*Math.sin(2*a+i);
          p.z += 3*Math.sin(3*a+i);
        }
        if (tile === 'finger' && i===rows.length-1) {
          p.y += ((p.x-x)*(x-before[1])+(p.z-z)*(z-before[2]))/rise;
        }
        if (tile === 'palm' && i===rows.length-1) {
          p.y += 4*Math.abs(c)-2*c;
        }
        const dx = s*2*d/(d+w), dz = c*2*w/(d+w);
        const nx = dx*ca+dz*sa, nz = dz*ca-dx*sa;
        const ny = (dx*s*(after[3]-before[3])+dz*c*(after[4]-before[4])+
          nx*(after[1]-before[1])+nz*(after[2]-before[2]))/rise;
        const n = new T.Vector3(nx,ny,nz).normalize();
        const row = v ?? (rows[0][0]-y)/(rows[0][0]-rows.at(-1)![0]);
        const uv = tile==='cotton' ? (row+(mirror ? 1 : 0))*.5 : row;
        let u = j/sides;
        if ((tile==='coat' || tile==='denim') && j<=sides/2) {
          u = .25+.25*Math.sin(a);
        }
        this.vertex(p,n,skin,color,tile,u,uv);
        if (!i || !j) continue;
        const k = start+i*stride+j;
        this.triangles.push(k-stride-1,k-1,k, k-stride-1,k,k-stride);
      }
    });
    for (const end of [false,true]) {
      if (!end && !['coat','shirt','sleeve','cotton','ear'].includes(tile)) continue;
      if (end && ['neck','plain','denim'].includes(tile)) continue;
      const base = start+(end ? rows.length-1 : 0)*stride;
      if (tile==='finger' && end) {
        const [y,x,z,w,,joint] = rows.at(-1)!;
        const prev = rows.at(-2)!;
        const n = new T.Vector3(x-prev[1],y-prev[0],z-prev[2]).normalize();
        const tip = new T.Vector3(x,y,z).addScaledVector(n,w*.68);
        const index = this.vertex(tip,n,joint,color,tile,.5,.98);
        for(let i=0;i<sides;i++) this.triangles.push(base+i,index,base+i+1);
        continue;
      }
      for (let i=1;i<sides-1;i++) {
        if (end) this.triangles.push(base,base+i+1,base+i);
        else this.triangles.push(base,base+i,base+i+1);
      }
    }
    if (!mirror) return;
    for (let i=first; i<this.triangles.length; i+=3) {
      [this.triangles[i],this.triangles[i+1]] = [this.triangles[i+1],this.triangles[i]];
    }
  }

  surface(tile: Tile, columns: number, rows: number, sample: (i: number, j: number) => SurfacePoint): void {
    for (let j=0;j<=rows;j++) {
      for (let i=0;i<=columns;i++) {
        const {point, normal, u, v, bone='Head', color=0xffffff} = sample(i,j);
        const k = this.vertex(point,normal,bone,color,tile,u,v);
        if (i===0 || j===0) continue;
        const a = k-columns-2;
        this.triangles.push(a,k-1,k, a,k,a+1);
      }
    }
  }

  build(): T.BufferGeometry {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(this.points,3));
    geometry.setAttribute('normal',new T.Float32BufferAttribute(this.normals,3));
    geometry.setAttribute('color',new T.Float32BufferAttribute(this.colors,3));
    geometry.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2));
    geometry.setAttribute('skinIndex',new T.Uint16BufferAttribute(this.indices,4));
    geometry.setAttribute('skinWeight',new T.Float32BufferAttribute(this.weights,4));
    geometry.setIndex(this.triangles);
    geometry.computeBoundingSphere();
    return geometry;
  }
}
