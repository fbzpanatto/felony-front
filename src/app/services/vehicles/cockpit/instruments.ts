import * as THREE from 'three';
import type { CabinFrame } from './cabin-kit';
import { CHALK, NIGHT, RED, lettering, painted, shape, strokes } from './cabin-paint';
import { DIAL_AT, DIAL_R, type DialFace, FACE, cells, dialAngle, dialArc, dialTexture, digits, gearPlate, needle } from './dials';

const REVS: DialFace = { max: 9, step: 0.5, label: 2, red: 7.4, unit: 'RPM X1000' };
/** Kilometres and miles. Both turn red at the same share of the sweep. */
const SPEEDS: readonly DialFace[] = [{ max: 300, step: 20, label: 3, red: 260, unit: 'KM/H' }, { max: 200, step: 10, label: 4, red: 173.4, unit: 'MPH' }];
const MILES = 0.621371;
const GREEN = 0xc3ff43, AMBER = 0xffc63a, HOT = 0xff2043, ICE = 0x57d8ff;
/** Bodywork left when the lamp on the dash starts to blink, the same as the alert on the screen. */
export const WARN_AT = 0.35;

export interface Instrument { readonly root: THREE.Group; show(frame: CabinFrame): void }

export function cluster(): Instrument {
  const root = new THREE.Group(), scale = 0.356 / FACE[0], face = dialTexture(SPEEDS, REVS);
  const dials = new THREE.MeshBasicMaterial({ map: face.map });
  root.add(new THREE.Mesh(new THREE.PlaneGeometry(FACE[0] * scale, FACE[1] * scale), dials));
  const hand = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const [speed, revs] = DIAL_AT.map((x, i) => {
    const arc = dialArc(DIAL_R * scale, i ? REVS : SPEEDS[0]), hub = needle(DIAL_R * scale * 0.8, hand);
    arc.mesh.position.set((x - FACE[0] / 2) * scale, -2 * scale, 0.0008);
    hub.position.copy(arc.mesh.position).setZ(0.0022);
    hub.name = i ? 'revNeedle' : 'speedNeedle';
    root.add(arc.mesh, hub);
    return { arc, hub };
  });
  const gear = gearPlate(0.038, 0.038), figures = digits(0.0205, 0.0295);
  gear.mesh.position.set(0, 0.034, 0.0008);
  figures.mesh.position.set(-0.001, -0.0075, 0.0009);
  // Shift lights bent to the rim, in the gap it leaves over the dials.
  const lights = cells(10, i => [[0, 0.0042], [0, -0.0042], [1, 0.0042], [1, -0.0042]].map(([a, y]): [number, number] => {
    const x = (i - 5) * 0.0112 + 0.0009 + a * 0.0094;
    return [x, 0.0815 + y - 1.4 * x * x];
  }), i => i < 5 ? GREEN : i < 8 ? AMBER : HOT);
  (lights.mesh.material as THREE.MeshBasicMaterial).color.setScalar(1.25);
  lights.mesh.position.z = 0.012;
  root.add(gear.mesh, figures.mesh, lights.mesh);
  const ink = figures.mesh.material as THREE.MeshBasicMaterial;
  return {
    root,
    show: ({ kmh, rpm, redline, gear: shown, mph, over, night }) => {
      const { max } = SPEEDS[+mph], reading = kmh * (mph ? MILES : 1);
      face.show(+mph);
      figures.show(reading);
      ink.color.setHex(over ? HOT : 0xffffff);
      speed.hub.rotation.z = dialAngle(reading, max);
      revs.hub.rotation.z = dialAngle(rpm, REVS.max * 1000);
      speed.arc.fill(reading / max);
      revs.arc.fill(rpm / (REVS.max * 1000));
      lights.fill(redline ? (rpm / redline - 0.62) / 0.33 : 0);
      gear.show(shown);
      dials.color.setScalar(THREE.MathUtils.lerp(0.9, 1.15, night));
    },
  };
}

const POD = [640, 300] as const;
export const POD_SIZE = [0.196, 0.0919] as const;

/** The gauge screwed to the dash: what is left of the nitro and of the bodywork, and the lamp that asks for a workshop. */
export function pod(): Instrument {
  const root = new THREE.Group(), scale = POD_SIZE[0] / POD[0];
  const plate = painted(...POD, c => {
    c.fillStyle = NIGHT;
    c.fillRect(0, 0, ...POD);
    strokes(c, ...POD, 12, ['#18233a', '#101828'], 71);
    for (const [name, y, end] of [['NITRO', 44, 604], ['LATARIA', 176, 478]] as const) {
      lettering(c, name, 34, y, 54, CHALK, 'left');
      shape(c, '#26334d', [[36, y + 36], [end, y + 36], [end - 12, y + 86], [24, y + 86]]);
    }
    shape(c, RED, [[0, 292], [640, 292], [640, 300], [0, 300]]);
  });
  const bar = (y: number, count: number): ReturnType<typeof cells> => cells(count, i => [i, i + 0.86].flatMap(k => [36, 86].map((dy): [number, number] =>
    [(30 + k * 56.8 + (dy < 60 ? 6 : -6) - POD[0] / 2) * scale, (POD[1] / 2 - y - dy) * scale])), () => 0xffffff);
  const nitro = bar(44, 10), health = bar(176, 8);
  const lamp = new THREE.Mesh(new THREE.PlaneGeometry(130 * scale, 116 * scale), new THREE.MeshBasicMaterial({
    transparent: true, map: painted(148, 132, c => {
      c.clearRect(0, 0, 148, 132);
      shape(c, '#ffffff', [[74, 4], [146, 128], [2, 128]]);
      shape(c, NIGHT, [[74, 26], [126, 116], [22, 116]]);
      shape(c, '#ffffff', [[67, 52], [81, 52], [78, 88], [70, 88]]);
      shape(c, '#ffffff', [[68, 95], [80, 95], [80, 107], [68, 107]]);
    }),
  }));
  lamp.name = 'warning';
  lamp.position.set((552 - POD[0] / 2) * scale, (POD[1] / 2 - 212) * scale, 0.001);
  nitro.mesh.position.z = health.mesh.position.z = 0.0008;
  root.add(new THREE.Mesh(new THREE.PlaneGeometry(...POD_SIZE), new THREE.MeshBasicMaterial({ map: plate })), nitro.mesh, health.mesh, lamp);
  const tone = ({ mesh }: { mesh: THREE.Mesh }): THREE.Color => (mesh.material as THREE.MeshBasicMaterial).color;
  let blink = 0;
  return {
    root,
    show: frame => {
      nitro.fill(frame.nitro);
      health.fill(frame.health);
      tone(nitro).setHex(frame.spent ? HOT : ICE);
      tone(health).setHex(frame.health < WARN_AT ? HOT : frame.health < 0.6 ? AMBER : GREEN);
      blink = (blink + frame.dt * 1.8) % 1;
      lamp.visible = frame.health < WARN_AT;
      lamp.material.color.setHex(blink < 0.55 ? HOT : 0x5a1024).multiplyScalar(blink < 0.55 ? 1.5 : 1);
    },
  };
}
