import { PanelDamage, type PanelState } from './panel-damage';
import { Matrix4, Mesh, MeshStandardMaterial, Vector4 } from 'three';
import type { Vehicle } from './vehicle';

interface Finish {
  panel: Mesh;
  original: MeshStandardMaterial;
  worn: MeshStandardMaterial;
  marks: Vector4[];
  cursor: number;
  damage?: PanelDamage;
}

interface Impact {
  x: number;
  z: number;
  speed: number;
  nx: number;
  nz: number;
}

interface DamageLog {
  hits: Impact[];
  saved?: { marks: Vector4[]; cursor: number; state?: PanelState };
}

const damageLogs = new WeakMap<Vehicle, DamageLog>();
const finishes = new WeakMap<Vehicle, Finish>();

const wear = `
  float abrasion = 0.;
  float exposed = 0.;
  for (int i = 0; i < 4; i++) {
    vec4 mark = scuffs[i];
    if (mark.w <= 0.) break;
    vec3 d = panelPoint - mark.xyz;
    if (dot(d,d) > 2.25) continue;
    float u = d.x + d.z;
    float v = d.y + .065*u + .0025*sin(u*22. + float(i)) + .004*sin(u*4. + float(i));
    float falloff = 1. - smoothstep(.08, 1., dot(d.xz,d.xz) / (mark.w*mark.w) + v*v*24.);
    float stripe = floor(v * 148.);
    float grain = fract(sin(stripe*43.17 + float(i)*83.4)*1738.6);
    float fleck = fract(sin(floor(u*39.)*13.71 + stripe*74.9)*835.7);
    float drift = sin(stripe*15.84) * .36;
    falloff *= 1. - smoothstep(.15, .87, abs(u + drift) + fleck*.22);
    abrasion = max(abrasion, falloff * (.24 + .56*grain + .2*fleck));
    exposed = max(exposed, falloff * smoothstep(.76,.96,grain) * (.14 + .86*fleck));
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.046,.042,.038), abrasion);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.44,.43,.4), exposed);
`;

export function supportsPanelDamage(car: Vehicle): boolean {
  return !car.isTrailer && !car.tractor;
}

export function prepareDamage(car: Vehicle): void {
  if (car.role !== 'player' || !supportsPanelDamage(car) || !car.body?.getObjectByName('body')) return;
  finishFor(car);
  syncPanelDamage(car, false);
}

export function warmDamage(car: Vehicle, capture: () => void): void {
  if (finishes.has(car) || !car.body.getObjectByName('body')) return;
  try {
    if (finishFor(car, true)) capture();
  } finally {
    clearScuffs(car);
  }
}

function finishFor(car: Vehicle, warmup = false): Finish | undefined {
  const existing = finishes.get(car);
  if (existing && existing.panel.material === existing.worn) return existing;
  if (existing) suspendDamage(car);
  let panel: Mesh | undefined;
  const target = car.body.getObjectByName('body');
  let best = 0;
  car.body.traverseVisible(part => {
    if (!(part instanceof Mesh) || !(part.material instanceof MeshStandardMaterial) || part.material.transparent) return;
    if (target instanceof Mesh && part !== target) return;
    const geometry = part.geometry;
    if (!geometry.getAttribute('position')?.count) return;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    const area = (box.max.x - box.min.x) * (box.max.z - box.min.z);
    if (area <= best) return;
    best = area;
    panel = part;
  });
  if (!panel || !(panel.material instanceof MeshStandardMaterial)) return;
  const original = panel.material;
  const worn = original.clone();
  const saved = damageLogs.get(car)?.saved;
  const marks = saved?.marks ?? Array.from({length: 4}, () => new Vector4(0, 0, 0, 0));
  panel.matrixWorldNeedsUpdate = true;
  panel.updateWorldMatrix(true, false);
  const local = new Matrix4().copy(car.body.matrixWorld).invert().multiply(panel.matrixWorld);
  const damage = supportsPanelDamage(car) && panel === target
    ? new PanelDamage(car, panel, local, saved?.state, warmup) : undefined;
  const crushed = !!damage;
  worn.customProgramCacheKey = () => original.customProgramCacheKey() + (crushed ? ':crush' : ':scuffs');
  worn.onBeforeCompile = (shader, renderer) => {
    original.onBeforeCompile.call(worn, shader, renderer);
    if (crushed) shader.vertexShader = 'attribute vec3 restPoint;\n' + shader.vertexShader;
    const point = crushed ? 'restPoint' : 'position';
    shader.uniforms['scuffs'] = { value: marks };
    shader.uniforms['panelTransform'] = { value: local };
    shader.vertexShader = 'uniform mat4 panelTransform; varying vec3 panelPoint;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\npanelPoint = (panelTransform * vec4(' + point + ',1.)).xyz;');
    shader.fragmentShader = 'uniform vec4 scuffs[4]; varying vec3 panelPoint;\n' +
      shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + wear)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .86, abrasion);');
  };
  panel.material = worn;
  const finish = { panel, original, worn, marks, damage, cursor: saved?.cursor ?? 0 };
  finishes.set(car, finish);
  return finish;
}

