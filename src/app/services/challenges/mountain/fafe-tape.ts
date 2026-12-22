import type { BufferAttribute, Group, Material, Object3D } from 'three';
import { CONFIG } from '../../../models/constants';
import type { RoadSection } from '../../places/real-road/real-road';
import { Structure } from '../circuit/circuit-structure';
import { FAFE_TAPE, panelId, PANEL_LENGTH } from './fafe-contact';

type Span = { first: number; end: number; side: number; a: RoadSection; b: RoadSection };
type Damage = ReadonlyMap<number, number>;
const batches = new WeakMap<Object3D, FafeTape>();

export function updateTape(root: Group, broken: Damage, tick: number) {
  for (const tile of root.children) batches.get(tile)?.update(broken, tick);
}

export class FafeTape {
  private readonly panels = new Map<number, Span[]>();
  private readonly moving = new Set<number>();
  private readonly fallen = new Set<number>();
  private position!: BufferAttribute;
  private original?: Float32Array;
  private last?: Damage;
  private count = 0;

  add(batch: Structure, a: RoadSection, b: RoadSection, side: number, festival: boolean, outside: boolean) {
    const d = side * (a.radius + FAFE_TAPE);
    const x = a.p.x + a.tz*d, z = a.p.z - a.tx*d;
    const u = b.p.x + b.tz*d, v = b.p.z - b.tx*d;
    const first = batch.vertexCount;
    const h = festival ? .78 : .66, depth = festival || outside ? .135 : .055;
    const y = a.p.y + h, w = b.p.y + h;
    const color = Math.floor(a.meters / 2.5) % 2 ? 0xe82338 : 0xfff8df;
    batch.face([x,y,z],[u,w,v],[u,w+depth,v],[x,y+depth,z],color);
    const spacing = festival || outside ? PANEL_LENGTH : 2 * PANEL_LENGTH;
    if (!a.meters || Math.floor(a.meters/spacing) !== Math.floor(b.meters/spacing)) {
      batch.box(x,a.p.y+.39,z,.092,.98,.092,0x74503a);
      batch.box(x,a.p.y+.83,z,.098,.15,.098,0xfff8df);
    }
    const id = panelId((a.meters + b.meters) / 2, side);
    const spans = this.panels.get(id) ?? [];
    spans.push({ first, end: batch.vertexCount, side, a, b });
    this.panels.set(id, spans);
  }

  attach(tile: Group, batch: Structure, material: Material) {
    const mesh = batch.mesh(material, 'Fafe · Fitas e balizas');
    this.position = mesh.geometry.getAttribute('position') as BufferAttribute;
    tile.add(mesh);
    batches.set(tile, this);
  }

  update(broken: Damage, tick: number) {
    const p = this.position;
    if (this.last !== broken) {
      if (this.original) {
        p.copyArray(this.original);
        p.needsUpdate = true;
      }
      this.fallen.clear();
      this.moving.clear();
      this.last = broken;
      this.count = 0;
    }
    if (this.count !== broken.size) {
      for (const id of this.panels.keys()) {
        if (broken.has(id) && !this.fallen.has(id)) this.moving.add(id);
      }
      this.count = broken.size;
    }
    if (!this.moving.size) return;
    this.original ??= new Float32Array(p.array);
    for (const id of this.moving) {
      const t = Math.min(1, (tick - broken.get(id)!) * CONFIG.FIXED_DT / .44);
      for (const span of this.panels.get(id)!) this.drop(span, t, this.original);
      if (t < 1) continue;
      this.moving.delete(id);
      this.fallen.add(id);
    }
    p.needsUpdate = true;
  }

  private drop({ first, end, side, a, b }: Span, t: number, source: Float32Array) {
    const turn = Math.PI * .5 * (1 - (1-t)**2);
    const outward = side * Math.sin(turn), up = Math.cos(turn);
    const flutter = Math.sin(Math.PI*t);
    for (let i = first; i < end; i++) {
      const k = i - first, tape = k < 4;
      const s = k === 1 || k === 2 ? b : a;
      const height = source[i*3+1] - s.p.y;
      const drift = tape ? .48 * t : .12 * t;
      const lift = tape ? flutter * (.55 + .22 * Math.sin(s.meters * 2 + t * 8)) : .09 * flutter;
      this.position.setXYZ(i, source[i*3] + outward * height * s.tz + drift * s.tx,
        s.p.y + height * up + lift + t * .045,
        source[i*3+2] - outward * height * s.tx + drift * s.tz);
    }
  }
}
