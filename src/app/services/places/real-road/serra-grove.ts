import * as T from 'three';
import { mulberry32 } from '../../../models/utils';

type Point = T.Vector3;
type Tint = [number, number, number];
const point = (x: number, y: number, z: number) => new T.Vector3(x, y, z);
const up = point(0, 1, 0);
const east = point(1, 0, 0);

export class SerraGrove {
  private readonly positions: number[] = [];
  private readonly pigment: number[] = [];
  private readonly brush: number[] = [];
  private readonly axis: number[] = [];
  private readonly uv: number[] = [];
  private readonly indices: number[] = [];

  protected branch(a: Point, b: Point, r0: number, r1: number, sides: number, tone = 1) {
    const dir = b.clone().sub(a).normalize();
    const cross = point(0, 0, 0)
      .crossVectors(dir, Math.abs(dir.y) > 0.9 ? east : up)
      .normalize();
    const across = point(0, 0, 0).crossVectors(dir, cross);
    const n = this.positions.length / 3;
    for (let i = 0; i < sides; i++) {
      const angle = (i * 2 * Math.PI) / sides;
      const normal = cross.clone().multiplyScalar(Math.cos(angle)).addScaledVector(across, Math.sin(angle));
      const light = tone * (0.8 + 0.28 * Math.cos(i * 4.7));
      for (const end of [false, true]) {
        const p = (end ? b : a).clone().addScaledVector(normal, end ? r1 : r0);
        this.positions.push(p.x, p.y, p.z);
        this.pigment.push(light, light, light);
        this.axis.push(normal.x, normal.y, normal.z);
        this.brush.push(0, 0, -1);
        this.uv.push(0, 0);
      }
      const j = n + i * 2,
        k = n + ((i + 1) % sides) * 2;
      this.indices.push(j, k, j + 1, j + 1, k, k + 1);
    }
  }

  protected bough(start: Point, end: Point, radius: number, sag: number, segments: number) {
    const dx = end.x - start.x,
      dz = end.z - start.z,
      rise = end.y - start.y;
    const span = Math.hypot(dx, dz);
    const ux = dx / span,
      uz = dz / span;
    const ring = 3;
    for (let j = 0; j <= segments; j++) {
      const t = j / segments;
      const slope = (rise + sag * (2 * t - 1)) / span;
      const ny = 1 / Math.hypot(1, slope);
      const r = radius * (1 - 0.78 * t);
      const x = start.x + dx * t,
        y = start.y + rise * t - sag * t * (1 - t),
        z = start.z + dz * t;
      const offset = this.positions.length / 3;
      for (let i = 0; i < ring; i++) {
        const side = i === 0 ? 0 : i === 1 ? 0.8660254 : -0.8660254;
        const ay = ny * (i === 0 ? 1 : -0.5);
        const ax = -uz * side - ux * ay * slope,
          az = ux * side - uz * ay * slope;
        this.positions.push(x + r * ax, y + r * ay, z + r * az);
        this.axis.push(ax, ay, az);
        const warm = 0.79 + 0.31 * t;
        this.pigment.push(warm, warm, warm);
        this.brush.push(0, 0, -1);
        this.uv.push(0, 0);
        if (!j) continue;
        const p = offset + i,
          q = offset + ((i + 1) % ring);
        this.indices.push(p - ring, p, q, q, q - ring, p - ring);
      }
    }
  }

  protected blade(a: Point, b: Point, c: Point, tone: Tint, dir: Point) {
    const n = this.positions.length / 3;
    for (const p of [a, b, c]) {
      this.positions.push(p.x, p.y, p.z);
      this.pigment.push(...tone);
      this.axis.push(dir.x, dir.y, dir.z);
      this.brush.push(0, 0, -1);
      this.uv.push(0, 0);
    }
    this.indices.push(n, n + 1, n + 2);
  }

  protected spray(p: Point, w: number, h: number, type: number, tone: Tint, dir: Point, foot = 0.5) {
    const n = this.positions.length / 3;
    for (let i = 0; i < 4; i++) {
      const x = i % 2,
        y = i >> 1;
      this.positions.push(p.x, p.y, p.z);
      this.pigment.push(...tone);
      this.axis.push(dir.x, dir.y, dir.z);
      this.brush.push((x - 0.5) * w, (foot - y) * h, type);
      this.uv.push(x, y);
    }
    this.indices.push(n, n + 2, n + 1, n + 1, n + 2, n + 3);
  }

  meadow(x: number, y: number, z: number, size: number, flowers: boolean, warm: number) {
    this.spray(
      point(x, y - 0.07, z),
      size * 1.24,
      size,
      flowers ? 3 : 2,
      [0.88 + 0.55 * warm, 0.87 + 0.24 * warm, 0.62],
      up,
      1,
    );
  }

