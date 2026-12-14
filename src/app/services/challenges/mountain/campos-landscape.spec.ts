import './campos-fixture';
import * as THREE from 'three';
import { CONFIG } from '../../../models/constants';
import { PILOT_CROWN } from '../../city/pilot-flora';
import { camposStage } from './campos-scene';

describe('Campos hillside forest', () => {
  it('opens the downhill side of a confirmed cross slope and keeps its rock crest below the camera sightline', () => {
    const stage = camposStage('down', false, {pilotGrass: new THREE.MeshStandardMaterial()});
    const route = stage.route;
    const section = route.sections.find(s => Math.max(s.leftCut, s.rightCut) > 0.85)!;
    const side = section.rightCut > section.leftCut ? 1 : -1;
    const at = (offset: number) => route.terrainHeight(section.p.x + section.tz * offset, section.p.z - section.tx * offset) - section.p.y;
    const crest = at(side * (section.radius + 12));
    const [x, , z] = CONFIG.CAM_ISO_OFFSET;
    const y = CONFIG.CAM_DRIFT_HEIGHT;
    expect(crest).toBeGreaterThan(3);
    expect(crest).toBeLessThan(12 * y / Math.hypot(x, z));
    expect(at(-side * (section.radius + 30))).toBeLessThan(-3);
  });

  it('uses Organic City leaves and keeps the car visible from either lane on the uphill bend', () => {
    const materials: Record<string, THREE.Material> = {};
    for (const name of ['pilotGrass', 'pilotBark', 'pilotLeaf0', 'pilotLeaf1', 'pilotLeaf2', 'pilotLeaf3']) {
      materials[name] = new THREE.MeshStandardMaterial();
    }
    const stage = camposStage('up', false, materials), sections = stage.route.sections;
    const spot = sections[Math.floor(sections.length * 0.76)];
    stage.update(spot.p.x, spot.p.z);
    const [x, , z] = CONFIG.CAM_ISO_OFFSET;
    const y = CONFIG.CAM_DRIFT_HEIGHT;
    const reach = Math.hypot(x, z), distance = Math.hypot(x, y, z);
    const views: THREE.Line3[] = [];
    for (const side of [-0.7, 0.7]) for (let i = 0; i < 8; i++) {
      const target = spot.p.clone().add(new THREE.Vector3(spot.tz * side * spot.radius, 1, -spot.tx * side * spot.radius));
      const delta = new THREE.Vector3(Math.cos(i * Math.PI / 4) * reach, y, Math.sin(i * Math.PI / 4) * reach);
      views.push(new THREE.Line3(target, target.clone().add(delta)));
    }
    PILOT_CROWN.computeBoundingSphere();
    const bounds = new THREE.Sphere(), matrix = new THREE.Matrix4(), closest = new THREE.Vector3();
    let crowns = 0, blocked = 0;
    stage.mesh.traverse(part => {
      if (!(part instanceof THREE.InstancedMesh) || part.geometry !== PILOT_CROWN) return;
      expect(Object.values(materials)).toContain(part.material as THREE.Material);
      crowns += part.count;
      for (let i = 0; i < part.count; i++) {
        part.getMatrixAt(i, matrix);
        bounds.copy(PILOT_CROWN.boundingSphere!).applyMatrix4(matrix);
        if (bounds.center.distanceTo(spot.p) > distance + bounds.radius + spot.radius) continue;
        if (views.some(view => bounds.containsPoint(view.closestPointToPoint(bounds.center, true, closest)))) blocked++;
      }
    });
    expect(crowns).toBeGreaterThan(0);
    expect(blocked).toBe(0);
  });
});
