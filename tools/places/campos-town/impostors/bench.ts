import { neighborhoodDrive } from './neighborhood-drive';
import { drive, driveSectors } from './lod-drive';
import { forestStats } from '../../../../src/app/services/places/campos-town/forest-frame';
import { glbOnlyTrial } from './glb-only';
import '../../../../src/app/services/challenges/mountain/campos-fixture';
import * as T from 'three';
import { TownPack, TownTile } from '../../../../src/app/services/places/campos-town/town-pack';
import { TownWorld } from '../../../../src/app/services/places/campos-town/town-world';
import { TownStream } from '../../../../src/app/services/places/campos-town/town-stream';
import { registerPilotMaterials } from '../../../../src/app/services/graphics/pilot-art';
import { MountainCamera } from '../../../../src/app/services/graphics/mountain-camera';
import { ThirdPersonCamera } from '../../../../src/app/services/graphics/third-person-camera';
import { forestAssets } from '../../../../src/app/services/places/campos-town/forest-assets';
import { ChunkViewCull } from '../../../../src/app/services/graphics/chunk-view-cull';
import { STATIC_SHADOW, ShadowCache, markStaticShadowDirty } from '../../../../src/app/services/graphics/shadow-cache';
import { CAMPOS_TOP } from '../../../../src/app/models/world-descriptor';

