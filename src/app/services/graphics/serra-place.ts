import { Color, Vector2, type WebGLProgramParametersWithUniforms } from 'three';
import { leafUniforms } from '../places/real-road/leaf-spots';

export type SerraPlace = 'campos' | 'haruna' | 'rastro';

/** Each ramp runs from the shaded to the sunlit pigment; the fourth tone is the patch that breaks it up. */
interface Look {
  ground: Color[];
  soil: Color[];
  hills: Color[];
  bloom: Color;
  air: Color;
  rail: Color;
  /** Pale worn concrete instead of dark asphalt. */
  concrete: number;
  /** Height under the start line where the lowland begins, then how much of it lies under cloud. */
  lowland: Vector2;
}

const tones = (...values: [number, number, number][]) => values.map(([r, g, b]) => new Color(r, g, b));

const looks: Record<SerraPlace, Look> = {
  campos: {
    ground: tones([0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]), soil: tones([0, 0, 0], [0, 0, 0], [0, 0, 0]),
    hills: tones([0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]),
    bloom: new Color(0, 0, 0), air: new Color(0, 0, 0), rail: new Color(1, 1, 1), concrete: 0, lowland: new Vector2(),
  },
  // Gunma in November: leaf litter, dwarf bamboo, black volcanic soil and white guardrails.
  haruna: {
    ground: tones([.088, .046, .044], [.3, .142, .042], [.72, .43, .11], [.13, .2, .055]),
    soil: tones([.021, .018, .024], [.083, .072, .073], [.235, .208, .19]),
    hills: tones([.13, .048, .042], [.42, .1, .03], [.68, .31, .05], [.034, .1, .06]),
    bloom: new Color(.86, .13, .035), air: new Color(.36, .47, .74), rail: new Color(1.8, 1.72, 1.62),
    concrete: 0, lowland: new Vector2(-860, 0),
  },
  // Santa Catarina: wet Atlantic forest on dark basalt, with the coastal plain under morning cloud.
  rastro: {
    ground: tones([.005, .034, .036], [.017, .124, .066], [.088, .345, .118], [.03, .215, .15]),
    soil: tones([.011, .014, .02], [.047, .054, .066], [.142, .152, .166]),
    hills: tones([.006, .031, .037], [.019, .102, .064], [.07, .216, .084], [.062, .07, .084]),
    bloom: new Color(.46, .33, .93), air: new Color(.4, .6, .74), rail: new Color(.88, .97, .9),
    concrete: 1, lowland: new Vector2(-840, 1),
  },
};

export const placeUniforms = {
  placeWeight: { value: 0 },
  placeGround: { value: looks.campos.ground },
  placeSoil: { value: looks.campos.soil },
  placeHills: { value: looks.campos.hills },
  placeBloom: { value: looks.campos.bloom },
  placeAir: { value: looks.campos.air },
  placeRail: { value: looks.campos.rail },
  placeConcrete: { value: 0 },
  placeLowland: { value: looks.campos.lowland },
};

let current: SerraPlace = 'campos';
export const serraPlace = () => current;

/** The shared mountain materials paint one place at a time; every other scene keeps the Campos pigments. */
export function dressPlace(place: SerraPlace): void {
  current = place;
  const look = looks[place], u = placeUniforms;
  u.placeWeight.value = Number(place !== 'campos');
  u.placeGround.value = look.ground;
  u.placeSoil.value = look.soil;
  u.placeHills.value = look.hills;
  u.placeBloom.value = look.bloom;
  u.placeAir.value = look.air;
  u.placeRail.value = look.rail;
  u.placeConcrete.value = look.concrete;
  u.placeLowland.value = look.lowland;
}

export const placeTones = `
  uniform float placeWeight;
  uniform vec3 placeGround[4], placeSoil[3], placeHills[4], placeBloom, placeAir, placeRail;
  uniform float placeConcrete, leafSpan, leafSpotted;
  uniform sampler2D leafMap;
  uniform vec2 placeLowland;
  float placeLight(vec3 paint) { return dot(paint,vec3(.25,.67,.08)); }
  vec3 placeRamp(float light, vec3 low, vec3 middle, vec3 high) {
    return mix(mix(low,middle,smoothstep(.035,.17,light)),high,smoothstep(.19,.47,light));
  }
  vec3 placeGrass(vec3 paint) {
    return placeWeight > 0. ? placeRamp(placeLight(paint),placeGround[0],placeGround[1],placeGround[2]) : paint;
  }
`;

export function bindPlace(shader: WebGLProgramParametersWithUniforms): void {
  Object.assign(shader.uniforms, placeUniforms, leafUniforms);
  shader.fragmentShader = placeTones + shader.fragmentShader;
}
