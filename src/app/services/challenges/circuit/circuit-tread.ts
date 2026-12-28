import * as T from 'three';
import type { Vehicle } from '../../../models/vehicle';
import type { TyreContact } from '../tyre-contact';

const rubber = new WeakMap<T.BufferGeometry, T.BufferGeometry>();

function treadOf(wheel: T.BufferGeometry): T.BufferGeometry {
  const cached = rubber.get(wheel);
  if (cached) return cached;
  // Wheel kits spin around X and use unit radius in YZ. Keep the original shoulder profile.
  const vertices = wheel.getAttribute('position');
  const rim = (i: number) => vertices.getY(i) ** 2 + vertices.getZ(i) ** 2 < .8 ** 2;
  const index = wheel.index;
  const count = index?.count ?? vertices.count;
  const triangles: number[] = [];
  for (let i = 0; i < count; i += 3) {
    const a = index?.getX(i) ?? i, b = index?.getX(i+1) ?? i+1, c = index?.getX(i+2) ?? i+2;
    if (rim(a) && rim(b) && rim(c)) continue;
    triangles.push(a, b, c);
  }
  const tread = new T.BufferGeometry();
  tread.setAttribute('position', vertices);
  tread.setIndex(triangles);
  rubber.set(wheel, tread);
  return tread;
}

function layer(index: number, geometry: T.BufferGeometry) {
  const material = new T.ShaderMaterial({
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, depthWrite: false,
    uniforms: { dirt: { value: new T.Vector2() }, seed: { value: index * 13.7 } },
    vertexShader: `
      varying vec3 localPoint;
      void main() {
        localPoint = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      uniform vec2 dirt;
      uniform float seed;
      varying vec3 localPoint;
      float grain(vec2 p) {
        vec3 q = fract(vec3(p.xyx + seed) * vec3(.1031,.1030,.0973));
        q += dot(q,q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
      }
      void main() {
        float r = length(localPoint.yz);
        float side = smoothstep(.80,.98,r);
        float turn = atan(localPoint.z,localPoint.y)/6.2831853+.5;
        float x = localPoint.x + sign(localPoint.x)*(1.-r);
        vec2 cell = vec2(x*14., turn*48.);
        float clump = grain(floor(cell*.5));
        float crumb = grain(floor(cell*2.));
        float load = dirt.x * side;
        if (load < .01 || .62*clump + .38*crumb > .78*load) discard;
        float stripe = step(.13,fract(abs(x)*5.));
        float soil = smoothstep(.06,.67,dirt.y + .3*(clump-.5));
        vec3 dark = mix(vec3(.012,.048,.009), vec3(.053,.018,.008),soil);
        vec3 light = mix(vec3(.135,.33,.045), vec3(.34,.12,.036),soil);
        float fleck = .12 + .27*step(.45,crumb) + .61*step(.72,crumb);
        gl_FragColor = vec4(mix(dark,light,fleck*stripe),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = 'Interlagos · Tread';
  mesh.renderOrder = 2;
  return mesh;
}

export class CircuitTread {
  private readonly layers: ReturnType<typeof layer>[] = [];

  sample(): T.Mesh {
    return this.layers[0] ??= layer(0, treadOf(new T.PlaneGeometry()));
  }

  draw(car: Vehicle, contact: TyreContact): void {
    for (let i = 0; i < car.wheels.length; i++) {
      const wheel = car.wheels[i];
      const residue = contact.wheels[i]?.residue;
      const amount = residue ? residue.soil + residue.grass : 0;
      if (!amount || !residue) {
        this.layers[i]?.removeFromParent();
        continue;
      }
      const geometry = treadOf(wheel.geometry);
      const mesh = this.layers[i] ??= layer(i, geometry);
      mesh.geometry = geometry;
      mesh.material.uniforms['dirt'].value.set(amount, residue.soil / amount);
      if (mesh.parent !== wheel) wheel.add(mesh);
    }
  }

  reset(): void {
    for (const mesh of this.layers) mesh?.removeFromParent();
  }
}
