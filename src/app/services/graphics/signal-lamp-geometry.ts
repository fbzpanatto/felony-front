import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import { DRIVE_SIDE } from '../../models/road-profile';
import { ensureIndexed } from './corner-awning-geometry';

export const CROSSWALK = { from: 0.6, to: 3.4 } as const;

export const STOP_BAR = { from: 3.6, to: 4.1 } as const;

export const SIGNAL = { headY: 6.9, poleSet: 2.3, headLat: CONFIG.LANE, lampDy: 1.0, lensZ: 0.29 } as const;

export const SIGNAL_ARM: number = CONFIG.ROAD_W / 2 + SIGNAL.poleSet - SIGNAL.headLat;

export const POLE_BASE = { rTop: 0.22, rBot: 0.3, h: 0.9, segments: 10 } as const;

export const STREET_LAMP = { reach: 2.085, headY: 6.38 } as const;

export function buildSignalPole(): THREE.BufferGeometry {
  const S = SIGNAL;
  const arm = SIGNAL_ARM, pole = -DRIVE_SIDE * arm;
  const ground = -S.headY;
  const armY = 1.9;
  const steel = new THREE.Color(0x8d939c), body = new THREE.Color(0x1b1e24), stripe = new THREE.Color(0xd9b43a);
  const parts: { geo: THREE.BufferGeometry; color: THREE.Color }[] = [];
  const add = (geo: THREE.BufferGeometry, color: THREE.Color): void => { parts.push({ geo, color }); };
  const at = (geo: THREE.BufferGeometry, x: number, y: number, z: number): THREE.BufferGeometry => geo.translate(x, y, z);

  const poleTop = armY + 0.35;
  add(at(new THREE.CylinderGeometry(0.11, 0.14, poleTop - ground, 10), pole, (poleTop + ground) / 2, 0), steel);
  add(at(new THREE.CylinderGeometry(
    POLE_BASE.rTop,
    POLE_BASE.rBot,
    POLE_BASE.h,
    POLE_BASE.segments,
  ), pole, ground + POLE_BASE.h / 2, 0), steel);
  add(at(new THREE.SphereGeometry(0.14, 10, 6), pole, poleTop, 0), steel);
  const armGeo = new THREE.CylinderGeometry(0.1, 0.075, arm + 0.3, 8);
  armGeo.rotateZ(Math.PI / 2);
  add(at(armGeo, -DRIVE_SIDE * (arm / 2 - 0.15), armY, 0), steel);
  const from = new THREE.Vector3(pole, armY - 1.4, 0), to = new THREE.Vector3(-DRIVE_SIDE * (arm - 2.4), armY, 0);
  const len = from.distanceTo(to);
  const brace = new THREE.CylinderGeometry(0.05, 0.05, len, 6);
  brace.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize()));
  add(at(brace, (from.x + to.x) / 2, (from.y + to.y) / 2, 0), steel);
  add(at(new THREE.BoxGeometry(0.14, armY - 1.6, 0.14), 0, (armY + 1.6) / 2, 0), steel);

  add(new THREE.BoxGeometry(0.95, 3.2, 0.55), body);
  add(at(new THREE.BoxGeometry(1.5, 3.7, 0.06), 0, 0, -0.3), body);
  add(at(new THREE.BoxGeometry(1.5, 0.07, 0.02), 0, 1.815, -0.26), stripe);
  add(at(new THREE.BoxGeometry(1.5, 0.07, 0.02), 0, -1.815, -0.26), stripe);
  add(at(new THREE.BoxGeometry(0.07, 3.7, 0.02), 0.715, 0, -0.26), stripe);
  add(at(new THREE.BoxGeometry(0.07, 3.7, 0.02), -0.715, 0, -0.26), stripe);
  for (let k = 0; k < 3; k++) {
    const y = S.lampDy - k * S.lampDy;
    add(at(new THREE.CylinderGeometry(0.34, 0.34, 0.06, 16).rotateX(Math.PI / 2), 0, y, 0.28), body);
    const hood = new THREE.CylinderGeometry(0.36, 0.36, 0.42, 12, 1, true, Math.PI / 2, Math.PI);
    hood.rotateX(Math.PI / 2);
    add(at(twoSided(hood), 0, y + 0.02, 0.485), body);
  }

  let total = 0;
  const flat = parts.map(({ geo, color }) => {
    const f = geo.index ? geo.toNonIndexed() : geo;
    total += f.attributes['position'].count;
    return { f, color };
  });
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), col = new Float32Array(total * 3), uv = new Float32Array(total * 2);
  let o = 0;
  for (const { f, color } of flat) {
    const p = f.attributes['position'], n = f.attributes['normal'], t = f.attributes['uv'];
    for (let i = 0; i < p.count; i++, o++) {
      pos[o * 3] = p.getX(i); pos[o * 3 + 1] = p.getY(i); pos[o * 3 + 2] = p.getZ(i);
      if (t) { uv[o * 2] = t.getX(i); uv[o * 2 + 1] = t.getY(i); }
      nor[o * 3] = n.getX(i); nor[o * 3 + 1] = n.getY(i); nor[o * 3 + 2] = n.getZ(i);
      col[o * 3] = color.r; col[o * 3 + 1] = color.g; col[o * 3 + 2] = color.b;
    }
  }
  for (const { geo } of parts) geo.dispose();
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.computeBoundingSphere();
  return out;
}

