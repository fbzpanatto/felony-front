import { panelTag } from './pixel-coat';

export const pixelPalette = `
uniform sampler2D frame;
uniform vec2 grid;
uniform float night;
uniform float bodyInk;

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

#include <tonemapping_pars_fragment>
void main() {
  gl_FragColor = texelFetch(frame, ivec2(gl_FragCoord.xy), 0);
  const float tag = ${panelTag}.;
  float panel = gl_FragColor.a / tag;
  gl_FragColor.rgb = ACESFilmicToneMapping(gl_FragColor.rgb);
  gl_FragColor = sRGBTransferOETF(gl_FragColor);
  vec3 c = gl_FragColor.rgb;
  float luma = dot(c, vec3(.2126, .7152, .0722));
  float chroma = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
  float soft = (1. - smoothstep(.16, .45, chroma)) *
               smoothstep(.035, .17, luma) * (1. - smoothstep(.72, .94, luma));
  if (panel > 1.5) soft *= .14;
  vec2 pixel = floor(gl_FragCoord.xy) - grid;
  const float steps = 17.;
  float band = floor(luma * steps + .5 + .68 * soft * bayer(pixel)) / steps;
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
  if (panel > .5) {
    ivec2 p = ivec2(gl_FragCoord.xy);
    vec4 left = texelFetch(frame, p + ivec2(-1, 0), 0);
    vec4 right = texelFetch(frame, p + ivec2(1, 0), 0);
    vec4 down = texelFetch(frame, p + ivec2(0, -1), 0);
    vec4 up = texelFetch(frame, p + ivec2(0, 1), 0);
    float edge = min(min(left.a, right.a), min(down.a, up.a)) / tag;
    float line = edge < .5 ? bodyInk : (panel > 1.5 && edge < 1.5 ? .58 : 0.);
    vec3 peak = max(max(left.rgb, right.rgb), max(down.rgb, up.rgb));
    float lamp = smoothstep(.65, 1.75, max(peak.r, max(peak.g, peak.b)));
    ink = mix(ink, vec3(.025, .028, .08), line * (1. - lamp) * (1. - smoothstep(.54, .86, luma)));
  }
  gl_FragColor.rgb = floor(clamp(ink, 0., 1.) * 63. + .5) / 63.;
}
`;
