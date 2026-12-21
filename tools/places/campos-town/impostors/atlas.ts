import { leafBreakup, leafNoise, prepareCanopy, treeAlbedo } from '../../../../src/app/services/places/campos-town/tree-canopy';
import { forestNames } from '../../../../src/app/services/places/campos-town/forest-assets';
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export async function trees(renderer: T.WebGLRenderer) {
  const loader = new GLTFLoader();
  const models: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>[] = [];
  const atlas = new T.WebGLRenderTarget(2048, 384 * forestNames.length, { count: 2 });
  const scene = new T.Scene();
  const cam = new T.OrthographicCamera(-0.72, 0.72, 0.72, -0.72, 0.1, 4);
  const center = new T.Vector3(0, 0.5, 0);
  renderer.setRenderTarget(atlas);
  renderer.setClearColor(0, 0);
  renderer.clear();
  renderer.autoClear = false;
  for (const name of forestNames) {
    const mesh = (await loader.loadAsync('/' + name)).scene.getObjectByProperty('isMesh', true) as T.Mesh<
      T.BufferGeometry,
      T.MeshStandardMaterial
    >;
    const tree = forestNames.indexOf(name) < 3;
    if (tree) prepareCanopy(mesh.geometry, name);
    mesh.material.roughness = 1;
    const proxy = new T.Mesh(
      mesh.geometry,
      new T.MeshBasicMaterial({
        map: mesh.material.map,
        vertexColors: mesh.geometry.hasAttribute('color'),
        side: T.DoubleSide,
      })
    );
    proxy.material.customProgramCacheKey = () => tree ? 'atlasTree' : 'atlasGround';
    proxy.material.onBeforeCompile = (shader) => {
      // Unit-height models stand in for ~15 m trees, seen through an orthographic camera.
      if (tree) shader.fragmentShader = '#define LEAF_NORMAL atlasViewNormal\n#define vViewPosition vec3(0., 0., 1.)\n#define isOrthographic true\n' +
        leafNoise + shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n' + treeAlbedo + leafBreakup);
      shader.vertexShader =
        'varying vec3 treeNormal, leafPos, atlasViewNormal;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
        #include <begin_vertex>
        treeNormal=normal;
        leafPos=position*15.;
        atlasViewNormal=normalMatrix*normal;
      `
        );
      shader.fragmentShader =
        'varying vec3 treeNormal, leafPos, atlasViewNormal;\nlayout(location=1) out vec4 atlasNormal;\n' +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
        #include <opaque_fragment>
        atlasNormal=vec4(normalize(treeNormal)*(gl_FrontFacing?.5:-.5)+.5,1.);
      `
        );
    };
    scene.add(proxy);
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < 16; i++) {
        const angle = (i * Math.PI) / 8,
          elevation = ((15 + j * 25) * Math.PI) / 180;
        cam.position.setFromSphericalCoords(2, Math.PI / 2 - elevation, angle).add(center);
        cam.lookAt(center);
        atlas.viewport.set(128 * i, 128 * (models.length * 3 + j), 128, 128);
        renderer.setRenderTarget(atlas);
        renderer.render(scene, cam);
      }
    models.push(mesh);
    scene.remove(proxy);
    proxy.material.dispose();
  }
  renderer.setRenderTarget(null);
  renderer.autoClear = true;
  const canvas = document.createElement('canvas');
  canvas.width = atlas.width;
  canvas.height = atlas.height;
  const ctx = canvas.getContext('2d')!;
  const pixels = new Uint8Array(canvas.width * canvas.height * 4);
  for (const [i, name] of ['color', 'normal'].entries()) {
    renderer.readRenderTargetPixels(atlas, 0, 0, canvas.width, canvas.height, pixels, undefined, i);
    ctx.putImageData(new ImageData(new Uint8ClampedArray(pixels), canvas.width, canvas.height), 0, 0);
    const body = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve));
    if (!body) throw Error('Atlas encoding failed');
    await fetch('/' + name + '.png', { method: 'POST', body });
  }
  await fetch('/result', { method: 'POST', body: '{}' });
}
trees(new T.WebGLRenderer()).catch((e) => fetch('/error', { method: 'POST', body: String(e.stack ?? e) }));
