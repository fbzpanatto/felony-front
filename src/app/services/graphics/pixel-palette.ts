import { panelTag } from './pixel-coat';
import { SWATCH_COUNT } from './pixel-swatches';

export const pixelPalette = `
uniform sampler2D frame;
uniform sampler2D depthMap;
uniform vec2 grid;
uniform float night;
uniform float ditherStrength;
uniform float bodyInk;
uniform float sceneInk;
uniform float cameraNear;
uniform float cameraFar;
uniform bool ortho;
uniform mat4 projInverse;
uniform mat4 viewToWorld;
uniform vec2 worldShift;
uniform vec4 sunLight;
uniform vec3 sunStep;
uniform float clock;
uniform vec3 edge;
uniform vec3 swatch[${SWATCH_COUNT}];
uniform vec3 swatchLab[${SWATCH_COUNT}];

#include <packing>

float bayer(vec2 pixel) {
  const mat4 thresholds = mat4(
     0.,  8.,  2., 10.,
    12.,  4., 14.,  6.,
     3., 11.,  1.,  9.,
    15.,  7., 13.,  5.
  );
  ivec2 cell = ivec2(mod(pixel, 4.));
  return (thresholds[cell.y][cell.x] - 7.5) / 16.;
}

float viewDepth(ivec2 q) {
  float d = texelFetch(depthMap, q, 0).r;
  return -(ortho ? orthographicDepthToViewZ(d, cameraNear, cameraFar) : perspectiveDepthToViewZ(d, cameraNear, cameraFar));
}

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y);
}

vec3 toLab(vec3 c) {
  vec3 lin = mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c));
  vec3 lms = vec3(
    dot(lin, vec3(.4122214708, .5363325363, .0514459929)),
    dot(lin, vec3(.2119034982, .6806995451, .1073969566)),
    dot(lin, vec3(.0883024619, .2817188376, .6299787005)));
  lms = pow(max(lms, 0.), vec3(1. / 3.));
  return vec3(
    dot(lms, vec3(.2104542553, .793617785, -.0040720468)),
    dot(lms, vec3(1.9779984951, -2.428592205, .4505937099)),
    dot(lms, vec3(.0259040371, .7827717662, -.808675766)));
}

#include <tonemapping_pars_fragment>
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  gl_FragColor = texelFetch(frame, p, 0);
  const float tag = ${panelTag}.;
  float panel = gl_FragColor.a / tag;
  vec2 pixel = floor(gl_FragCoord.xy) - grid;
  float rawDepth = texelFetch(depthMap, p, 0).r;
  bool solid = rawDepth < 1.;
  float zC = viewDepth(p);
  float near = ortho ? 1. : solid ? 1. - smoothstep(140., 320., zC) : smoothstep(.2, .8, gl_FragColor.a);
  float order = bayer(pixel);
  float dither = order * near;
  float sunUp = smoothstep(-.03, .1, sunLight.y) * (1. - sunLight.w);
  if (solid) {
    vec2 uv = gl_FragCoord.xy / vec2(textureSize(depthMap, 0));
    vec4 view = projInverse * vec4(uv * 2. - 1., rawDepth * 2. - 1., 1.);
    vec3 world = (viewToWorld * vec4(view.xyz / view.w, 1.)).xyz + vec3(worldShift.x, 0., worldShift.y);
    vec2 drift = world.xz / 150. + clock * vec2(.015, .0065);
    float mass = .64 * noise(drift) + .36 * noise(drift * 2.3 + 7.1);
    float cloud = step(.6 + .05 * dither, mass);
    gl_FragColor.rgb *= 1. - .36 * cloud * smoothstep(.02, .16, sunLight.y) * (1. - sunLight.w);
  }

  gl_FragColor.rgb = ACESFilmicToneMapping(gl_FragColor.rgb);
  gl_FragColor = sRGBTransferOETF(gl_FragColor);
  vec3 c = gl_FragColor.rgb;
  float luma = dot(c, vec3(.2126, .7152, .0722));
  float chroma = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
  float soft = (1. - smoothstep(.16, .45, chroma)) *
               smoothstep(.035, .17, luma) * (1. - smoothstep(.72, .94, luma));
  if (panel > 1.5) soft *= .14;
  float strength = panel > .5 ? 1. : ditherStrength * (1. + min(0., gl_FragColor.a));
  const float steps = 17.;
  float band = floor(luma * steps + .5 + .68 * soft * dither * strength) / steps;
  float light = mix(luma, band, .82);
  float dusk = 4. * night * (1. - night);
  vec3 shade = mix(vec3(.04, .05, .131), vec3(.025, .027, .092), night);
  vec3 sun = mix(vec3(1., .94, .74), vec3(1., .82, .59), night);
  vec3 middle = mix(vec3(.475, .482, .53), vec3(.36, .46, .59), night);
  vec3 ramp = mix(shade, middle, min(1., light * 2.));
  ramp = mix(ramp, sun, max(0., light * 2. - 1.));
  ramp += vec3(.18, .045, -.09) * dusk * light;
  float sky = smoothstep(.02, .19, c.b - c.r);
  ramp += sky * light * vec3(-.155, .11, .215) * (1. - night);
  float pigment = smoothstep(.14, .52, chroma);
  vec3 ink = mix(ramp, vec3(light), .81 * pigment) + (c - luma) * 1.18;
  ink = mix(ink, c, .65 * smoothstep(.81, 1., luma));

  bool line = false;
  if (solid && !ortho) {
    float far = clamp((zC - 230.) / 480., 0., 3.);
    float layer = floor(far + .5 * dither + .25);
    vec3 haze = mix(vec3(.6, .7, .8), vec3(.1, .12, .24), night);
    haze = mix(haze, vec3(.72, .5, .55), dusk);
    ink = mix(ink, haze, .16 * layer);
  }
  if (solid && panel < .5) {
    float zL = viewDepth(p + ivec2(-1, 0));
    float zR = viewDepth(p + ivec2(1, 0));
    float zD = viewDepth(p + ivec2(0, -1));
    float zU = viewDepth(p + ivec2(0, 1));
    float threshold = edge.x + edge.y * zC + edge.z * zC * zC;
    float gap = max(zL + zR, zD + zU) - 2. * zC;
    if (gap > threshold) {
      line = true;
      float toward = viewDepth(p + ivec2(sunStep.xy)) - zC;
      float rim = toward > threshold ? sunUp * (.38 + .4 * (1. - smoothstep(.15, .6, sunLight.y))) : 0.;
      vec3 rimTint = vec3(1., .85, .55) * (.66 + .5 * dot(ink, vec3(.33)));
      vec3 outline = mix(ink, ink * vec3(.36, .33, .5), sceneInk);
      ink = rim > 0. ? mix(outline, mix(ink, rimTint, rim), sunStep.z) : outline;
    }
  }

  if (panel > .5) {
    vec4 left = texelFetch(frame, p + ivec2(-1, 0), 0);
    vec4 right = texelFetch(frame, p + ivec2(1, 0), 0);
    vec4 down = texelFetch(frame, p + ivec2(0, -1), 0);
    vec4 up = texelFetch(frame, p + ivec2(0, 1), 0);
    float edgeTag = min(min(left.a, right.a), min(down.a, up.a)) / tag;
    float carLine = edgeTag < .5 ? bodyInk : (panel > 1.5 && edgeTag < 1.5 ? .58 : 0.);
    vec3 peak = max(max(left.rgb, right.rgb), max(down.rgb, up.rgb));
    float lamp = smoothstep(.65, 1.75, max(peak.r, max(peak.g, peak.b)));
    ink = mix(ink, vec3(.025, .028, .08), carLine * (1. - lamp) * (1. - smoothstep(.54, .86, luma)));
    gl_FragColor.rgb = floor(clamp(ink, 0., 1.) * 63. + .5) / 63.;
    return;
  }

  vec3 lab = toLab(clamp(ink, 0., 1.));
  float best = 1e9, second = 1e9;
  int first = 0, next = 0;
  for (int i = 0; i < ${SWATCH_COUNT}; i++) {
    vec3 d = lab - swatchLab[i];
    float e = dot(d, d);
    if (e < best) { second = best; next = first; best = e; first = i; }
    else if (e < second) { second = e; next = i; }
  }
  float ratio = sqrt(best) / (sqrt(best) + sqrt(second) + 1e-5);
  bool plain = line || luma < .12 || near < order + .5;
  gl_FragColor.a = 1.;
  float cutoff = .3 + .2 * (order + .5);
  cutoff += (.5 - cutoff) * (1. - strength);
  gl_FragColor.rgb = !plain && ratio > cutoff ? swatch[next] : swatch[first];
}
`;