  araucaria(x: number, y: number, z: number, h: number, seed: number, close: boolean) {
    const rand = mulberry32(seed);
    const at = (height: number) => point(x, y + h * height, z);
    const radius = h * 0.026;
    this.branch(at(-0.045), at(0.18), radius * 1.56, radius, close ? 10 : 6, 0.76);
    this.branch(at(0.18), at(close ? 0.925 : 0.98), radius, radius * 0.38, close ? 10 : 6);
    if (close) {
      for (let i = 0; i < 6; i++) {
        const angle = 2.4 * i;
        this.branch(
          at(0.13),
          at(-0.035).add(point(Math.cos(angle), 0, Math.sin(angle)).multiplyScalar(radius * 4)),
          radius * 0.67,
          radius * 0.35,
          4,
          0.75,
        );
      }
      for (let i = 0; i < 15; i++) {
        const t = 0.13 + rand() * 0.51,
          angle = rand() * Math.PI * 2;
        const a = at(t).add(point(Math.cos(angle), 0, Math.sin(angle)).multiplyScalar(radius * (1.16 - 0.74 * t)));
        this.branch(a, a.clone().add(point(0.01, h * 0.055, 0.01)), radius * 0.26, 0.008, 3, 0.48 + 1.1 * rand());
      }
    }
    const count = close ? 25 : 14;
    for (let i = 0; i < count; i++) {
      const t = i / count;
      const a = i * 2.4 + rand() * 0.25;
      const radial = point(Math.cos(a), 0, Math.sin(a));
      const across = point(-radial.z, 0, radial.x);
      const windward = 1 - 0.21 * radial.z;
      const reach = (0.327 - 0.232 * t * t) * h * (0.89 + 0.11 * rand()) * windward;
      const root = at(0.74 + 0.109 * t);
      const lower = close && i < 5;
      const tier = lower
        ? 0.768 + 0.052 * rand()
        : (close ? 0.839 : 0.866) + (close ? 0.092 : 0.128) * t + 0.021 * rand();
      const tip = at(tier).addScaledVector(radial, reach);
      const thickness = radius * (0.375 - 0.13 * t);
      const sag = h * (0.112 + 0.022 * rand());
      this.bough(root, tip, thickness, sag, close ? 5 : 2);
      const tuft = (p: Point, width: number, light: number) => {
        const w = h * width;
        this.spray(p, w, w * (0.66 + 0.12 * rand()), 1, [light, light, light], radial, 0.74);
      };
      const light = (lower ? 0.55 : 0.64) + 0.12 * rand() + 0.14 * t;
      tuft(tip, (lower ? 0.095 : 0.124) + 0.029 * rand(), light);
      if (!close) continue;
      const fork = root
        .clone()
        .lerp(tip, 0.6)
        .addScaledVector(up, -sag * 0.24);
      const end = tip
        .clone()
        .addScaledVector(across, (i % 2 ? 1 : -1) * 0.055 * h)
        .addScaledVector(radial, -0.067 * h)
        .addScaledVector(up, h * (0.03 * rand() - 0.008));
      this.bough(fork, end, thickness * 0.6, sag * 0.28, 2);
      tuft(end, (lower ? 0.056 : 0.098) + 0.033 * rand(), light * 0.89);
    }
    this.spray(at(close ? 0.94 : 0.98), 0.21 * h, 0.115 * h, 1, [0.96, 1, 0.84], up, 0.65);
  }

  broadleaf(x: number, y: number, z: number, h: number, seed: number) {
    const rand = mulberry32(seed);
    const trunk = point(x, y + 0.42 * h, z);
    this.branch(point(x, y - 0.08 * h, z), trunk, h * 0.032, h * 0.015, 4);
    const hue = 0.89 + rand() * 0.46;
    const light = 0.66 + rand() * 0.48;
    const width = 0.31 + rand() * 0.145;
    for (let i = 0; i < 11; i++) {
      const angle = i * 2.4 + seed;
      const dir = point(Math.cos(angle), 0.2, Math.sin(angle));
      const tier = i / 11;
      const p = trunk.clone().addScaledVector(dir, h * (0.335 - 0.305 * tier * tier));
      p.y += h * (0.44 * tier + 0.129 * rand());
      if (i < 4) this.branch(trunk.clone().addScaledVector(up, -0.19 * h), p, 0.014 * h, 0.003 * h, 3);
      const brightness = light * (0.44 + 0.61 * tier);
      this.spray(
        p,
        h * width * (0.88 + rand() * 0.29),
        h * (0.245 + 0.145 * rand()),
        0,
        [hue * brightness, brightness, (1.6 - 0.6 * hue) * brightness],
        dir,
      );
    }
  }

  geometry(): T.BufferGeometry | undefined {
    if (!this.indices.length) return;
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(this.pigment, 3));
    geo.setAttribute('axis', new T.Float32BufferAttribute(this.axis, 3));
    geo.setAttribute('brush', new T.Float32BufferAttribute(this.brush, 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2));
    geo.setIndex(this.indices);
    geo.computeBoundingBox();
    geo.boundingBox!.expandByScalar(6);
    geo.computeBoundingSphere();
    geo.boundingSphere!.radius += 6;
    return geo;
  }
}
