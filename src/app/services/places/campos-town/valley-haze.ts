import { camposAnime } from '../../graphics/campos-anime';
import * as T from 'three';
import { pixelCoat } from '../../graphics/pixel-coat';
import { fieldMap } from '../../graphics/land-cover';
import { valleyLight } from '../../graphics/drive-sky';
import { inkUniforms, sceneInk } from '../../graphics/anime-light';
import { placeUniforms } from '../../graphics/serra-place';
import { canopyMap } from './canopy-map';
import { cloudSheet, placeRelief } from './place-relief';

export const RELIEF_RANGE = 2400;
// Roads sit in cuts below the natural relief, so ending the relief exactly at the street far plane opens a sky gap there.
export const HANDOFF_OVERLAP_M = 60;

/** Shared with the street ground so both layers paint the same colour at the hand-off. */
export const reliefView = {
  streetFar: { value: 220 },
  horizon: { value: new T.Color() },
  origin: { value: new T.Vector3() },
};

export const reliefPaint = `
  vec3 reliefPaint(sampler2D fields, bool pixel, vec3 horizon, vec3 slopeNormal, vec3 site, float distanceM, float stageDensity) {
    float day = 1. - smoothstep(.08, .97, valleyLight.w);
    vec2 uv = (site.xz + site.y * vec2(.42,-.51)) * .0014;
    vec4 field = texture2D(fields, uv);
    vec4 grove = texture2D(fields, uv * 3.4 + .021 * field.rg);
    float brush = dot(field,vec4(.29,.22,.14,.08)) + dot(grove.rgb,vec3(.12,.09,.06));
    float sun = dot(normalize(slopeNormal), normalize(vec3(valleyLight.x, .32, valleyLight.z)));
    if (camposAnime > 0.) {
      float exposure = dot(normalize(slopeNormal),inkDirection) * sqrt(inkEnergy.x);
      sun = mix(sun,exposure,camposAnime);
    }
    float lit = smoothstep(.02,.86,.75 * sun + .15 + (brush - .5) * 2.4);
    float mist = smoothstep(200., 2180., distanceM);
    float basin = 1. - smoothstep(0., 100., site.y);
    float air = .05 + .48 * mist + .10 * basin + .25 * smoothstep(180.,960.,distanceM);
    if (pixel) {
      lit = floor(lit * 4. + .5) / 4.;
      air = floor(air * 16. + .5) / 16.;
    }
    vec3 shade = mix(vec3(.004,.009,.021),vec3(.022,.053,.037),day);
    vec3 meadow = mix(vec3(.009,.021,.043),vec3(.149,.185,.075),day);
    float warmth = day * (1. - smoothstep(.035,.34,valleyLight.y));
    meadow *= vec3(1. + .91 * warmth,1.,1. - .32 * warmth);
    vec3 slope = mix(shade,meadow,lit);
    vec3 blue = mix(vec3(.012,.025,.059),vec3(.101,.185,.26),day);
    vec3 haze = mix(blue, horizon, .16 + .53 * mist + .16 * warmth);
    if (camposAnime > 0.) {
      float bands = .53 * smoothstep(.27,.38,lit) + .47 * smoothstep(.65,.76,lit);
      vec3 valley = mix(shade * vec3(.75,1.16,1.47),meadow * vec3(.96,1.22,1.05),bands);
      valley *= mix(inkFill * inkEnergy.y,inkKey,bands * sqrt(inkEnergy.x));
      slope = mix(slope,valley,camposAnime * .78);
      haze = mix(haze,blue,camposAnime * .41);
    }
    if (stageDensity >= 0.) air = stageDensity;
    return mix(slope,haze,air);
  }
`;

export const reliefProjection = (range: number) => `
  float layer = streetFar < 400. ? .024 : .5;
  gl_Position.z = gl_Position.w * (1. + layer / ${range.toFixed(1)}) - layer;
`;

export function reliefMaterial(range: number, stageOffset?: T.Vector3) {
  return new T.ShaderMaterial({
    // Earthworks cut the street ground below the natural relief; its underside fills that gap.
    side: T.DoubleSide,
    uniforms: {
      streetFar: stageOffset ? { value: 220 } : reliefView.streetFar,
      fields: { value: fieldMap() },
      horizon: stageOffset ? { value: new T.Color() } : reliefView.horizon,
      valleyLight,
      ...sceneInk,
      camposAnime: stageOffset ? { value: 1 } : camposAnime,
      ...(stageOffset ? { ...placeUniforms, stageOffset: { value: stageOffset }, stageDensity: { value: 0 }, canopy: canopyMap } : {}),
      pixelValley: pixelCoat
    },
    vertexShader: `
      uniform float streetFar;
      ${stageOffset ? 'uniform vec3 stageOffset; uniform vec2 placeLowland; varying vec2 cloudBank;' : ''}
      varying vec3 vSlope;
      varying vec3 vSite;
      varying float distanceM;
      void main() {
        vSlope = normal;
        vSite = position${stageOffset ? ' + stageOffset' : ''};
        vec3 point = position;
        ${stageOffset ? cloudSheet : ''}
        vec4 eye = modelViewMatrix * vec4(point,1.);
        distanceM = -eye.z;
        gl_Position = projectionMatrix * eye;
        // Project only the relief beyond the street camera's far plane.
        ${stageOffset ? '' : reliefProjection(range)}
      }
    `,
    fragmentShader: `
      uniform vec4 valleyLight;
      ${stageOffset ? 'uniform float stageDensity;' : ''}
      ${inkUniforms}
      uniform vec3 horizon;
      uniform sampler2D fields;
      uniform float camposAnime;
      uniform bool pixelValley;
      uniform float streetFar;
      varying vec3 vSlope;
      varying vec3 vSite;
      varying float distanceM;
      ${reliefPaint}
      ${stageOffset ? placeRelief : ''}
      void main() {
        ${stageOffset ? '' : `if (distanceM < min(streetFar, 310.) - ${HANDOFF_OVERLAP_M.toFixed(1)}) discard;`}
        gl_FragColor = vec4(reliefPaint(fields, pixelValley, horizon, vSlope, vSite, distanceM, ${stageOffset ? 'stageDensity' : '-1.'}),1.);
        ${stageOffset ? 'if (placeWeight > 0.) gl_FragColor.rgb = placeRelief(fields, horizon, normalize(vSlope), vSite, distanceM);' : ''}
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
}
