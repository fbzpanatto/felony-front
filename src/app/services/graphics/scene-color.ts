import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

export function sceneOutput(): OutputPass {
  const pass = new OutputPass();
  pass.uniforms['daylight'] = { value: 1 };
  const transfer = 'gl_FragColor = sRGBTransferOETF( gl_FragColor );';
  pass.material.fragmentShader = pass.material.fragmentShader
    .replace('void main()', 'uniform float daylight;\nvoid main()')
    .replace(transfer, `${transfer}
      vec3 rgb = gl_FragColor.rgb;
      float luma = dot(rgb, vec3(.2126, .7152, .0722));
      float night = 1. - daylight;
      float peak = max(max(rgb.r, rgb.g), rgb.b);
      float weight = smoothstep(.025, .20, luma) * (1. - night * smoothstep(.58, .96, peak));
      float light = smoothstep(.18, .78, luma);
      float cool = smoothstep(.0, .22, rgb.b - rgb.r);
      vec3 base = mix(rgb, vec3(luma), .215 - .17 * cool + night * (.04 + .20 * cool - .19 * light));
      float contrast = (luma - .53 + .275 * night) * (1. - luma);
      vec3 balance = mix(vec3(-.067, .014, .116), vec3(.065, .014, -.058), light);
      vec3 moon = mix(vec3(-.145, .045, .20), vec3(.19, .065, -.11), light);
      vec3 tint = mix(balance - cool * vec3(.34, .20, .035), moon, night);
      tint += (night * daylight) * light * vec3(.46, .09, -.34);
      vec3 graded = base * (1. + .86 * contrast + tint * (1. - luma));
      gl_FragColor.rgb = mix(rgb, graded, weight);
    `);
  return pass;
}
