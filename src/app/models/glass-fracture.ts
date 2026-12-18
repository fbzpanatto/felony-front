import { CanvasTexture, Matrix4, Mesh, MeshStandardMaterial, Vector4 } from 'three';

let fracture: CanvasTexture | undefined;

function crackMap(): CanvasTexture {
  if (fracture) return fracture;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.translate(256, 256);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  let seed = 4813;
  const random = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296;
  const rays = Array.from({ length: 23 }, (_, i) => {
    const angle = (i + random() * .75) * Math.PI * 2 / 23;
    const length = 80 + random() * 175;
    const points: [number, number][] = [[0, 0]];
    for (let r = 4; r < length; r += 5 + random() * 14) {
      const a = angle + (random() - .5) * .08;
      points.push([r * Math.cos(a), r * Math.sin(a)]);
    }
    return points;
  });
  ctx.strokeStyle = '#0000ff';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  let previous: [number, number][] = [];
  for (let row = -22; row <= 22; row++) {
    const current: [number, number][] = [];
    for (let col = -22; col <= 22; col++) {
      const x = col * 12 + random() * 9, y = row * 12 + random() * 9;
      if (current.length) {
        ctx.moveTo(...current[current.length - 1]);
        ctx.lineTo(x, y);
      }
      if (previous.length) {
        ctx.moveTo(...previous[current.length]);
        ctx.lineTo(x, y);
      }
      current.push([x, y]);
    }
    previous = current;
  }
  ctx.stroke();
  for (const [i, points] of rays.entries()) {
    const next = rays[(i + 1) % rays.length];
    ctx.strokeStyle = '#ff0000';
    ctx.lineWidth = .8 + random() * 1.25;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    for (const [x, y] of points) ctx.lineTo(x, y);
    ctx.stroke();
    ctx.strokeStyle = '#00ff00';
    for (let j = 1; j < Math.min(next.length, points.length); j++) {
      if (j > 3 && random() < .45) continue;
      const [x, y] = points[j], [u, v] = next[j];
      ctx.lineWidth = .65 + random();
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo((x + u) / 2 + random() * 7 - 4, (y + v) / 2 + random() * 7 - 4);
      ctx.lineTo(u, v);
      ctx.stroke();
    }
  }
  fracture = new CanvasTexture(canvas);
  return fracture;
}

const cracks = `
  float broken = 0.;
  vec3 paneNormal = abs(cross(dFdx(glassPoint), dFdy(glassPoint)));
  bool sideFace = paneNormal.x > paneNormal.z;
  for (int i = 0; i < 4; i++) {
    vec4 pane = paneHits[i];
    float severity = abs(pane.w);
    if (severity <= 0.) continue;
    vec3 d = glassPoint - pane.xyz;
    bool side = pane.w < 0.;
    if (sideFace != side) continue;
    if (side ? abs(d.x) > .23 : abs(d.z) > .58) continue;
    vec2 plane = side ? vec2(d.z, d.y) : vec2(d.x, .56*d.y - sign(pane.z)*.84*d.z);
    vec2 uv = plane / (.4 + 1.22 * severity);
    float radius = length(uv);
    if (radius >= .5) continue;
    vec4 web = texture2D(fracture, uv + .5);
    float fragments = web.b * smoothstep(.72,1.,severity) * (side || pane.z < 0. ? .83 : .17);
    float lines = (web.r + web.g * smoothstep(.1,.78,severity) + fragments) * web.a;
    float core = 1. - smoothstep(.006, .042, radius);
    float frost = (1. - smoothstep(.03,.41,radius)) * smoothstep(.5,1.,severity);
    broken = max(broken, clamp(core + 1.6*lines + .28*frost, 0., 1.) * (1.-smoothstep(.35,.5,radius)));
  }
  outgoingLight = mix(outgoingLight, vec3(.74,.82,.85), broken*.87);
`;

export function fractureGlass(glass: Mesh, rootInverse: Matrix4, hits: Vector4[]): (() => void) | undefined {
  const original = glass.material;
  if (!(original instanceof MeshStandardMaterial)) return;
  const cracked = original.clone();
  glass.matrixWorldNeedsUpdate = true;
  glass.updateWorldMatrix(true, false);
  const local = new Matrix4().multiplyMatrices(rootInverse, glass.matrixWorld);
  cracked.customProgramCacheKey = () => original.customProgramCacheKey() + ':fracture';
  cracked.onBeforeCompile = (shader, renderer) => {
    original.onBeforeCompile.call(cracked, shader, renderer);
    shader.uniforms['paneHits'] = { value: hits };
    shader.uniforms['fracture'] = { value: crackMap() };
    shader.uniforms['glassTransform'] = { value: local };
    shader.vertexShader = 'uniform mat4 glassTransform; varying vec3 glassPoint;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nglassPoint = (glassTransform * vec4(position,1.)).xyz;');
    shader.fragmentShader = 'uniform sampler2D fracture; uniform vec4 paneHits[4]; varying vec3 glassPoint;\n' +
      shader.fragmentShader.replace('#include <opaque_fragment>', cracks + '\n#include <opaque_fragment>');
  };
  glass.material = cracked;
  return () => {
    if (glass.material === cracked) glass.material = original;
    cracked.dispose();
  };
}
