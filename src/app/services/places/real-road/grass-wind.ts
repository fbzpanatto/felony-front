import { Vector2, Vector4 } from 'three';
import type { Vehicle } from '../../../models/vehicle';
import { pixelClock } from '../../graphics/pixel-coat';
import { renderOrigin } from '../../graphics/render-origin';

/** The player and the closest cars around them push the air over the grass. */
const CARS = 4;
const REACH = 70;
const GUST = .0045;
const PERIOD = 1 / GUST;

export const grassWindUniforms = {
  clock: pixelClock,
  /** Position in the shifted scene, then how much air the car drags along. */
  carsAt: { value: Array.from({ length: CARS }, () => new Vector4()) },
  /** Heading of the travel, speed, and 1 while there is a car in this place. */
  carsRun: { value: Array.from({ length: CARS }, () => new Vector4()) },
  gustShift: { value: new Vector2() },
};

function place(slot: number, car: Vehicle): void {
  const speed = car.vel.length(), t = Math.min(1, Math.max(0, (speed - 4) / 32));
  const facing = speed > 1 ? 1 / speed : 0;
  grassWindUniforms.carsAt.value[slot].set(car.pos.x - renderOrigin.x, car.roadY, car.pos.y - renderOrigin.z, t * (2 - t));
  grassWindUniforms.carsRun.value[slot].set(car.vel.x * facing, car.vel.y * facing, speed, 1);
}

export function blowGrass(player: Vehicle | null, ...others: (readonly Vehicle[] | undefined)[]): void {
  grassWindUniforms.gustShift.value.set(renderOrigin.x % PERIOD, renderOrigin.z % PERIOD);
  let used = 0;
  if (player) {
    place(used++, player);
    for (const cars of others) for (const car of cars ?? []) {
      if (used === CARS) break;
      if (car === player || car.vel.lengthSq() < 64 || car.pos.distanceToSquared(player.pos) > REACH * REACH) continue;
      place(used++, car);
    }
  }
  for (; used < CARS; used++) grassWindUniforms.carsRun.value[used].w = 0;
}

/** Needs the `landFields` sampler. `grassWind(root)` gives the sideways lean of a blade tip in blade heights, plus the strength of the gust and how flat a car presses it. */
export const grassWind = `
  uniform float clock;
  uniform vec4 carsAt[${CARS}];
  uniform vec4 carsRun[${CARS}];
  uniform vec2 gustShift;
  vec4 grassWind(vec3 root) {
    const vec2 course = vec2(-.77,.63);
    vec2 land = root.xz + gustShift;
    float own = dot(land,vec2(.83,1.37));
    vec4 front = texture2D(landFields,(land - course * 7.5 * clock) * ${GUST});
    float gust = smoothstep(.36,.72,.5*front.r + .5*front.g);
    vec2 lean = course * (.13 + .52*gust + (.05 + .1*gust) * sin(clock*3.3 + own));
    lean += vec2(.63,.77) * (.035 + .06*gust) * sin(clock*2.1 + own*1.7);
    float press = 0.;
    for (int i = 0; i < ${CARS}; i++) {
      vec4 at = carsAt[i], run = carsRun[i];
      if (run.w == 0. || abs(root.y - at.y) > 5.) continue;
      vec2 gap = root.xz - at.xz;
      float ahead = dot(gap,run.xy), side = gap.x*run.y - gap.y*run.x;
      float air = at.w * (1. - smoothstep(1.5,6.5,ahead)) * exp(-max(0.,-ahead-2.) / (3. + .3*run.z))
        * exp(-max(0.,abs(side)-1.2) / (2.4 + .07*run.z));
      lean += air * ((side < 0. ? -1. : 1.) * vec2(run.y,-run.x) * .9
        + run.xy * (.55 + .65*sin(clock*17. + own - .5*ahead)));
      press = max(press,1. - smoothstep(1.3,2.3,length(gap)));
    }
    float bend = length(lean);
    return vec4(lean * min(1.,1.2 / max(bend,.001)),gust,press);
  }
`;
