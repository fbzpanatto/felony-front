import * as THREE from 'three';

/** Left lid outline (+X) in model units as (x, z), +z the nose: rear-inner, rear-outer, front-outer, front-inner. Mirrored for the right lid. */
export type PopupOutline = readonly (readonly [number, number])[];

export interface PopupLid {
  hinge: THREE.Vector3;
  axis: THREE.Vector3;
  lid: THREE.BufferGeometry;
  recess: THREE.BufferGeometry;
  pod: THREE.BufferGeometry;
  lens: THREE.BufferGeometry;
}

const GRID = 6;
const OPEN_ANGLE = THREE.MathUtils.degToRad(38);
const OPEN_SPEED = 2.4;
const LENS_INSET = 0.18;
const POD_BLACK = new THREE.MeshStandardMaterial({ color: 0x121315, roughness: 0.7, side: THREE.DoubleSide });
const RECESS = new THREE.MeshStandardMaterial({ color: 0x0b0c0d, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
const lidMaterials = new WeakMap<THREE.Material, THREE.Material>();
const distantLensMaterials = new WeakMap<THREE.MeshStandardMaterial, THREE.MeshStandardMaterial>();

function distantLensMaterial(head: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const cached = distantLensMaterials.get(head);
  if (cached) return cached;
  const material = head.clone();
  material.onBeforeRender = () => {
    material.emissive.copy(head.emissive);
    material.emissiveIntensity = head.emissiveIntensity;
  };
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 1.0 + 0.65 * smoothstep(24.0, 42.0, vViewPosition.z);');
  };
  distantLensMaterials.set(head, material);
  return material;
}

function lidMaterial(src: THREE.Material): THREE.Material {
  let m = lidMaterials.get(src);
  if (!m) {
    m = src.clone();
    // Raised lids can span separate UV islands on the body atlas.
    const color = src.userData['popupLidColor'];
    if (m instanceof THREE.MeshStandardMaterial && typeof color === 'string') {
      m.map = null;
      m.color.set(color);
    }
    m.onBeforeCompile = src.onBeforeCompile;
    m.customProgramCacheKey = src.customProgramCacheKey;
    Object.assign(m, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    lidMaterials.set(src, m);
  }
  return m;
}

function quadGrid(points: THREE.Vector3[], uvs: THREE.Vector2[] | null): THREE.BufferGeometry {
  const index: number[] = [];
  for (let i = 0; i < GRID; i++) {
    for (let j = 0; j < GRID; j++) {
      const a = i * (GRID + 1) + j;
      const b = a + GRID + 1;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geo = new THREE.BufferGeometry().setFromPoints(points);
  if (uvs) geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs.flatMap(u => [u.x, u.y]), 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const n = geo.getAttribute('normal');
  if (n.count && n.getY(0) < 0) geo.setIndex(index.map((_, k) => index[k - (k % 3) + [0, 2, 1][k % 3]]));
  geo.computeVertexNormals();
  return geo;
}

// The hood is sampled under the outline, so the lid is a textured copy of the hood and the body mesh stays whole.
function buildLid(body: THREE.Mesh, outline: PopupOutline, side: 1 | -1): PopupLid {
  const [ri, ro, fo, fi] = outline.map(([x, z]) => new THREE.Vector2(x * side, z));
  const ray = new THREE.Raycaster();
  const toLocal = body.matrixWorld.clone().invert();
  const pts: THREE.Vector3[] = [];
  const uvs: THREE.Vector2[] = [];
  for (let i = 0; i <= GRID; i++) {
    for (let j = 0; j <= GRID; j++) {
      const u = j / GRID;
      const rear = ri.clone().lerp(ro, u);
      const front = fi.clone().lerp(fo, u);
      const p = rear.lerp(front, i / GRID);
      const origin = new THREE.Vector3(p.x, 10, p.y).applyMatrix4(body.matrixWorld);
      ray.set(origin, new THREE.Vector3(0, -1, 0).transformDirection(body.matrixWorld));
      const hit = ray.intersectObject(body, false)[0];
      if (!hit?.uv) throw new Error(`glb popups: no hood under (${p.x.toFixed(3)}, ${p.y.toFixed(3)})`);
      pts.push(hit.point.clone().applyMatrix4(toLocal));
      uvs.push(hit.uv.clone());
    }
  }
  const at = (i: number, j: number): THREE.Vector3 => pts[i * (GRID + 1) + j];
  const hinge = at(0, 0).clone().add(at(0, GRID)).multiplyScalar(0.5);
  const axis = at(0, GRID).clone().sub(at(0, 0)).normalize();
  if (axis.x > 0) axis.negate();
  const rel = pts.map(p => p.clone().sub(hinge));
  const lid = quadGrid(rel, uvs);
  const recess = quadGrid(rel, null);

  // Open, the lens hangs straight down from the raised front edge to the hood: built in the closed frame by undoing the turn.
  const open = new THREE.Quaternion().setFromAxisAngle(axis, OPEN_ANGLE);
  const undo = open.clone().invert();
  const fIn = rel[GRID * (GRID + 1)];
  const fOut = rel[GRID * (GRID + 1) + GRID];
  const drop = (f: THREE.Vector3): THREE.Vector3 => {
    const raised = f.clone().applyQuaternion(open);
    const h = (raised.y - f.y) * 1.08;
    return f.clone().add(new THREE.Vector3(0, -h, 0).applyQuaternion(undo));
  };
  const bIn = drop(fIn);
  const bOut = drop(fOut);
  const rIn = rel[0];
  const rOut = rel[GRID];
  const pod = new THREE.BufferGeometry().setFromPoints([fIn, bIn, fOut, fOut, bIn, bOut, rIn, bIn, fIn, rOut, fOut, bOut]);
  pod.computeVertexNormals();
  const out = fOut.clone().sub(fIn).cross(bIn.clone().sub(fIn)).normalize();
  if (out.clone().applyQuaternion(open).z < 0) out.negate();
  const face = [fIn, fOut, bOut, bIn];
  const mid = face.reduce((m, p) => m.add(p), new THREE.Vector3()).multiplyScalar(0.25);
  const [a, b, c, d] = face.map(p => p.clone().lerp(mid, LENS_INSET).addScaledVector(out, 0.0006));
  const facing = b.clone().sub(a).cross(c.clone().sub(a)).dot(out) > 0;
  const lens = new THREE.BufferGeometry().setFromPoints(facing ? [a, b, c, a, c, d] : [a, c, b, a, d, c]);
  lens.computeVertexNormals();
  return { hinge, axis, lid, recess, pod, lens };
}

export function buildPopups(body: THREE.Mesh, outline: PopupOutline): PopupLid[] {
  return [buildLid(body, outline, 1), buildLid(body, outline, -1)];
}

// Lids follow the game's head lamp material: lit means up. One clock per pivot, so shadow passes don't double the step.
export function attachPopups(body: THREE.Mesh, lids: PopupLid[], headLamp: THREE.Mesh, distantHead = false): () => void {
  const head = headLamp.material as THREE.MeshStandardMaterial;
  const lensMaterial = distantHead ? distantLensMaterial(head) : head;
  const paint = (): THREE.Material => lidMaterial(Array.isArray(body.material) ? body.material[0] : body.material);
  const meshes = lids.map(l => {
    const pivot = new THREE.Group();
    pivot.position.copy(l.hinge);
    const recess = new THREE.Mesh(l.recess, RECESS);
    recess.position.copy(l.hinge);
    const lid = new THREE.Mesh(l.lid, paint());
    lid.name = 'glb_popup_lid';
    const pod = new THREE.Mesh(l.pod, POD_BLACK);
    const lens = new THREE.Mesh(l.lens, lensMaterial);
    if (distantHead) {
      if (!l.lens.boundingBox) l.lens.computeBoundingBox();
      const center = l.lens.boundingBox!.getCenter(new THREE.Vector3());
      const view = new THREE.Vector3();
      lens.onBeforeRender = (_renderer, _scene, camera) => {
        view.setFromMatrixPosition(pivot.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
        const far = THREE.MathUtils.smoothstep(-view.z, 24, 42);
        const grow = 0.18 * far;
        lens.scale.setScalar(1 + grow);
        lens.position.copy(center).multiplyScalar(-grow);
        lens.updateMatrixWorld();
      };
    }
    pivot.add(lid, pod, lens);
    body.add(pivot, recess);
    const target = (): number => (head.emissiveIntensity > 0 ? OPEN_ANGLE : 0);
    let angle = target();
    let last = 0;
    // Closed, the hood's own painted lid shows; the copy only appears once it moves. The pod stays drawn (under the hood) to drive the clock.
    const pose = (): void => {
      pivot.quaternion.setFromAxisAngle(l.axis, angle);
      recess.visible = lid.visible = angle > 0.01;
    };
    pose();
    pod.onBeforeRender = () => {
      const now = performance.now() / 1000;
      const dt = last ? Math.min(now - last, 0.1) : 0;
      last = now;
      const goal = target();
      angle = goal > angle ? Math.min(goal, angle + OPEN_SPEED * dt) : Math.max(goal, angle - OPEN_SPEED * dt);
      pose();
    };
    return lid;
  });
  return () => {
    const material = paint();
    for (const lid of meshes) lid.material = material;
  };
}
