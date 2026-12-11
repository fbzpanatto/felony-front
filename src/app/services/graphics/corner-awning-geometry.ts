import * as THREE from 'three';

export function ensureIndexed(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  if (geo.index) return geo;
  const count = geo.attributes['position'].count;
  const indices = count > 65535 ? new Uint32Array(count) : new Uint16Array(count);
  for (let i = 0; i < count; i++) indices[i] = i;
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  return geo;
}

export class CornerAwningGeometry {
  private readonly cornerSlabs = new Map<string, THREE.BufferGeometry>();
  private readonly cornerCurbs = new Map<string, THREE.BufferGeometry>();
  private readonly awningGeos = new Map<string, THREE.BufferGeometry>();

  cornerSlab(sx: number, sy: number, sz: number, cx: number, cz: number, r: number): THREE.BufferGeometry {
    const key = [sx, sy, sz, cx, cz, r].map((n) => n.toFixed(3)).join('|');
    const hit = this.cornerSlabs.get(key);
    if (hit) return hit;
    const hx = sx / 2, hz = sz / 2;
    const rr = Math.min(r, sx, sz);
    const corners: ReadonlyArray<readonly [number, number]> = [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]];
    const kx = cx * hx, kz = cz * hz;
    const ccx = kx - cx * rr, ccz = kz - cz * rr;
    const pts: [number, number][] = [];
    const push = (x: number, z: number): void => {
      const last = pts[pts.length - 1];
      if (last && Math.abs(last[0] - x) < 1e-6 && Math.abs(last[1] - z) < 1e-6) return;
      pts.push([x, z]);
    };
    for (let i = 0; i < 4; i++) {
      const [px, pz] = corners[i];
      if (px !== kx || pz !== kz) { push(px, pz); continue; }
      const [ax, az] = corners[(i + 3) % 4];
      const [bx, bz] = corners[(i + 1) % 4];
      const la = Math.hypot(ax - px, az - pz), lb = Math.hypot(bx - px, bz - pz);
      const a0 = Math.atan2(pz + (az - pz) / la * rr - ccz, px + (ax - px) / la * rr - ccx);
      const a1 = Math.atan2(pz + (bz - pz) / lb * rr - ccz, px + (bx - px) / lb * rr - ccx);
      let da = a1 - a0;
      if (da > Math.PI) da -= Math.PI * 2;
      if (da < -Math.PI) da += Math.PI * 2;
      const n = 16;
      for (let k = 0; k <= n; k++) {
        const a = a0 + da * (k / n);
        push(ccx + Math.cos(a) * rr, ccz + Math.sin(a) * rr);
      }
    }
    const first = pts[0], last = pts[pts.length - 1];
    if (Math.abs(first[0] - last[0]) < 1e-6 && Math.abs(first[1] - last[1]) < 1e-6) pts.pop();
    const shape = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: sy, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, -sy / 2, 0);
    const pos = geo.attributes['position'];
    const uv = geo.attributes['uv'];
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, (pos.getX(i) + hx) / sx, (hz - pos.getZ(i)) / sz);
    }
    uv.needsUpdate = true;
    ensureIndexed(geo);
    this.cornerSlabs.set(key, geo);
    return geo;
  }

  cornerCurbArc(rOut: number, cT: number, cH: number): THREE.BufferGeometry {
    const key = [rOut, cT, cH].map((n) => n.toFixed(3)).join('|');
    const hit = this.cornerCurbs.get(key);
    if (hit) return hit;
    const rIn = Math.max(0.01, rOut - cT);
    const sCurb = new THREE.Shape();
    sCurb.moveTo(-rIn, 0);
    sCurb.lineTo(-rOut, 0);
    sCurb.absarc(0, 0, rOut, Math.PI, Math.PI / 2, true);
    sCurb.lineTo(0, rIn);
    sCurb.absarc(0, 0, rIn, Math.PI / 2, Math.PI, false);
    sCurb.closePath();
    const geo = new THREE.ExtrudeGeometry(sCurb, { depth: cH, bevelEnabled: false, curveSegments: 16 });
    geo.rotateX(-Math.PI / 2);
    geo.computeVertexNormals();
    ensureIndexed(geo);
    this.cornerCurbs.set(key, geo);
    return geo;
  }

  awningGeometry(type: 'cantilever' | 'vault' | 'classic', width: number, depth: number = 1.8): THREE.BufferGeometry {
    const w = Math.round(width * 20) / 20;
    const d = Math.round(depth * 20) / 20;
    const key = `${type}|${w.toFixed(2)}|${d.toFixed(2)}`;
    const hit = this.awningGeos.get(key);
    if (hit) return hit;

    let geo: THREE.BufferGeometry;
    if (type === 'vault') {
      geo = buildVaultAwningGeo(w, d);
    } else if (type === 'classic') {
      geo = buildClassicAwningGeo(w, d);
    } else {
      geo = buildCantileverAwningGeo(w, d);
    }

    ensureIndexed(geo);
    this.awningGeos.set(key, geo);
    return geo;
  }

  awningBracketGeometry(depth: number = 0.70, height: number = 0.50, thickness: number = 0.06): THREE.BufferGeometry {
    const key = `brk|${depth.toFixed(2)}|${height.toFixed(2)}|${thickness.toFixed(2)}`;
    const hit = this.awningGeos.get(key);
    if (hit) return hit;

    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(depth, 0);
    shape.lineTo(depth, -0.05);
    shape.quadraticCurveTo(depth * 0.20, -height * 0.20, 0.05, -height);
    shape.lineTo(0, -height);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: thickness,
      bevelEnabled: false,
      curveSegments: 3,
    });
    geo.rotateY(-Math.PI / 2);
    geo.translate(thickness / 2, 0, 0);
    geo.computeVertexNormals();
    ensureIndexed(geo);
    this.awningGeos.set(key, geo);
    return geo;
  }
}