export function twoSided(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const f = geo.index ? geo.toNonIndexed() : geo;
  const p = f.attributes['position'], n = f.attributes['normal'], u = f.attributes['uv'];
  const count = p.count;
  const pos = new Float32Array(count * 6), nor = new Float32Array(count * 6), uv = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    pos.set([p.getX(i), p.getY(i), p.getZ(i)], i * 3);
    nor.set([n.getX(i), n.getY(i), n.getZ(i)], i * 3);
    uv.set([u.getX(i), u.getY(i)], i * 2);
  }
  for (let t = 0; t < count; t += 3) {
    for (let k = 0; k < 3; k++) {
      const src = t + (k === 0 ? 0 : 3 - k);
      const dst = count + t + k;
      pos.set([p.getX(src), p.getY(src), p.getZ(src)], dst * 3);
      nor.set([-n.getX(src), -n.getY(src), -n.getZ(src)], dst * 3);
      uv.set([u.getX(src), u.getY(src)], dst * 2);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.dispose();
  return out;
}

export function mergeSimpleGeos(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let total = 0;
  const flat = geos.map(geo => {
    const f = geo.index ? geo.toNonIndexed() : geo;
    total += f.attributes['position'].count;
    return f;
  });
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2);
  let o = 0;
  for (const f of flat) {
    const p = f.attributes['position'], n = f.attributes['normal'], t = f.attributes['uv'];
    for (let i = 0; i < p.count; i++, o++) {
      pos[o * 3] = p.getX(i); pos[o * 3 + 1] = p.getY(i); pos[o * 3 + 2] = p.getZ(i);
      if (t) { uv[o * 2] = t.getX(i); uv[o * 2 + 1] = t.getY(i); }
      if (n) { nor[o * 3] = n.getX(i); nor[o * 3 + 1] = n.getY(i); nor[o * 3 + 2] = n.getZ(i); }
    }
  }
  for (const g of geos) g.dispose();
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  ensureIndexed(out);
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

export function getLampArmCurve(): THREE.CubicBezierCurve3 {
  return new THREE.CubicBezierCurve3(
    new THREE.Vector3(0, 5.5, 0),
    new THREE.Vector3(0, 6.6, 0),
    new THREE.Vector3(-0.8, 6.70, 0),
    new THREE.Vector3(-1.85, 6.45, 0)
  );
}

export function buildLampPost(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const at = (geo: THREE.BufferGeometry, x: number, y: number, z: number): THREE.BufferGeometry => geo.translate(x, y, z);

  // 1. Base pedestal on sidewalk
  parts.push(at(new THREE.CylinderGeometry(0.24, 0.28, 0.20, 8, 1, true), 0, 0.10, 0));
  parts.push(at(new THREE.CylinderGeometry(0.14, 0.24, 0.45, 8, 1, true), 0, 0.425, 0));
  parts.push(at(new THREE.CylinderGeometry(0.155, 0.155, 0.05, 8, 1, true), 0, 0.675, 0));

  // 2. Tapered vertical mast
  parts.push(at(new THREE.CylinderGeometry(0.08, 0.14, 4.90, 8, 1, true), 0, 3.125, 0));
  parts.push(at(new THREE.CylinderGeometry(0.065, 0.085, 0.12, 8, 1, true), 0, 5.56, 0));

  // 3. Curved mast arm (Bezier curve)
  const armCurve = getLampArmCurve();
  parts.push(new THREE.TubeGeometry(armCurve, 6, 0.052, 6, false));

  // 4. Sleeve collar at arm tip
  const endPoint = armCurve.getPoint(1);
  const tangent = armCurve.getTangent(1).normalize();
  const sleeve = new THREE.CylinderGeometry(0.065, 0.065, 0.14, 6, 1, true);
  sleeve.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), tangent));
  parts.push(at(sleeve, endPoint.x, endPoint.y, endPoint.z));

  return mergeSimpleGeos(parts);
}