export function scuffPaint(car: Vehicle, x: number, z: number, speed: number, nx = 0, nz = 0): void {
  if (!supportsPanelDamage(car) || !car.body || speed < 3 || car.hp >= car.maxHp) return;
  const dx = x - car.pos.x, dz = z - car.pos.y;
  const fx = Math.sin(car.angle), fz = Math.cos(car.angle);
  const localX = dx * fz - dz * fx, localZ = dx * fx + dz * fz;
  const side = Math.abs(localX) / car.spec.wid > Math.abs(localZ) / car.spec.len;
  const hit = {
    x: localX, z: localZ, speed,
    nx: nx || nz ? nx * fz - nz * fx : side ? -Math.sign(localX) : 0,
    nz: nx || nz ? nx * fx + nz * fz : side ? 0 : -Math.sign(localZ),
  };
  let log = damageLogs.get(car);
  if (!log) damageLogs.set(car, log = { hits: [] });
  if (log.hits.length === 4) log.hits.shift();
  log.hits.push(hit);
  if (car.role === 'player') syncPanelDamage(car, false);
}

export class TrafficDamageFrame {
  private closest?: Vehicle;
  private distance = Infinity;

  consider(car: Vehicle, distanceSquared: number): void {
    if (distanceSquared >= this.distance) return;
    this.closest = car;
    this.distance = distanceSquared;
  }

  flush(): void {
    const car = this.closest;
    this.closest = undefined;
    this.distance = Infinity;
    if (car) syncPanelDamage(car, false);
  }
}

export function syncPanelDamage(car: Vehicle, distant: boolean, frame?: TrafficDamageFrame, distanceSquared = 0): void {
  const log = damageLogs.get(car);
  if (!log) return;
  if (distant) {
    if (finishes.has(car)) suspendDamage(car);
    return;
  }
  if (!log.hits.length && finishes.has(car)) return;
  if (car.role !== 'player') {
    const panel = car.body?.getObjectByName('body');
    if (!(panel instanceof Mesh) || !panel.geometry.attributes['position']?.count) return;
    if (frame) return frame.consider(car, distanceSquared);
  }
  const finish = finishFor(car);
  if (!finish) return;
  for (const { x, z, speed, nx, nz } of log.hits) {
    finish.marks[finish.cursor].set(x, Math.min(.68, car.spec.hgt * .39), z, Math.min(1.2, .42 + speed * .035));
    finish.damage?.hit(x, z, speed, nx, nz);
    finish.cursor = (finish.cursor + 1) % finish.marks.length;
  }
  log.hits.length = 0;
  log.saved = undefined;
}

export function repairFinish(car: Vehicle): void {
  damageLogs.delete(car);
  if (car.role !== 'player') return suspendDamage(car);
  const finish = finishes.get(car);
  if (!finish?.damage) return clearScuffs(car);
  for (const mark of finish.marks) mark.w = 0;
  finish.cursor = 0;
  finish.damage.reset();
}

export function clearScuffs(car: Vehicle): void {
  damageLogs.delete(car);
  suspendDamage(car);
}

export function suspendDamage(car: Vehicle): void {
  const log = damageLogs.get(car);
  const finish = finishes.get(car);
  if (!finish) return;
  if (log) log.saved = { marks: finish.marks, cursor: finish.cursor, state: finish.damage?.state };
  if (finish.panel.material === finish.worn) finish.panel.material = finish.original;
  finish.damage?.dispose();
  finish.worn.dispose();
  finishes.delete(car);
}
