import * as THREE from 'three';
import { inkUniforms, sceneInk } from '../../graphics/anime-light';
import { captureSkyShadow } from '../../graphics/anime-reflection';
import { type CabinFrame, LAMPS, cabinLamps, cabinView, clearOwnShadow, sheet } from './cabin-kit';
import { type Brush, dice, painted, repaint, shape } from './cabin-paint';

/** Health left when the glass gives a little more. */
export const CRACK_AT = [0.7, 0.45, 0.25] as const;

/**
 * What light does on the glass: dust and wiper marks flare up around the sun, the moon and every lamp ahead, the sky
 * lies on it in two bands that slide as the car turns, and the lit dash shows in its lower half.
 * All of it goes out under a bridge, a tree or a tower, because the glass takes the same shadow as the road.
 */
function reflections(): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending,
    // Light adds up, the tint covers, and the material tag in the alpha of the world stays as it is.
    blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  material.name = 'windscreen';
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, sceneInk, { cabinView, lampCount: cabinLamps.count, lampAt: cabinLamps.at, lampTint: cabinLamps.tint });
    shader.vertexShader = 'varying vec3 vSpot, vPane;\n' + clearOwnShadow(shader.vertexShader)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vSpot = position;\n vPane = normal;');
    captureSkyShadow(shader);
    shader.fragmentShader = `
      uniform mat4 cabinView; varying vec3 vSpot, vPane;
      uniform int lampCount; uniform vec4 lampAt[${LAMPS}]; uniform vec3 lampTint[${LAMPS}];
      ${inkUniforms}
      // Glow, long blades and lit wiper marks around a light that stands at \`to\`.
      float flare(vec3 ray, vec3 to, float scratch) {
        float ahead = dot(ray, to);
        if (ahead < .05) return 0.;
        vec3 side = normalize(vec3(to.z, 0., -to.x) + vec3(1e-4));
        vec2 off = vec2(dot(ray, side), dot(ray, cross(to, side))) / ahead;
        float r = length(off), a = atan(off.y, off.x);
        float blade = pow(.5 + .5 * sin(a * 3. + .9), 26.) + .7 * pow(.5 + .5 * sin(a * 4. - .5), 40.);
        return .5 * exp(-r * r * 60.) + .14 * exp(-r * 4.5) + .16 * blade * exp(-r * 3.4) + .13 * scratch * exp(-r * r * 13.);
      }
    ` + shader.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 ray = normalize(vSpot - cabinView[3].xyz);
      float above = mix(.32, 1., smoothstep(-.1, .05, ray.y));
      vec2 left = vSpot.xy - vec2(.34, .9), right = vSpot.xy - vec2(-.22, .9);
      float turns = length(vSpot.x > .02 ? left : right) * 34.;
      float scratch = smoothstep(.94, 1., sin(turns * 6.2832) * .5 + .5) * (.4 + .6 * step(.5, fract(turns * .31)));
      vec3 light = vec3(0.);
      #if NUM_DIR_LIGHTS > 0
        vec3 body = normalize(mat3(cabinView) * directionalLights[0].direction);
        vec3 power = directionalLights[0].color * skyVisibility * smoothstep(-.02, .06, body.y);
        light += power * flare(ray, body, scratch) * above * mix(1., .48, inkNight);
        // Two bands of sky, wide and thin, slide across the glass with the heading to the sun.
        float slide = vSpot.x - vSpot.y * .55 + atan(body.x, body.z) * .42;
        float bands = smoothstep(.1, .085, abs(slide + .45)) + .8 * smoothstep(.022, .016, abs(slide + .29)) + .6 * smoothstep(.05, .042, abs(slide - .85));
        light += bands * (.02 * inkFill + .028 * power * inkKey) * smoothstep(1.02, 1.3, vSpot.y) * smoothstep(-.05, .05, ray.y) * smoothstep(-.9, .4, body.z) * (1. - .8 * inkNight);
        // The glass leans over the dash, so the driver sees the lit dash in it.
        vec3 back = reflect(ray, normalize(vPane));
        float drop = (.966 - vSpot.y) / min(back.y, -1e-3);
        vec3 dash = vSpot + back * drop;
        float shown = smoothstep(.45, .49, dash.z) * (1. - smoothstep(.8, .87, dash.z)) * (1. - smoothstep(.6, .7, abs(dash.x))) * step(0., -back.y);
        light += shown * vec3(.014, .017, .026) * (power * max(0., body.y) + .35 * inkFill * (1. - inkNight));
      #endif
      for (int i = 0; i < ${LAMPS}; i++) {
        if (i >= lampCount) break;
        vec3 away = lampAt[i].xyz - cabinView[3].xyz;
        float gap = length(away), near = max(0., 1. - gap / lampAt[i].w);
        // A lamp overhead or behind only lights the dust.
        light += lampTint[i] * near * (.7 * flare(ray, away / gap, scratch) * above + .012 * smoothstep(1.02, 1.32, vSpot.y));
      }
      float tint = .4 * smoothstep(1.235, 1.36, vSpot.y);
      vec3 film = mix(vec3(.02, .1, .36), vec3(.004, .01, .04), inkNight);
      gl_FragColor = vec4(light + film * tint, tint);
    `);
  };
  material.customProgramCacheKey = () => 'windscreen';
  return material;
}

/** One blow: a bright core, crooked rays and broken rings, inked on one side like the rest of the drawing. */
function star(c: Brush, x: number, y: number, reach: number, seed: number): void {
  const roll = dice(seed), rays = 11 + Math.round(roll() * 3);
  const spokes = Array.from({ length: rays }, (_, i) => {
    const a = (i + 0.7 * roll()) * Math.PI * 2 / rays, long = reach * (0.45 + 0.55 * roll() ** 1.4);
    return Array.from({ length: 6 }, (_, k): readonly [number, number] => {
      const d = long * k / 5, bend = a + (roll() - 0.5) * 0.24;
      return [x + d * Math.cos(bend), y + d * Math.sin(bend) * 0.72];
    });
  });
  const crack = (points: readonly (readonly [number, number])[], wide: number): void => {
    for (const [color, off, scale] of [['#0b1730a0', 1.6, 1.1], ['#eef8ffe8', 0, 0.8]] as const) for (let k = 1; k < points.length; k++) {
      c.strokeStyle = color;
      c.lineWidth = Math.max(0.8, wide * scale * (1 - k / (points.length + 1)));
      c.beginPath();
      c.moveTo(points[k - 1][0] + off, points[k - 1][1] + off);
      c.lineTo(points[k][0] + off, points[k][1] + off);
      c.stroke();
    }
  };
  for (const [i, spoke] of spokes.entries()) {
    crack(spoke, 4.2);
    const next = spokes[(i + 1) % rays];
    for (const k of [1, 2, 3]) if (roll() < 0.78 - 0.16 * k) crack([spoke[k], next[k]], 2.4);
    if (roll() < 0.5) shape(c, '#e6f5ff38', [spoke[1], spoke[2], next[2], next[1]]);
  }
  shape(c, '#f4fbffd8', Array.from({ length: 9 }, (_, i): [number, number] => {
    const a = i * Math.PI * 2 / 9, r = reach * (i % 2 ? 0.035 : 0.075);
    return [x + r * Math.cos(a), y + r * Math.sin(a)];
  }));
}

/** The first blows land in front of the passenger; only a wreck cracks in front of the driver, high and thin. */
const BLOWS = [[800, 176, 128, 41], [700, 74, 116, 7], [214, 40, 150, 23]] as const;

export function crackStage(health: number): number {
  return CRACK_AT.filter(limit => health < limit).length;
}

export function windscreen(): { meshes: THREE.Mesh[]; show(frame: Pick<CabinFrame, 'night' | 'health'>): void } {
  const pane = (): THREE.BufferGeometry => {
    const glass = sheet(8, 6, (u, v) => {
      const side = 1 - u * 2;
      return [side * THREE.MathUtils.lerp(0.55, 0.77, v), THREE.MathUtils.lerp(1.36, 0.985, v), THREE.MathUtils.lerp(0.15, 0.8, v) - 0.05 * side ** 2];
    });
    const uv = glass.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
    return glass;
  };
  const geometry = pane(), shine = new THREE.Mesh(geometry, reflections());
  shine.receiveShadow = true;
  let stage = 0;
  const blows = (c: Brush): void => {
    c.clearRect(0, 0, 1024, 256);
    for (const [x, y, reach, seed] of BLOWS.slice(0, stage)) star(c, x, y, reach, seed);
  };
  const map = painted(1024, 256, blows), broken = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  broken.name = 'cracks';
  broken.visible = false;
  return {
    meshes: [shine, broken],
    show: ({ night, health }) => {
      broken.material.color.setScalar(THREE.MathUtils.lerp(1, 0.32, night));
      const now = crackStage(health);
      if (now === stage) return;
      stage = now;
      broken.visible = stage > 0;
      repaint(map, blows);
    },
  };
}