export function buildLampHead(): THREE.BufferGeometry {
  const armCurve = getLampArmCurve();
  const endPoint = armCurve.getPoint(1);
  const tangent = armCurve.getTangent(1).normalize();
  const tiltAngle = Math.atan2(tangent.y, tangent.x) + Math.PI;

  const headShape = new THREE.Shape();
  const rearX = 0.08, frontX = -0.67, noseR = 0.065;
  const noseCenterX = frontX + noseR, midX = -0.26, halfW = 0.15, neckW = 0.065;

  headShape.moveTo(rearX, -neckW);
  headShape.quadraticCurveTo(rearX - 0.07, -halfW * 0.75, midX + 0.12, -halfW);
  headShape.lineTo(midX - 0.08, -halfW);
  headShape.bezierCurveTo(midX - 0.20, -halfW, noseCenterX + 0.04, -noseR, noseCenterX, -noseR);
  headShape.absarc(noseCenterX, 0, noseR, -Math.PI / 2, Math.PI / 2, false);
  headShape.bezierCurveTo(noseCenterX + 0.04, noseR, midX - 0.20, halfW, midX - 0.1, halfW);
  headShape.lineTo(midX + 0.12, halfW);
  headShape.quadraticCurveTo(rearX - 0.07, halfW * 0.75, rearX, neckW);
  headShape.closePath();

  const headGeo = new THREE.ExtrudeGeometry(headShape, {
    depth: 0.09,
    bevelEnabled: true,
    bevelSegments: 1,
    steps: 1,
    bevelSize: 0.02,
    bevelThickness: 0.02,
    curveSegments: 3,
  });
  headGeo.rotateX(-Math.PI / 2);
  headGeo.computeVertexNormals();

  const rib = new THREE.BoxGeometry(0.35, 0.02, 0.03);
  rib.translate(-0.25, 0.115, 0);

  const photocell = new THREE.CylinderGeometry(0.035, 0.035, 0.04, 6, 1, true);
  photocell.translate(-0.04, 0.125, 0);

  const merged = mergeSimpleGeos([headGeo, rib, photocell]);
  merged.rotateZ(tiltAngle);
  merged.translate(endPoint.x, endPoint.y, endPoint.z);
  ensureIndexed(merged);
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

export function buildLampLens(): THREE.BufferGeometry {
  const armCurve = getLampArmCurve();
  const endPoint = armCurve.getPoint(1);
  const tangent = armCurve.getTangent(1).normalize();
  const tiltAngle = Math.atan2(tangent.y, tangent.x) + Math.PI;

  const lensShape = new THREE.Shape();
  const lRearX = -0.02, lFrontX = -0.52, lNoseR = 0.05;
  const lNoseCenterX = lFrontX + lNoseR, lMidX = -0.24, lHalfW = 0.11, lNeckW = 0.055;

  lensShape.moveTo(lRearX, -lNeckW);
  lensShape.quadraticCurveTo(lRearX - 0.05, -lHalfW * 0.8, lMidX + 0.08, -lHalfW);
  lensShape.lineTo(lMidX - 0.06, -lHalfW);
  lensShape.bezierCurveTo(lMidX - 0.15, -lHalfW, lNoseCenterX + 0.03, -lNoseR, lNoseCenterX, -lNoseR);
  lensShape.absarc(lNoseCenterX, 0, lNoseR, -Math.PI / 2, Math.PI / 2, false);
  lensShape.bezierCurveTo(lNoseCenterX + 0.03, lNoseR, lMidX - 0.15, lHalfW, lMidX - 0.06, lHalfW);
  lensShape.lineTo(lMidX + 0.08, lHalfW);
  lensShape.quadraticCurveTo(lRearX - 0.05, lHalfW * 0.8, lRearX, lNeckW);
  lensShape.closePath();

  const lensGeo = new THREE.ExtrudeGeometry(lensShape, {
    depth: 0.015,
    bevelEnabled: true,
    bevelSegments: 1,
    steps: 1,
    bevelSize: 0.01,
    bevelThickness: 0.01,
    curveSegments: 3,
  });
  lensGeo.rotateX(-Math.PI / 2);
  lensGeo.translate(0, -0.025, 0);
  lensGeo.rotateZ(tiltAngle);
  lensGeo.translate(endPoint.x, endPoint.y, endPoint.z);
  lensGeo.computeVertexNormals();
  ensureIndexed(lensGeo);
  lensGeo.computeBoundingBox();
  lensGeo.computeBoundingSphere();
  return lensGeo;
}