export function buildCantileverAwningGeo(width: number, depth: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.30);
  shape.lineTo(0.06, 0.34);
  shape.lineTo(depth * 0.70, 0.28);
  shape.quadraticCurveTo(depth - 0.05, 0.26, depth, 0.14);
  shape.absarc(depth - 0.07, 0.07, 0.07, 0, -Math.PI / 2, true);
  shape.lineTo(depth - 0.12, -0.04);
  shape.lineTo(depth - 0.18, -0.04);
  shape.lineTo(depth - 0.18, 0.05);
  shape.lineTo(0.06, 0.05);
  shape.lineTo(0.06, 0.00);
  shape.lineTo(0, 0.00);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 1,
    curveSegments: 4,
  });
  geo.rotateY(-Math.PI / 2);
  geo.translate(width / 2, 0, 0);
  geo.computeVertexNormals();
  return geo;
}

export function buildVaultAwningGeo(width: number, depth: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const hw = width / 2;
  const archH = 0.38;

  shape.moveTo(-hw, 0.02);
  shape.quadraticCurveTo(-hw * 0.45, archH, 0, archH);
  shape.quadraticCurveTo(hw * 0.45, archH, hw, 0.02);
  shape.lineTo(hw, -0.08);
  shape.lineTo(hw - 0.08, -0.08);
  shape.quadraticCurveTo(hw * 0.45, archH - 0.07, 0, archH - 0.07);
  shape.quadraticCurveTo(-hw * 0.45, archH - 0.07, -hw + 0.08, -0.08);
  shape.lineTo(-hw, -0.08);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 1,
    curveSegments: 4,
  });
  geo.computeVertexNormals();
  return geo;
}

export function buildClassicAwningGeo(width: number, depth: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.36);
  shape.lineTo(0.20, 0.36);
  shape.bezierCurveTo(depth * 0.45, 0.36, depth * 0.70, 0.16, depth - 0.04, 0.14);
  shape.absarc(depth - 0.08, 0.06, 0.08, 0, -Math.PI / 2, true);
  shape.lineTo(depth - 0.08, -0.10);
  shape.lineTo(depth - 0.14, -0.10);
  shape.bezierCurveTo(depth * 0.65, 0.08, depth * 0.35, 0.28, 0.06, 0.28);
  shape.lineTo(0.06, 0.00);
  shape.lineTo(0, 0.00);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 1,
    curveSegments: 4,
  });
  geo.rotateY(-Math.PI / 2);
  geo.translate(width / 2, 0, 0);
  geo.computeVertexNormals();
  return geo;
}