async function main() {
  const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  const gl = renderer.getContext();
  const debug = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : 'unknown';
  renderer.debug.onShaderError = (ctx, p, v, f) => {
    throw Error(ctx.getProgramInfoLog(p) + ' ' + ctx.getShaderInfoLog(v) + ' ' + ctx.getShaderInfoLog(f));
  };
  const { manifest, tiles, serra, ground, glbOnly, lod, pathData } = await (await fetch('/map')).json();
  const pack = new TownPack(manifest, tiles),
    materials: Record<string, T.MeshStandardMaterial> = {};
  registerPilotMaterials(materials);
  const scene = new T.Scene();
  const world = new TownWorld(pack);

  const stops = [0.94, 0.58, 0.18, 0.003].map(
    (f) => world.route.sections[Math.floor(f * world.route.sections.length)]
  );
  const sectors = new Map<string, { i: number; j: number }>();
  if (pathData) driveSectors(pathData, world, sectors);
  else if (serra) {
    for (const { p } of stops)
      for (const dx of [-145, 145])
        for (const dz of [-145, 145]) {
          const i = Math.round((p.x + dx) / 480),
            j = Math.round((p.z + dz) / 360);
          sectors.set(i + ',' + j, { i, j });
        }
  } else {
    for (const tile of tiles as TownTile[]) {
      if ((tile.i !== 0 && !(tile.i === -1 && tile.j === -3)) || Math.abs(tile.j * 360 + 1440) > 370) continue;
      sectors.set(tile.i + ',' + tile.j, tile);
    }
  }

  const sun = new T.DirectionalLight(0xffebbd, 2.2);
  sun.position.set(-100, 75, -50);
  scene.add(sun, new T.HemisphereLight(0xdde9ff, 0xa8947a, 1.65));
  scene.background = new T.Color(0xb9d4d8);
  scene.fog = new T.FogExp2(0xc4d8cf, 0.003);
  const loaded = await forestAssets();
  const hybrid = { ...loaded, levels: undefined };
  const assets = lod ? loaded : hybrid;
  const cull = new ChunkViewCull();
  const roots: T.Group[][] = [[], []];
  const near: T.InstancedMesh[][] = assets.models.map(() => []);
  const far: T.InstancedMesh[] = [];
  const shift = new T.Vector3(32, 0, -48);
  scene.position.set(-CAMPOS_TOP.x + shift.x, 0, -CAMPOS_TOP.z + shift.z);
  const baseline = glbOnly ? hybrid : ground ? { ...assets, groundCover: false } : undefined;
  if (glbOnly) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    sun.castShadow = true;
    sun.shadow.mapSize.set(768, 768);
    sun.shadow.bias = -0.00017;
    sun.shadow.normalBias = 0.085;
    Object.assign(sun.shadow.camera, { left: -72, right: 72, top: 72, bottom: -72, near: 1, far: 280 });
    sun.shadow.camera.updateProjectionMatrix();
    scene.add(sun.target);
    new ShadowCache().install(renderer, sun, scene, cull);
  }
  if (location.hash === "#neighborhoods") return neighborhoodDrive(world,scene,renderer,sun,materials,assets,cull);
  for (let variant = 0; variant < 2; variant++) {
    const stream = new TownStream(world, scene, materials, variant ? assets : baseline);
    for (const tile of sectors.values()) {
      const it = stream['build'](tile.i, tile.j);
      let step = it.next();
      while (!step.done) step = it.next();
      const group = step.value.group;
      group.position.copy(CAMPOS_TOP);
      group.userData[STATIC_SHADOW] = true;
      roots[variant].push(group);
      if (variant)
        group.traverse((m) => {
          if (!(m instanceof T.InstancedMesh)) return;
          if (m.geometry === assets.quad) far.push(m);
          assets.models.forEach((model, i) => {
            if (m.geometry === model.geometry) near[i].push(m);
          });
        });
      scene.add(group);
    }
  }
  scene.updateMatrixWorld(true);
  const restrict = glbOnly && !lod ? glbOnlyTrial(assets, near, far) : undefined;
  const rows = [];
  const pixel = new Uint8Array(4);
  const count = (meshes: T.InstancedMesh[]) =>
    meshes.reduce(
      (n, m) =>
        n +
        (m.visible &&
        (m.parent!.parent!.userData[STATIC_SHADOW] ? m.parent!.parent! : m.parent!.parent!.parent!).visible
          ? m.count
          : 0),
      0
    );
  let visible = { near: near.map(count), far: 0, ground: [0, 0, 0, 0] };
  const worldFocus = new T.Vector3();
  const referenceTrees = new Set<string>();
  const treeGeos = new Set(assets.models.slice(0, 3).map(m => m.geometry));
  function verifyTrees(trial: boolean, levels: ReturnType<typeof forestStats>) {
    if (!trial) referenceTrees.clear();
    for (const group of roots[trial ? 1 : 0]) group.traverseVisible(m => {
      if (!(m instanceof T.InstancedMesh)) return;
      const quad = m.geometry === assets.quad;
      if (!quad && !treeGeos.has(m.geometry)) return;
      for (let i = 0; i < m.count * 16; i += 16) {
        const a = m.instanceMatrix.array;
        if (quad && a[i+4] >= 9) continue;
        if (trial) throw Error('Unexpected legacy tree');
        referenceTrees.add(a[i+12] + ',' + a[i+14]);
      }
    });
    if (!trial) return;
    const frame = scene.getObjectByName('SP-123 / Campos forest');
    if (!levels || !frame || levels.total !== referenceTrees.size)
      throw Error('Density changed ' + JSON.stringify([levels?.total,referenceTrees.size]));
    let distant = 0;
    frame.traverseVisible(m => {
      if (!(m instanceof T.InstancedMesh) || m.geometry !== assets.quad) return;
      const matrix = m.instanceMatrix.array;
      for (let j = 0; j < m.count * 16; j += 16) {
        // Negative coverage belongs to the outgoing model during a crossfade.
        if (matrix[j+4] < 9 && matrix[j+11] > 0) distant++;
      }
    });
    if (distant !== levels.levels[2]) throw Error('Incorrect distant tree count ' + distant + '/' + levels.levels[2]);
  }
  const render = (camera: T.Camera, trial: boolean) => {
    const start = performance.now();
    roots.forEach((groups, i) => groups.forEach((g) => (g.visible = Boolean(i) === trial)));
    cull.hide(scene, camera, camera instanceof ThirdPersonCamera ? undefined : worldFocus);
    if (glbOnly) markStaticShadowDirty();
    const levels = trial && lod ? forestStats(scene) : undefined;
    const trees = trial ? restrict?.() : undefined;
    renderer.render(scene, camera);

    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    const ms = performance.now() - start;
    if (lod) verifyTrees(trial, levels);
    if (trial) {
      const details = [0, 0, 0, 0];
      for (const mesh of far) {
        if (!mesh.visible || !count([mesh])) continue;
        for (let i = 0; i < mesh.count; i++) {
          const row = mesh.instanceMatrix.array[i * 16 + 4];
          if (glbOnly && row < 9) throw Error('Tree print in GLB trial');
          if (row >= 9) details[row / 3 - 3]++;
        }
      }
      visible = { near: near.map(count), far: count(far), ground: details };
    }
    cull.show();
    const { calls, triangles } = renderer.info.render;
    return { ms, calls, triangles, trees, levels };
  };
  const snapshot = async (id: string) => {
    const data = await new Promise<Blob | null>((resolve) => renderer.domElement.toBlob(resolve));
    await fetch('/' + id + '.png', { method: 'POST', body: data });
  };
  if (pathData) {
    renderer.setSize(640, 360);
    return drive(pathData, world, scene, sun, render, snapshot);
  }
  for (let i = 0; i < 12; i++) {
    const aspect = 16 / 9,
      yaw = -0.72 + i * 0.17;
    const half = [27, 39.375, 8.1, 27][i % 4];
    const [px, pz] = i < 4 ? [-145, -1129] : [39, -1632];
    const tile = pack.tile(Math.round(px / 480), Math.round(pz / 360))!;
    const focus = serra ? stops[i % 4].p.clone() : new T.Vector3(px, pack.height(tile, px, pz), pz);
    focus.add(shift);
    focus.y += CAMPOS_TOP.y;
    worldFocus.subVectors(focus, scene.position);
    if (glbOnly) {
      sun.position.copy(worldFocus).add(new T.Vector3(-75, 94, -48));
      sun.target.position.copy(worldFocus);
      scene.updateMatrixWorld(true);
      sun.shadow.updateMatrices(sun);
    }
    const iso = new T.OrthographicCamera(-half * aspect, half * aspect, half, -half, -100, 2000);
    iso.position.copy(focus).add(new T.Vector3(Math.sin(yaw) * 59.4, 50, Math.cos(yaw) * 59.4));
    iso.lookAt(focus);
    const third = new ThirdPersonCamera(aspect);
    third.orbit(0, serra ? -0.23 : [-0.35, 0, 1][i % 3]);
    third.zoomBy([3, 1, 0.4][i % 3]);
    const { tx, tz } = stops[i % 4];
    third.follow(focus.x, focus.y, focus.z, serra ? Math.atan2(-tx, -tz) : yaw + Math.PI, false, new T.Vector3());
    const mountain = new MountainCamera(T.MathUtils.radToDeg(2 * Math.atan(half / 72.75)), aspect, 0.5, 2000);
    mountain.position.copy(iso.position);
    mountain.position.y -= 8;
    mountain.lookAt(focus);
    const camera = i < 4 ? iso : i < 8 ? mountain : third;
    camera.updateMatrixWorld();
    if (lod || i === 0 || i === 4 || i === 8) {
      renderer.setSize(640, 360);
      render(camera, false);
      render(camera, true);
    }
    if (renderer.domElement.width !== 640) renderer.setSize(640, 360);
    const base: ReturnType<typeof render>[] = [],
      test = [];
    for (let k = 0; k < 2; k++) {
      if (k === 0) base.push(render(camera, false));
      test.push(render(camera, true));
      if (k === 1) base.push(render(camera, false));
    }
    if (test.some((frame, k) => frame.calls > base[k].calls || frame.triangles > base[k].triangles))
      throw Error('Budget exceeded ' + JSON.stringify({ i, base, test }));
    rows.push({ i, base, test, ...visible });
    if ((serra ? [0, 1, 6, 7, 9, 11] : [0, 1, 4, 5, 9, 10]).includes(i)) {
      renderer.setSize(960, 540);
      const current = render(camera, false);
      await snapshot('base-' + i);
      const variant = render(camera, true);
      if (variant.calls > current.calls || variant.triangles > current.triangles)
        throw Error('Preview budget exceeded ' + JSON.stringify({ current, variant }));
      await snapshot('test-' + i);
    }
  }
  await fetch('/result', { method: 'POST', body: JSON.stringify({ gpu, sectors: far.length, rows }) });
}
main().catch((e) => fetch('/error', { method: 'POST', body: String(e.stack ?? e) }));
