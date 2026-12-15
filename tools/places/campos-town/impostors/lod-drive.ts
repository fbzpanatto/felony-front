import * as T from 'three';
import { CAMPOS_TOP } from '../../../../src/app/models/world-descriptor';
import { ThirdPersonCamera } from '../../../../src/app/services/graphics/third-person-camera';
import type { TownWorld } from '../../../../src/app/services/places/campos-town/town-world';

type Pose = [number, number, number, number, boolean];

export function driveSectors(path: Pose[], world: TownWorld, sectors: Map<string, { i: number; j: number }>) {
  for (const [x,z] of path) {
    for (const dx of [-260, 0, 260]) for (const dz of [-260, 0, 260]) {
      const i = Math.round((x + dx - CAMPOS_TOP.x) / 480);
      const j = Math.round((z + dz - CAMPOS_TOP.z) / 360);
      if (world.has(i, j)) sectors.set(i + ',' + j, { i, j });
    }
  }
}

type Frame = { ms: number; triangles: number; calls: number; levels?: { total: number; levels: number[] } };
export async function drive(
  path: Pose[], world: TownWorld, scene: T.Scene, sun: T.DirectionalLight,
  render: (camera: T.Camera, trial: boolean) => Frame, snapshot: (id: string) => Promise<void>
) {
  const camera = new ThirdPersonCamera(16/9);
  const shake = new T.Vector3(), offset = scene.position;
  const rows = [];
  for (const [i, [x,z,angle,speed,drift]] of path.entries()) {
    const y = world.groundY(x,z);
    if (y === null) throw Error('Outside replay corridor');
    camera.follow(x+offset.x, y+offset.y, z+offset.z, angle, false, shake);
    camera.updateMatrixWorld();
    sun.target.position.set(x,y,z);
    sun.position.set(x-75,y+94,z-48);
    scene.updateMatrixWorld(true);
    sun.shadow.updateMatrices(sun);
    if (!i) {
      render(camera,false);
      render(camera,true);
    }
    const base = render(camera,false);
    const test = render(camera,true);
    if (test.calls > base.calls || test.triangles > base.triangles) throw Error('Replay budget ' + JSON.stringify({i,base,test}));
    if (!test.levels || test.levels.total !== test.levels.levels.reduce((a, b) => a + b, 0)) {
      throw Error('Replay tree loss at frame ' + i);
    }
    rows.push({ i, speed, drift, base, test });
    await snapshot('drive-' + i);
  }
  await fetch('/result', {method:'POST', body:JSON.stringify({ drive:rows })});
}
