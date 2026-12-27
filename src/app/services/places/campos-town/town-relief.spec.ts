import * as T from 'three';
import { CAMPOS_TOP } from '../../../models/world-descriptor';
import { ChunkViewCull } from '../../graphics/chunk-view-cull';
import { ThirdPersonCamera } from '../../graphics/third-person-camera';
import { TownPack, type TownTile } from './town-pack';
import { reliefMaterial, RELIEF_RANGE } from './valley-haze';
import '../../challenges/mountain/campos-fixture';
import { townRelief } from './town-relief';

function hillside() {
  const tiles: TownTile[] = [0,1,2,8].map(i => ({
    i, j: 0, minX: i*480-240, minZ: -180, roads: [],
    h: Array.from({ length: 49*37 }, (_, k) => 20 + i*48 + k%49 + Math.floor(k/49)),
  }));
  return new TownPack({
    place: 'campos-town', version: 1, roads: {}, features: [], tiles, transform: { altitudeOffsetM: 0 },
  }, tiles);
}

describe('Campos distant relief', () => {
  it('keeps the street visible through overlapping relief and draws distant slopes', () => {
    const renderer = new T.WebGLRenderer({ alpha: true });
    const target = new T.WebGLRenderTarget(8,8);
    const scene = new T.Scene();
    const camera = new ThirdPersonCamera(1);
    const plane = new T.PlaneGeometry(200,200);
    const relief = new T.Mesh(plane,reliefMaterial(RELIEF_RANGE));
    const street = new T.Mesh(plane,new T.MeshBasicMaterial({ color: 0xff0000 }));
    relief.frustumCulled = false;
    relief.renderOrder = 9900;
    relief.position.z = -130;
    street.position.z = -165;
    scene.add(street,relief);
    const sample = () => {
      const color = new Uint8Array(4);
      renderer.render(scene,camera);
      renderer.readRenderTargetPixels(target,4,4,1,1,color);
      return Array.from(color);
    };
    try {
      renderer.setRenderTarget(target);
      expect(sample()).toEqual([255,0,0,255]);
      street.visible = false;
      expect(sample()[3]).toBe(0);
      relief.position.z = -480;
      expect(sample()[3]).toBe(255);
    } finally {
      plane.dispose();
      street.material.dispose();
      relief.material.dispose();
      target.dispose();
      renderer.dispose();
    }
  });

  it('uses the surveyed heights on both sides of a seam', () => {
    const pack = hillside();
    const mesh = townRelief(pack,new T.Scene());
    const pos = mesh.geometry.getAttribute('position');
    let seam = 0;
    for (let i = 0; i < pos.count; i++) {
      if (pos.getX(i) !== 240) continue;
      expect(pos.getY(i)).toBeCloseTo(pack.naturalHeight(pack.tile(0,0)!,240,pos.getZ(i)));
      seam++;
    }
    expect(seam).toBeGreaterThan(2);
    expect(mesh.castShadow).toBeFalse();
  });

  it('draws beyond the chase camera without moving its clip plane or reuploading a fixed view, and shows in the mirrors', () => {
    const scene = new T.Scene();
    scene.position.set(-CAMPOS_TOP.x,0,-CAMPOS_TOP.z);
    const mesh = townRelief(hillside(),scene);
    const view = new ChunkViewCull();
    const camera = new ThirdPersonCamera(16/9);
    camera.position.set(0,CAMPOS_TOP.y + 30,0);
    camera.lookAt(800,CAMPOS_TOP.y,0);
    view.hide(scene,camera);
    const geo = mesh.geometry;
    expect(mesh.visible).toBeTrue();
    const count = geo.drawRange.count;
    expect(count).toBeLessThan(geo.index!.count);
    const index = geo.index!;
    const pos = geo.getAttribute('position');
    const reach = () => Math.max(...Array.from(index.array.slice(0,geo.drawRange.count), n => pos.getX(n)));
    expect(reach()).toBeGreaterThan(1000);
    expect(reach()).toBeLessThan(2500);
    const version = index.version;
    view.show();
    view.hide(scene,camera);
    expect(camera.far).toBe(220);
    expect(index.version).toBe(version);
    view.show();
    camera.lookAt(-800,CAMPOS_TOP.y,0);
    view.hide(scene,camera);
    expect(reach()).toBeLessThan(300);
    view.show();
    const mirror = new ThirdPersonCamera(16/9);
    mirror.position.copy(camera.position);
    mirror.lookAt(800,CAMPOS_TOP.y,0);
    mirror.updateMatrixWorld();
    view.hide(scene,camera,undefined,false,false,[new T.Frustum().setFromProjectionMatrix(mirror.projectionMatrix.clone().multiply(mirror.matrixWorldInverse))]);
    expect(reach()).toBeGreaterThan(1000);
    view.show();
    view.hide(scene,new T.OrthographicCamera());
    expect(mesh.visible).toBeFalse();
    view.show();
  });
});
